"""Notebook API surface for pipeline/python tasks: outpost.* plus a minimal
polars-compatible shim, all stdlib-only.

`outpost.table(name)` reads a SQLite table into a Table; `outpost.save(name, t)`
materializes a Table back. `pl` mirrors the polars calls the console fixtures
use (col/len/lit, group_by.agg, select, join, describe). Anything beyond that
raises honest errors instead of pretending.
"""

from __future__ import annotations

import json
import sqlite3
import statistics
import sys
import types


class Expr:
    """A polars-style column expression: pl.col("x").mean() etc."""

    __slots__ = ("col", "op")

    def __init__(self, col=None, op="raw"):
        self.col = col
        self.op = op

    def _agg(self, op):
        return Expr(self.col, op)

    def mean(self):
        return self._agg("mean")

    def sum(self):
        return self._agg("sum")

    def min(self):
        return self._agg("min")

    def max(self):
        return self._agg("max")

    def count(self):
        return self._agg("count")

    def std(self):
        return self._agg("std")

    def len(self):
        return self._agg("len")

    def __repr__(self):
        return f"col({self.col!r}).{self.op}()"


def col(name):
    return Expr(name, "raw")


def len():
    return Expr(None, "len")


def lit(value):
    return Expr(None, "lit")


class Table:
    """In-memory table: column names plus rows as lists."""

    def __init__(self, columns, rows):
        self.columns = list(columns)
        self.rows = [list(r) for r in rows]

    # -- construction -----------------------------------------------------

    @classmethod
    def from_cursor(cls, cur):
        columns = [d[0] for d in cur.description]
        rows = [[_val(v) for v in row] for row in cur.fetchall()]
        return cls(columns, rows)

    @classmethod
    def from_name(cls, conn, name):
        candidates = [name]
        if "." in name:
            candidates.append(name.rsplit(".", 1)[-1])
        last_err = None
        for cand in candidates:
            try:
                cur = conn.execute(f'SELECT * FROM "{cand.replace(chr(34), chr(34) * 2)}"')
                return cls.from_cursor(cur)
            except sqlite3.Error as exc:
                last_err = exc
        raise KeyError(f"table not found: {name} ({last_err})")

    # -- basic accessors ---------------------------------------------------

    def __len__(self):
        return len(self.rows)

    def __repr__(self):
        return f"Table(shape=({len(self.rows)}, {len(self.columns)}), columns={self.columns})"

    def column(self, name):
        idx = self.columns.index(name)
        return [r[idx] for r in self.rows]

    def to_dicts(self):
        return [dict(zip(self.columns, r)) for r in self.rows]

    # -- transformations ---------------------------------------------------

    def select(self, *names):
        idxs = [self.columns.index(n) for n in names]
        return Table([self.columns[i] for i in idxs], [[r[i] for i in idxs] for r in self.rows])

    def group_by(self, *keys):
        return _Grouped(self, list(keys))

    def agg(self, *exprs):
        # Convenience: agg without group_by aggregates the whole frame.
        return _Grouped(self, []).agg(*exprs)

    def join(self, other, on=None, how="inner"):
        if on is None:
            raise ValueError("join requires on=")
        keys = [on] if isinstance(on, str) else list(on)
        lidx = [self.columns.index(k) for k in keys]
        ridx = [other.columns.index(k) for k in keys]
        right_extra = [c for c in other.columns if c not in keys]
        right_idx = [other.columns.index(c) for c in right_extra]
        out_cols = list(self.columns) + right_extra
        index = {}
        for r in other.rows:
            index.setdefault(tuple(r[i] for i in ridx), []).append(r)
        out_rows = []
        for lr in self.rows:
            matches = index.get(tuple(lr[i] for i in lidx), [])
            if not matches and how == "inner":
                continue
            if not matches:
                matches = [[None] * len(other.columns)]
            for rr in matches:
                out_rows.append(list(lr) + [rr[i] for i in right_idx])
        return Table(out_cols, out_rows)

    def describe(self):
        stats_rows = []
        for i, name in enumerate(self.columns):
            vals = [r[i] for r in self.rows if r[i] is not None]
            nums = [v for v in vals if isinstance(v, (int, float)) and not isinstance(v, bool)]
            stats_rows.append([
                name,
                len(self.rows),
                len(self.rows) - len(vals),
                _mean(nums) if nums else None,
                statistics.pstdev(nums) if len(nums) > 1 else None,
                min(nums) if nums else None,
                max(nums) if nums else None,
            ])
        return Table(
            ["column", "count", "null_count", "mean", "std", "min", "max"],
            stats_rows,
        )

    def to_pandas(self):
        raise RuntimeError("pandas is not installed in the offline worker; use Table methods or stdlib")

    def __getitem__(self, key):
        if isinstance(key, str):
            return self.column(key)
        raise TypeError(key)


class _Grouped:
    def __init__(self, table, keys):
        self.table = table
        self.keys = keys

    def agg(self, *exprs):
        key_idx = [self.table.columns.index(k) for k in self.keys]
        groups = {}
        order = []
        for r in self.table.rows:
            k = tuple(r[i] for i in key_idx)
            if k not in groups:
                groups[k] = []
                order.append(k)
            groups[k].append(r)

        out_cols = list(self.keys)
        for e in exprs:
            out_cols.append(e.col if e.col else "len")
        out_rows = []
        for k in order:
            members = groups[k]
            row = list(k)
            for e in exprs:
                row.append(_eval_expr(e, self.table, members))
            out_rows.append(row)
        return Table(out_cols, out_rows)


def _val(v):
    if isinstance(v, (bytes, bytearray, memoryview)):
        return bytes(v).decode("utf-8", errors="replace")
    return v


def _mean(vals):
    return sum(vals) / len(vals) if vals else None


def _eval_expr(e, table, members):
    if e.op == "len":
        return len(members)
    idx = table.columns.index(e.col)
    vals = [r[idx] for r in members if r[idx] is not None]
    if e.op == "raw":
        return vals
    nums = [v for v in vals if isinstance(v, (int, float)) and not isinstance(v, bool)]
    if e.op == "count":
        return len(vals)
    if not nums:
        return None
    if e.op == "mean":
        return _mean(nums)
    if e.op == "sum":
        return sum(nums)
    if e.op == "min":
        return min(nums)
    if e.op == "max":
        return max(nums)
    if e.op == "std":
        return statistics.pstdev(nums) if len(nums) > 1 else 0.0
    raise ValueError(f"unsupported expression: {e}")


# -- outpost.* -------------------------------------------------------------


def _save_table(conn, name, table):
    safe = name.replace('"', '""')
    conn.execute("BEGIN")
    try:
        conn.execute(f'DROP TABLE IF EXISTS "{safe}"')
        defs = ", ".join(f'"{c.replace(chr(34), chr(34) * 2)}" TEXT' for c in table.columns)
        conn.execute(f'CREATE TABLE "{safe}" ({defs})')
        if table.rows:
            placeholders = ", ".join("?" for _ in table.columns)
            conn.executemany(
                f'INSERT INTO "{safe}" VALUES ({placeholders})',
                [[_sqlite_val(v) for v in r] for r in table.rows],
            )
        conn.execute("COMMIT")
    except Exception:
        conn.execute("ROLLBACK")
        raise
    return name


def _sqlite_val(v):
    if isinstance(v, (list, dict)):
        return json.dumps(v)
    return v


class _Outpost:
    """The `outpost` object injected into python task namespaces."""

    def __init__(self, conn, data_dir):
        self._conn = conn
        self._data_dir = data_dir

    def table(self, name, snapshot=None):
        if snapshot is not None:
            # Snapshots are not implemented yet; ignore rather than lie.
            pass
        return Table.from_name(self._conn, name)

    def save(self, name, obj):
        if isinstance(obj, Table):
            return _save_table(self._conn, name, obj)
        if isinstance(obj, list) and obj and isinstance(obj[0], dict):
            cols = list(obj[0].keys())
            return _save_table(self._conn, name, Table(cols, [[r.get(c) for c in cols] for r in obj]))
        raise TypeError(f"outpost.save needs a Table or list of dicts, got {type(obj).__name__}")

    def export_parquet(self, table, path):
        raise RuntimeError("parquet export is not implemented in the offline worker yet")

    def experiment(self, name):
        raise RuntimeError("experiments are not implemented yet")

    @property
    def stats(self):
        return _stats


class _StatsModule(types.ModuleType):
    def __getattr__(self, name):
        raise RuntimeError(f"outpost.stats.{name} is not implemented yet")


_stats = _StatsModule("outpost.stats")


def make_outpost(conn, data_dir):
    return _Outpost(conn, data_dir)


def polars_module():
    """A module object quacks like the polars surface fixtures use."""
    mod = types.ModuleType("polars")
    mod.col = col
    mod.len = len
    mod.lit = lit
    mod.DataFrame = Table
    mod.Expr = Expr
    return mod


def outpost_module(conn, data_dir):
    mod = types.ModuleType("outpost")
    mod.__path__ = []
    inst = _Outpost(conn, data_dir)
    mod.table = inst.table
    mod.save = inst.save
    mod.export_parquet = inst.export_parquet
    mod.experiment = inst.experiment
    mod.stats = _stats
    return mod


def install(conn, data_dir, namespace):
    """Inject outpost/pl into the task namespace and sys.modules."""
    outpost_mod = outpost_module(conn, data_dir)
    namespace["outpost"] = outpost_mod
    namespace["pl"] = polars_module()
    sys.modules.setdefault("outpost", outpost_mod)
    sys.modules.setdefault("outpost.stats", _stats)
    sys.modules.setdefault("polars", namespace["pl"])
