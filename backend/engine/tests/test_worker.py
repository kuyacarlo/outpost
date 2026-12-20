"""Tests for the stdlib Python worker."""

from __future__ import annotations

import json
import os
import sqlite3
import subprocess
import sys
from pathlib import Path

import pytest

ENGINE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = ENGINE_DIR.parent
sys.path.insert(0, str(ENGINE_DIR))

import worker  # noqa: E402


def make_request(db_path, task_type, task, **extra):
    base = {
        "type": task_type,
        "task": task,
        "db_path": str(db_path),
        "data_dir": str(Path(db_path).parent / "data"),
        "payload": {},
        "inputs": {},
    }
    base.update(extra)
    return base


def test_handle_sql_select_returns_table(tmp_path):
    db = tmp_path / "db.sqlite"
    resp = worker.handle(make_request(db, "sql", {"id": "q", "type": "sql", "query": "SELECT 1 AS a, 'x' AS b"}))
    assert resp["ok"] is True
    assert resp["output"]["type"] == "table"
    assert resp["output"]["columns"] == ["a", "b"]
    assert resp["output"]["rows"] == [[1, "x"]]
    assert resp["output"]["row_count"] == 1


def test_handle_sql_non_select_reports_rows_affected(tmp_path):
    db = tmp_path / "db.sqlite"
    conn = sqlite3.connect(db)
    conn.execute("CREATE TABLE t (v INTEGER)")
    conn.commit()
    conn.close()
    resp = worker.handle(make_request(db, "sql", {"id": "i", "type": "sql", "query": "INSERT INTO t VALUES (1), (2)"}))
    assert resp["ok"] is True
    assert resp["output"]["type"] == "result"
    assert resp["output"]["rows_affected"] == 2


def test_handle_sql_multistatement_script(tmp_path):
    db = tmp_path / "db.sqlite"
    query = "CREATE TABLE raw (a INTEGER); INSERT INTO raw VALUES (1), (2); DELETE FROM raw WHERE a = 1;"
    resp = worker.handle(make_request(db, "sql", {"id": "m", "type": "sql", "query": query}))
    assert resp["ok"] is True
    assert resp["output"]["type"] == "result"
    conn = sqlite3.connect(db)
    assert conn.execute("SELECT a FROM raw").fetchall() == [(2,)]
    conn.close()


def test_handle_sql_output_table_creates_table(tmp_path):
    db = tmp_path / "db.sqlite"
    conn = sqlite3.connect(db)
    conn.execute("CREATE TABLE raw (region TEXT, amount REAL)")
    conn.executemany("INSERT INTO raw VALUES (?, ?)", [("north", 10.0), ("south", 20.0), ("north", 5.0)])
    conn.commit()
    conn.close()
    query = "SELECT region, SUM(amount) AS total FROM raw GROUP BY region ORDER BY region"
    resp = worker.handle(make_request(db, "sql", {"id": "agg", "type": "sql", "query": query, "output_table": "clean_totals"}))
    assert resp["ok"] is True
    assert resp["output"]["columns"] == ["region", "total"]
    assert resp["output"]["rows"] == [["north", 15.0], ["south", 20.0]]
    conn = sqlite3.connect(db)
    assert conn.execute("SELECT region, total FROM clean_totals ORDER BY region").fetchall() == [("north", 15.0), ("south", 20.0)]
    conn.close()


def test_handle_sql_output_table_replaces_existing(tmp_path):
    db = tmp_path / "db.sqlite"
    conn = sqlite3.connect(db)
    conn.execute("CREATE TABLE target (value TEXT)")
    conn.execute("INSERT INTO target VALUES ('old')")
    conn.commit()
    conn.close()
    resp = worker.handle(make_request(db, "sql", {"id": "r", "type": "sql", "query": "SELECT 'new' AS value", "output_table": "target"}))
    assert resp["ok"] is True
    conn = sqlite3.connect(db)
    assert conn.execute("SELECT value FROM target").fetchall() == [("new",)]
    conn.close()


def test_handle_sql_requires_query(tmp_path):
    db = tmp_path / "db.sqlite"
    resp = worker.handle(make_request(db, "sql", {"id": "q", "type": "sql", "query": ""}))
    assert resp["ok"] is False
    assert "query" in resp["error"]


def test_handle_python_returns_result(tmp_path):
    db = tmp_path / "db.sqlite"
    resp = worker.handle(make_request(db, "python", {"id": "p", "type": "python", "code": "result = {'ok': 1 + 1}"}))
    assert resp["ok"] is True
    assert resp["output"] == {"ok": 2}


def test_handle_python_stdout_fallback(tmp_path):
    db = tmp_path / "db.sqlite"
    resp = worker.handle(make_request(db, "python", {"id": "p", "type": "python", "code": "print('hello')"}))
    assert resp["ok"] is True
    assert resp["output"] == {"type": "result", "stdout": "hello\n"}


def test_handle_python_can_use_db(tmp_path):
    db = tmp_path / "db.sqlite"
    code = "db.execute('CREATE TABLE items (v TEXT)')\ndb.execute(\"INSERT INTO items VALUES ('a')\")\nresult = db.execute('SELECT v FROM items').fetchone()[0]"
    resp = worker.handle(make_request(db, "python", {"id": "p", "type": "python", "code": code}))
    assert resp["output"] == "a"


def test_handle_python_receives_inputs_and_payload(tmp_path):
    db = tmp_path / "db.sqlite"
    code = "result = {'inputs': inputs, 'payload': payload}"
    resp = worker.handle(
        make_request(
            db,
            "python",
            {"id": "p", "type": "python", "code": code},
            inputs={"upstream": {"value": 3}},
            payload={"week": 1},
        )
    )
    assert resp["output"] == {"inputs": {"upstream": {"value": 3}}, "payload": {"week": 1}}


def test_handle_python_query_helper(tmp_path):
    db = tmp_path / "db.sqlite"
    code = "result = [r[0] for r in query('SELECT 5 AS n').fetchall()]"
    resp = worker.handle(make_request(db, "python", {"id": "p", "type": "python", "code": code}))
    assert resp["output"] == [5]


def test_handle_python_exception_is_reported(tmp_path):
    db = tmp_path / "db.sqlite"
    resp = worker.handle(make_request(db, "python", {"id": "p", "type": "python", "code": "raise RuntimeError('kaboom')"}))
    assert resp["ok"] is False
    assert "kaboom" in resp["error"]


def test_handle_python_requires_code(tmp_path):
    db = tmp_path / "db.sqlite"
    resp = worker.handle(make_request(db, "python", {"id": "p", "type": "python", "code": "  "}))
    assert resp["ok"] is False
    assert "code" in resp["error"]


def test_handle_python_data_dir_exists(tmp_path):
    db = tmp_path / "db.sqlite"
    data_dir = tmp_path / "custom-data"
    code = "import os\nresult = os.path.isdir(data_dir)"
    resp = worker.handle(make_request(db, "python", {"id": "p", "type": "python", "code": code}, data_dir=str(data_dir)))
    assert resp["output"] is True


def test_handle_unknown_type_is_error(tmp_path):
    db = tmp_path / "db.sqlite"
    resp = worker.handle(make_request(db, "bogus", {"id": "x", "type": "bogus"}))
    assert resp["ok"] is False
    assert "unknown task type" in resp["error"]


def test_handle_sql_normalizes_blobs(tmp_path):
    db = tmp_path / "db.sqlite"
    resp = worker.handle(make_request(db, "sql", {"id": "q", "type": "sql", "query": "SELECT X'6869' AS b"}))
    assert resp["output"]["rows"] == [["hi"]]


def test_handle_handler_echo(tmp_path, monkeypatch):
    monkeypatch.chdir(REPO_ROOT)
    db = tmp_path / "db.sqlite"
    resp = worker.handle(
        make_request(
            db,
            "handler",
            {"id": "h", "type": "handler", "handler": "echo"},
            handlers="examples.handlers",
            payload={"x": 1},
        )
    )
    assert resp["ok"] is True
    assert resp["output"] == {"echo": {"x": 1}}


def test_handle_handler_sum_inputs(tmp_path, monkeypatch):
    monkeypatch.chdir(REPO_ROOT)
    db = tmp_path / "db.sqlite"
    resp = worker.handle(
        make_request(
            db,
            "handler",
            {"id": "h", "type": "handler", "handler": "sum_inputs"},
            handlers="examples.handlers",
            inputs={"a": {"value": 2}, "b": 5},
        )
    )
    assert resp["output"] == {"sum": 7}


def test_handle_handler_missing_module_fails(tmp_path):
    db = tmp_path / "db.sqlite"
    resp = worker.handle(make_request(db, "handler", {"id": "h", "type": "handler", "handler": "echo"}))
    assert resp["ok"] is False


def test_handle_handler_unknown_name_fails(tmp_path, monkeypatch):
    monkeypatch.chdir(REPO_ROOT)
    db = tmp_path / "db.sqlite"
    resp = worker.handle(
        make_request(db, "handler", {"id": "h", "type": "handler", "handler": "nope"}, handlers="examples.handlers")
    )
    assert resp["ok"] is False
    assert "not registered" in resp["error"]


def test_handler_registry_decorator_and_get():
    reg = worker.HandlerRegistry()

    @reg.register("double")
    def double(request):
        return request["payload"]["n"] * 2

    assert reg.get("double")({"payload": {"n": 4}}) == 8
    with pytest.raises(KeyError):
        reg.get("missing")


def test_column_type_inference():
    assert worker._column_type([None, 1, 2]) == "INTEGER"
    assert worker._column_type([1.5]) == "REAL"
    assert worker._column_type(["x"]) == "TEXT"
    assert worker._column_type([None]) == "TEXT"


def test_main_cli_roundtrip(tmp_path):
    db = tmp_path / "db.sqlite"
    request = make_request(db, "sql", {"id": "q", "type": "sql", "query": "SELECT 2 AS two"})
    proc = subprocess.run(
        [sys.executable, str(ENGINE_DIR / "worker.py")],
        input=json.dumps(request),
        capture_output=True,
        text=True,
        cwd=REPO_ROOT,
        check=True,
    )
    payload = json.loads(proc.stdout)
    assert payload["ok"] is True
    assert payload["output"]["rows"] == [[2]]


def test_main_cli_reports_exception(tmp_path):
    db = tmp_path / "db.sqlite"
    request = make_request(db, "python", {"id": "p", "type": "python", "code": "raise ValueError('bad')"})
    proc = subprocess.run(
        [sys.executable, str(ENGINE_DIR / "worker.py")],
        input=json.dumps(request),
        capture_output=True,
        text=True,
        cwd=REPO_ROOT,
        check=True,
    )
    payload = json.loads(proc.stdout)
    assert payload["ok"] is False
    assert "ValueError: bad" in payload["error"]
    assert payload["traceback"]
