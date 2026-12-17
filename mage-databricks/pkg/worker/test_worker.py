import json
import pytest
from pkg.worker.worker import PythonTaskWorker, TaskValidationError


def test_worker_success():
    worker = PythonTaskWorker()
    worker.register_task("fetch_chapters", lambda p: {"count": 12, "source": p.get("source")})

    payload = json.dumps({
        "pipeline_id": "mangadex_ingest",
        "task_name": "fetch_chapters",
        "payload": {"source": "api"}
    })

    res_raw = worker.execute_payload(payload)
    res = json.loads(res_raw)

    assert res["status"] == "completed"
    assert res["pipeline_id"] == "mangadex_ingest"
    assert res["task_name"] == "fetch_chapters"
    assert res["output"]["count"] == 12
    assert res["duration_ms"] is not None


def test_worker_unknown_task():
    worker = PythonTaskWorker()
    payload = json.dumps({
        "pipeline_id": "mangadex_ingest",
        "task_name": "non_existent",
        "payload": {}
    })

    res_raw = worker.execute_payload(payload)
    res = json.loads(res_raw)

    assert res["status"] == "failed"
    assert "No python task handler" in res["error"]


def test_worker_execute_batch():
    worker = PythonTaskWorker()
    worker.register_task("echo", lambda p: {"got": p})

    lines = [
        json.dumps({"pipeline_id": "p1", "task_name": "echo", "payload": {"n": 1}}),
        "",
        json.dumps({"pipeline_id": "p1", "task_name": "missing", "payload": {}}),
        json.dumps({"pipeline_id": "p1", "task_name": "echo", "payload": {"n": 2}}),
    ]

    out = worker.execute_batch(lines)
    results = [json.loads(l) for l in out.splitlines()]

    assert len(results) == 3
    assert results[0]["status"] == "completed"
    assert results[0]["output"] == {"got": {"n": 1}}
    assert results[1]["status"] == "failed"
    assert results[2]["status"] == "completed"


def test_worker_load_handlers(tmp_path, monkeypatch):
    mod = tmp_path / "my_handlers.py"
    mod.write_text(
        "def register(worker):\n"
        "    worker.register_task('hi', lambda p: 'hello ' + p.get('name', '?'))\n"
    )
    monkeypatch.syspath_prepend(str(tmp_path))

    from pkg.worker.worker import PythonTaskWorker, load_handlers

    worker = PythonTaskWorker()
    load_handlers(worker, "my_handlers")

    res = json.loads(worker.execute_payload(
        json.dumps({"pipeline_id": "p", "task_name": "hi", "payload": {"name": "world"}})
    ))
    assert res["status"] == "completed"
    assert res["output"] == "hello world"


def test_worker_invalid_json():
    worker = PythonTaskWorker()
    res = json.loads(worker.execute_payload("{not json"))
    assert res["status"] == "failed"
    assert "invalid json" in res["error"]


def test_worker_missing_fields():
    worker = PythonTaskWorker()
    res = json.loads(worker.execute_payload(json.dumps({"foo": "bar"})))
    assert res["status"] == "failed"
    assert "pipeline_id" in res["error"]


def test_worker_payload_not_object():
    worker = PythonTaskWorker()
    res = json.loads(worker.execute_payload(
        json.dumps({"pipeline_id": "p", "task_name": "t", "payload": [1, 2, 3]})
    ))
    assert res["status"] == "failed"
    assert "must be an object" in res["error"]


def test_worker_oversized_payload():
    worker = PythonTaskWorker(max_payload_bytes=100)
    res = json.loads(worker.execute_payload(
        json.dumps({
            "pipeline_id": "p",
            "task_name": "t",
            "payload": {"blob": "x" * 500}
        })
    ))
    assert res["status"] == "failed"
    assert "exceeds max size" in res["error"]


def test_worker_handler_exception():
    worker = PythonTaskWorker()
    def boom(p):
        raise RuntimeError("kaput")
    worker.register_task("boom", boom)

    res = json.loads(worker.execute_payload(
        json.dumps({"pipeline_id": "p", "task_name": "boom", "payload": {}})
    ))
    assert res["status"] == "failed"
    assert res["error"] == "kaput"
    assert res["finished_at"] is not None


def test_worker_stats():
    worker = PythonTaskWorker()
    worker.register_task("ok", lambda p: "fine")

    worker.execute_payload(json.dumps({"pipeline_id": "p", "task_name": "ok", "payload": {}}))
    worker.execute_payload(json.dumps({"pipeline_id": "p", "task_name": "missing", "payload": {}}))
    worker.execute_payload("garbage")

    s = worker.stats()
    assert s == {"executed": 3, "succeeded": 1, "failed": 2}


def test_register_task_validation():
    worker = PythonTaskWorker()
    with pytest.raises(ValueError):
        worker.register_task("", lambda p: None)
