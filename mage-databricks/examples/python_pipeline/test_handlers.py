import json

from examples.python_pipeline import handlers
from pkg.worker.worker import PythonTaskWorker, load_handlers


def _worker():
    w = PythonTaskWorker()
    load_handlers(w, "examples.python_pipeline.handlers")
    return w


def _run(w, task_name, payload):
    raw = json.dumps({"pipeline_id": "demo", "task_name": task_name, "payload": payload})
    return json.loads(w.execute_payload(raw))


def test_register_loads_three_handlers():
    w = _worker()
    assert set(w.handlers) == {"fetch_chapters", "normalize_records", "write_output"}


def test_fetch_chapters_defaults():
    res = _run(_worker(), "fetch_chapters", {})
    assert res["status"] == "completed"
    out = res["output"]
    assert out["source"] == "api"
    assert len(out["chapters"]) == 5  # default limit 10 capped at 5
    assert out["chapters"][0]["id"] == "ch-1"


def test_fetch_chapters_respects_limit_and_caps_at_5():
    w = _worker()
    res = _run(w, "fetch_chapters", {"source": "manga", "limit": 3})
    assert len(res["output"]["chapters"]) == 3
    assert res["output"]["source"] == "manga"

    res2 = _run(w, "fetch_chapters", {"limit": 100})
    assert len(res2["output"]["chapters"]) == 5


def test_fetch_chapters_bad_limit_raises():
    res = _run(_worker(), "fetch_chapters", {"limit": "not-a-number"})
    assert res["status"] == "failed"


def test_normalize_records_transforms():
    res = _run(_worker(), "normalize_records", {
        "chapters": [
            {"id": "ch-1", "title": "Chapter One"},
            {"id": "ch-2", "title": "The Beginning"},
        ]
    })
    assert res["status"] == "completed"
    out = res["output"]
    assert out["count"] == 2
    assert out["records"][0] == {"chapter_id": "ch-1", "label": "chapter_one"}
    assert out["records"][1]["label"] == "the_beginning"


def test_normalize_records_empty():
    res = _run(_worker(), "normalize_records", {})
    assert res["status"] == "completed"
    assert res["output"] == {"records": [], "count": 0}


def test_normalize_records_missing_title_key_fails():
    res = _run(_worker(), "normalize_records", {
        "chapters": [{"id": "ch-1"}]  # no title -> KeyError
    })
    assert res["status"] == "failed"
    assert "title" in res["error"]


def test_write_output_counts_records():
    res = _run(_worker(), "write_output", {
        "records": [{"chapter_id": "a"}, {"chapter_id": "b"}],
        "destination": "s3://bucket",
    })
    assert res["status"] == "completed"
    assert res["output"] == {"written": 2, "destination": "s3://bucket"}


def test_write_output_defaults():
    res = _run(_worker(), "write_output", {})
    assert res["output"] == {"written": 0, "destination": "stdout"}


def test_pipeline_chain_end_to_end():
    w = _worker()
    fetch = _run(w, "fetch_chapters", {"limit": 2})
    assert fetch["status"] == "completed"

    norm = _run(w, "normalize_records", {"chapters": fetch["output"]["chapters"]})
    assert norm["status"] == "completed"

    write = _run(w, "write_output", {
        "records": norm["output"]["records"],
        "destination": "demo",
    })
    assert write["status"] == "completed"
    assert write["output"]["written"] == norm["output"]["count"] == 2
