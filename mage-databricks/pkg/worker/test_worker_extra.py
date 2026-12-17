import json
import subprocess
import sys
import os

import pytest

from pkg.worker.worker import PythonTaskWorker, TaskValidationError, load_handlers


def _worker_with(handler=None):
    w = PythonTaskWorker()
    if handler:
        w.register_task("t", handler)
    return w


# --- payload validation edge cases ---

def test_payload_top_level_array_rejected():
    w = PythonTaskWorker()
    res = json.loads(w.execute_payload(json.dumps([1, 2, 3])))
    assert res["status"] == "failed"
    assert "JSON object" in res["error"]


def test_payload_top_level_string_rejected():
    w = PythonTaskWorker()
    res = json.loads(w.execute_payload(json.dumps("hello")))
    assert res["status"] == "failed"


def test_payload_null_rejected():
    w = PythonTaskWorker()
    res = json.loads(w.execute_payload("null"))
    assert res["status"] == "failed"


def test_payload_missing_task_name():
    w = PythonTaskWorker()
    res = json.loads(w.execute_payload(json.dumps({"pipeline_id": "p"})))
    assert res["status"] == "failed"
    assert "task_name" in res["error"]


def test_payload_empty_strings_accepted_as_fields():
    # pipeline_id/task_name presence is checked, not non-emptiness.
    w = PythonTaskWorker()
    res = json.loads(w.execute_payload(json.dumps({"pipeline_id": "", "task_name": ""})))
    assert res["status"] == "failed"
    assert "No python task handler" in res["error"]


def test_payload_field_wrong_type():
    w = PythonTaskWorker()
    res = json.loads(w.execute_payload(json.dumps({
        "pipeline_id": "p", "task_name": "t", "payload": "not-a-dict"
    })))
    assert res["status"] == "failed"
    assert "must be an object" in res["error"]


def test_payload_field_null_defaults_ok():
    w = _worker_with(lambda p: "fine")
    res = json.loads(w.execute_payload(json.dumps({
        "pipeline_id": "p", "task_name": "t", "payload": None
    })))
    # payload=None is not a dict -> validation fails (get default only applies
    # when key missing? actually .get returns None which is not dict -> fail)
    # Confirm actual behavior: data.get("payload", {}) returns None -> fails.
    assert res["status"] == "failed"


def test_payload_field_missing_defaults_to_empty_dict():
    w = _worker_with(lambda p: {"keys": sorted(p.keys())})
    res = json.loads(w.execute_payload(json.dumps({
        "pipeline_id": "p", "task_name": "t"
    })))
    assert res["status"] == "completed"
    assert res["output"] == {"keys": []}


def test_oversized_payload_exact_boundary():
    w = PythonTaskWorker(max_payload_bytes=10)
    # 10-byte limit; craft payload just over.
    res = json.loads(w.execute_payload(json.dumps({
        "pipeline_id": "p", "task_name": "t", "payload": {"x": "0123456789"}
    })))
    assert res["status"] == "failed"
    assert "exceeds max size" in res["error"]


# --- handler behavior ---

def test_handler_returning_none_is_completed():
    w = _worker_with(lambda p: None)
    res = json.loads(w.execute_payload(json.dumps({
        "pipeline_id": "p", "task_name": "t", "payload": {}
    })))
    assert res["status"] == "completed"
    assert res["output"] is None


def test_handler_receives_payload_dict():
    seen = {}
    def handler(p):
        seen.update(p)
        return "ok"
    w = _worker_with(handler)
    w.execute_payload(json.dumps({
        "pipeline_id": "p", "task_name": "t",
        "payload": {"nested": {"a": [1, 2]}, "n": 5}
    }))
    assert seen == {"nested": {"a": [1, 2]}, "n": 5}


def test_handler_nonserializable_output_fails_gracefully():
    w = _worker_with(lambda p: {"bad": object()})
    # json.dumps of the result raises inside the handler try/except, so the
    # worker reports a failed TaskResult rather than crashing.
    res = json.loads(w.execute_payload(json.dumps({
        "pipeline_id": "p", "task_name": "t", "payload": {}
    })))
    assert res["status"] == "failed"
    assert "not JSON serializable" in res["error"]


# --- stats counters ---

def test_stats_accumulate_across_calls():
    w = PythonTaskWorker()
    w.register_task("ok", lambda p: 1)
    for i in range(3):
        w.execute_payload(json.dumps({"pipeline_id": "p", "task_name": "ok", "payload": {}}))
    w.execute_payload(json.dumps({"pipeline_id": "p", "task_name": "nope", "payload": {}}))
    w.execute_payload("{bad")
    assert w.stats() == {"executed": 5, "succeeded": 3, "failed": 2}


def test_stats_returns_copy():
    w = PythonTaskWorker()
    s = w.stats()
    s["executed"] = 999
    assert w.stats()["executed"] == 0


# --- register_task ---

def test_register_task_non_string_name_rejected():
    w = PythonTaskWorker()
    with pytest.raises(ValueError):
        w.register_task(None, lambda p: None)
    with pytest.raises(ValueError):
        w.register_task(123, lambda p: None)


def test_register_task_overwrite_warns(caplog):
    w = PythonTaskWorker()
    w.register_task("t", lambda p: "first")
    with caplog.at_level("WARNING"):
        w.register_task("t", lambda p: "second")
    assert "overwriting" in caplog.text
    res = json.loads(w.execute_payload(json.dumps({
        "pipeline_id": "p", "task_name": "t", "payload": {}
    })))
    assert res["output"] == "second"


# --- execute_batch ---

def test_execute_batch_empty_lines_skipped():
    w = _worker_with(lambda p: "x")
    out = w.execute_batch(["", "   ", "\n"])
    assert out == ""


def test_execute_batch_mixed_results():
    w = PythonTaskWorker()
    w.register_task("ok", lambda p: p.get("v"))
    lines = [
        json.dumps({"pipeline_id": "p", "task_name": "ok", "payload": {"v": 1}}),
        "not json at all",
        json.dumps({"pipeline_id": "p", "task_name": "missing", "payload": {}}),
    ]
    results = [json.loads(l) for l in w.execute_batch(lines).splitlines()]
    assert [r["status"] for r in results] == ["completed", "failed", "failed"]


def test_execute_batch_accepts_iterable():
    w = _worker_with(lambda p: "y")
    out = w.execute_batch(iter([json.dumps({"pipeline_id": "p", "task_name": "t", "payload": {}})]))
    assert json.loads(out)["status"] == "completed"


# --- result shape ---

def test_result_has_timestamps_and_duration():
    w = _worker_with(lambda p: "z")
    res = json.loads(w.execute_payload(json.dumps({
        "pipeline_id": "pipe-x", "task_name": "t", "payload": {}
    })))
    assert res["status"] == "completed"
    assert res["started_at"].endswith("Z")
    assert res["finished_at"].endswith("Z")
    assert isinstance(res["duration_ms"], float)
    assert res["duration_ms"] >= 0
    assert res["error"] is None


def test_failed_result_has_error_and_no_output():
    w = PythonTaskWorker()
    res = json.loads(w.execute_payload("garbage"))
    assert res["status"] == "failed"
    assert res["error"]
    assert res["output"] is None
    assert res["pipeline_id"] == "unknown"


# --- CLI e2e: pipe JSON through worker stdin/stdout ---

def test_cli_batch_mode_e2e():
    repo = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    env = dict(os.environ)
    env["MAGE_WORKER_HANDLERS"] = "examples.python_pipeline.handlers"
    env["MAGE_WORKER_LOG"] = "WARNING"

    lines = [
        json.dumps({"pipeline_id": "e2e", "task_name": "fetch_chapters",
                    "payload": {"source": "cli", "limit": 2}}),
        json.dumps({"pipeline_id": "e2e", "task_name": "normalize_records",
                    "payload": {"chapters": [{"id": "c1", "title": "One"}]}}),
        json.dumps({"pipeline_id": "e2e", "task_name": "write_output",
                    "payload": {"records": [{"chapter_id": "c1"}], "destination": "test"}}),
        json.dumps({"pipeline_id": "e2e", "task_name": "nonexistent", "payload": {}}),
    ]
    proc = subprocess.run(
        [sys.executable, "-m", "pkg.worker.worker"],
        input="\n".join(lines) + "\n",
        capture_output=True, text=True, env=env, cwd=repo, timeout=30,
    )
    assert proc.returncode == 0, proc.stderr
    out_lines = [l for l in proc.stdout.splitlines() if l.strip()]
    assert len(out_lines) == 4, proc.stdout
    results = [json.loads(l) for l in out_lines]
    assert [r["status"] for r in results] == ["completed"] * 3 + ["failed"]
    assert results[0]["output"]["source"] == "cli"
    assert results[1]["output"]["count"] == 1
    assert results[2]["output"]["written"] == 1
    assert "nonexistent" in results[3]["error"]


def test_cli_without_handlers_module_fails_tasks():
    repo = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    env = dict(os.environ)
    env.pop("MAGE_WORKER_HANDLERS", None)
    env["MAGE_WORKER_LOG"] = "WARNING"
    payload = json.dumps({"pipeline_id": "p", "task_name": "x", "payload": {}})
    proc = subprocess.run(
        [sys.executable, "-m", "pkg.worker.worker"],
        input=payload + "\n",
        capture_output=True, text=True, env=env, cwd=repo, timeout=30,
    )
    assert proc.returncode == 0
    res = json.loads(proc.stdout.strip())
    assert res["status"] == "failed"
    assert "No python task handler" in res["error"]
