#!/usr/bin/env python3
"""Stdlib-only Python worker for offline-pipeline.

Reads one JSON request from stdin and writes one JSON response to stdout.
User code runs with a sqlite3 connection to the pipeline database and any
registered handlers from the optional -handlers module.
"""

from __future__ import annotations

import contextlib
import importlib
import io
import json
import os
import sqlite3
import sys
import traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import notebook_api  # noqa: E402


class HandlerRegistry:
    """Collects handler callables from a user handlers module."""

    def __init__(self) -> None:
        self._handlers: dict[str, object] = {}

    def register(self, name: str, fn=None):
        if fn is None:
            def decorator(func):
                self._handlers[name] = func
                return func

            return decorator
        self._handlers[name] = fn
        return fn

    def get(self, name: str):
        if name not in self._handlers:
            raise KeyError(f"handler not registered: {name}")
        return self._handlers[name]


def _sqlite_value(value):
    if isinstance(value, (bytes, bytearray, memoryview)):
        return bytes(value).decode("utf-8", errors="replace")
    return value


def _column_type(values):
    for value in values:
        if value is None:
            continue
        if isinstance(value, bool):
            return "INTEGER"
        if isinstance(value, int):
            return "INTEGER"
        if isinstance(value, float):
            return "REAL"
        if isinstance(value, (bytes, bytearray, memoryview)):
            return "BLOB"
        return "TEXT"
    return "TEXT"


def run_sql(conn: sqlite3.Connection, task: dict) -> dict:
    query = task.get("query") or ""
    if not query.strip():
        raise ValueError("sql task requires query")
    output_table = task.get("output_table") or ""

    cursor = conn.cursor()
    try:
        cursor.execute(query)
    except sqlite3.ProgrammingError as exc:
        if "one statement at a time" not in str(exc).lower():
            raise
        conn.executescript(query)
        return {
            "type": "result",
            "rows_affected": conn.total_changes,
            "statement": query.strip().split(";")[0][:200],
        }
    described = cursor.description is not None

    if described:
        columns = [d[0] for d in cursor.description]
        rows = [[_sqlite_value(v) for v in row] for row in cursor.fetchall()]
        if output_table:
            col_types = []
            for idx, col in enumerate(columns):
                col_types.append(_column_type([row[idx] for row in rows]))
            conn.execute("BEGIN")
            try:
                conn.execute(f'DROP TABLE IF EXISTS "{output_table.replace(chr(34), chr(34) * 2)}"')
                defs = ", ".join(
                    f'"{col.replace(chr(34), chr(34) * 2)}" {typ}'
                    for col, typ in zip(columns, col_types)
                )
                conn.execute(f'CREATE TABLE "{output_table.replace(chr(34), chr(34) * 2)}" ({defs})')
                if rows:
                    placeholders = ", ".join("?" for _ in columns)
                    conn.executemany(
                        f'INSERT INTO "{output_table.replace(chr(34), chr(34) * 2)}" VALUES ({placeholders})',
                        rows,
                    )
                conn.execute("COMMIT")
            except Exception:
                conn.execute("ROLLBACK")
                raise
        return {
            "type": "table",
            "columns": columns,
            "rows": rows,
            "row_count": len(rows),
        }

    affected = cursor.rowcount if cursor.rowcount is not None and cursor.rowcount >= 0 else 0
    conn.commit()
    return {
        "type": "result",
        "rows_affected": affected,
        "statement": query.strip().split(";")[0][:200],
    }


def _last_expr_value(code: str, namespace: dict):
    """Execute code; if it ends in a bare expression, eval it and return the
    value (Jupyter-style cell output). Returns (executed_code, value)."""
    import ast

    tree = ast.parse(code)
    if tree.body and isinstance(tree.body[-1], ast.Expr):
        last = tree.body.pop()
        body = ast.Module(body=tree.body, type_ignores=[])
        exec(compile(ast.fix_missing_locations(body), "<pipeline-task>", "exec"), namespace)
        expr = ast.Expression(last.value)
        return compile(ast.fix_missing_locations(expr), "<pipeline-task>", "eval"), namespace
    exec(compile(ast.fix_missing_locations(tree), "<pipeline-task>", "exec"), namespace)
    return None, namespace


def _table_output(table) -> dict:
    return {
        "type": "table",
        "columns": table.columns,
        "rows": table.rows,
        "row_count": len(table.rows),
    }


def run_python(conn: sqlite3.Connection, task: dict, inputs: dict, payload: dict, data_dir: str) -> dict:
    code = task.get("code") or ""
    if not code.strip():
        raise ValueError("python task requires code")

    def query(sql: str, params=()):
        return conn.execute(sql, params)

    namespace = {
        "__name__": "__pipeline_task__",
        "db": conn,
        "inputs": inputs,
        "payload": payload,
        "data_dir": data_dir,
        "query": query,
        "result": None,
    }
    notebook_api.install(conn, data_dir, namespace)
    stdout = io.StringIO()
    last_code = None
    with contextlib.redirect_stdout(stdout):
        try:
            last_code, namespace = _last_expr_value(code, namespace)
        except SyntaxError:
            exec(compile(code, "<pipeline-task>", "exec"), namespace)
        else:
            if last_code is not None:
                value = eval(last_code, namespace)
                if value is not None and namespace.get("result") is None:
                    namespace["result"] = value
    if namespace.get("result") is not None:
        res = namespace["result"]
        if isinstance(res, notebook_api.Table):
            return _table_output(res)
        return res
    return {"type": "result", "stdout": stdout.getvalue()}


def load_handlers(module_path: str, registry: HandlerRegistry) -> bool:
    if not module_path:
        return False
    sys.path.insert(0, os.getcwd())
    module = importlib.import_module(module_path)
    register = getattr(module, "register", None)
    if register is None:
        raise AttributeError(f"handlers module {module_path} has no register(worker)")
    register(registry)
    return True


def run_handler(registry: HandlerRegistry, task: dict, inputs: dict, payload: dict, module_path: str):
    if not module_path:
        raise ValueError("handler tasks require -handlers module")
    load_handlers(module_path, registry)
    name = task.get("handler") or ""
    if not name:
        raise ValueError("handler task requires handler name")
    fn = registry.get(name)
    return fn({"payload": payload, "inputs": inputs})


def handle(request: dict) -> dict:
    try:
        return _handle(request)
    except Exception as exc:  # noqa: BLE001 - report task failure as JSON
        return {"ok": False, "error": f"{type(exc).__name__}: {exc}", "traceback": traceback.format_exc()}


def _handle(request: dict) -> dict:
    task = request.get("task") or {}
    task_type = request.get("type") or task.get("type")
    db_path = request.get("db_path") or ":memory:"
    data_dir = request.get("data_dir") or "."
    inputs = request.get("inputs") or {}
    payload = request.get("payload") or {}
    handlers_module = request.get("handlers") or ""
    os.makedirs(data_dir, exist_ok=True)

    if task_type == "handler":
        registry = HandlerRegistry()
        output = run_handler(registry, task, inputs, payload, handlers_module)
        return {"ok": True, "output": output}

    conn = sqlite3.connect(db_path, isolation_level=None)
    try:
        if task_type == "sql":
            output = run_sql(conn, task)
        elif task_type == "python":
            output = run_python(conn, task, inputs, payload, data_dir)
        else:
            raise ValueError(f"unknown task type: {task_type}")
        return {"ok": True, "output": output}
    finally:
        conn.close()


def main() -> int:
    raw = sys.stdin.read()
    try:
        request = json.loads(raw) if raw.strip() else {}
    except Exception as exc:  # noqa: BLE001 - report malformed input as JSON
        request = None
        response = {"ok": False, "error": f"{type(exc).__name__}: {exc}", "traceback": traceback.format_exc()}
    else:
        response = handle(request)
    sys.stdout.write(json.dumps(response, default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
