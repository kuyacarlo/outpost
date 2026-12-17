"""Example worker handlers for the mage-databricks pipeline.

Loaded via MAGE_WORKER_HANDLERS=examples.python_pipeline.handlers when running
`python -m pkg.worker.worker`.
"""


def register(worker):
    worker.register_task("fetch_chapters", fetch_chapters)
    worker.register_task("normalize_records", normalize_records)
    worker.register_task("write_output", write_output)


def fetch_chapters(payload):
    source = payload.get("source", "api")
    limit = int(payload.get("limit", 10))
    # Simulated fetch; replace with real connector (HTTP, DB, etc.).
    return {
        "source": source,
        "chapters": [
            {"id": f"ch-{i}", "title": f"Chapter {i}"}
            for i in range(1, min(limit, 5) + 1)
        ],
    }


def normalize_records(payload):
    chapters = payload.get("chapters", [])
    return {
        "records": [
            {"chapter_id": c["id"], "label": c["title"].lower().replace(" ", "_")}
            for c in chapters
        ],
        "count": len(chapters),
    }


def write_output(payload):
    records = payload.get("records", [])
    # Simulated sink; in production write to S3/DB/queue here.
    return {
        "written": len(records),
        "destination": payload.get("destination", "stdout"),
    }
