"""Example end-to-end pipeline exercising the Python worker handlers.

Run with:
    MAGE_WORKER_HANDLERS=examples.python_pipeline.handlers \
        python3 -m pkg.worker.worker < examples/python_pipeline/tasks.jsonl
"""
import json
import subprocess
import sys
import os

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, REPO_ROOT)

from pkg.worker.worker import PythonTaskWorker, load_handlers  # noqa: E402


def main():
    worker = PythonTaskWorker()
    load_handlers(worker, "examples.python_pipeline.handlers")

    tasks = [
        {
            "pipeline_id": "mangadex_demo",
            "task_name": "fetch_chapters",
            "payload": {"source": "demo", "limit": 3},
        },
        {
            "pipeline_id": "mangadex_demo",
            "task_name": "normalize_records",
            "payload": {"chapters": [{"id": "ch-1", "title": "Chapter 1"}]},
        },
        {
            "pipeline_id": "mangadex_demo",
            "task_name": "write_output",
            "payload": {"records": [{"chapter_id": "ch-1"}], "destination": "demo"},
        },
    ]

    for t in tasks:
        res = json.loads(worker.execute_payload(json.dumps(t)))
        print(f"[{res['task_name']}] {res['status']} in {res['duration_ms']:.1f}ms")
        if res["status"] == "failed":
            print(f"  error: {res['error']}")
        else:
            print(f"  output: {json.dumps(res['output'])[:120]}")

    print(f"\nstats: {worker.stats()}")


if __name__ == "__main__":
    main()
