import json
import logging
import os
import sys
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, Optional

log = logging.getLogger("mage.worker")


@dataclass
class TaskResult:
    status: str
    pipeline_id: str
    task_name: str
    output: Any
    error: Optional[str] = None
    started_at: Optional[str] = None
    finished_at: Optional[str] = None
    duration_ms: Optional[float] = None


class TaskValidationError(ValueError):
    """Raised when a dispatch payload is structurally invalid."""


class PythonTaskWorker:
    def __init__(self, max_payload_bytes: int = 10 * 1024 * 1024):
        self.handlers: Dict[str, Callable[[Dict[str, Any]], Any]] = {}
        self.max_payload_bytes = max_payload_bytes
        self._stats = {"executed": 0, "succeeded": 0, "failed": 0}

    def register_task(self, name: str, handler: Callable[[Dict[str, Any]], Any]):
        if not name or not isinstance(name, str):
            raise ValueError("task name must be a non-empty string")
        if name in self.handlers:
            log.warning("overwriting handler for task '%s'", name)
        self.handlers[name] = handler

    def stats(self) -> Dict[str, int]:
        return dict(self._stats)

    def _parse_payload(self, raw: str) -> Dict[str, Any]:
        if len(raw.encode("utf-8", errors="replace")) > self.max_payload_bytes:
            raise TaskValidationError(
                f"payload exceeds max size {self.max_payload_bytes} bytes"
            )
        try:
            data = json.loads(raw)
        except json.JSONDecodeError as e:
            raise TaskValidationError(f"invalid json: {e}") from e
        if not isinstance(data, dict):
            raise TaskValidationError("payload must be a JSON object")
        if "pipeline_id" not in data or "task_name" not in data:
            raise TaskValidationError("payload requires 'pipeline_id' and 'task_name'")
        if not isinstance(data.get("payload", {}), dict):
            raise TaskValidationError("'payload' field must be an object")
        return data

    def execute_payload(self, raw_json: str) -> str:
        started = time.monotonic()
        started_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        try:
            data = self._parse_payload(raw_json)
        except TaskValidationError as e:
            self._stats["executed"] += 1
            self._stats["failed"] += 1
            res = TaskResult(
                status="failed",
                pipeline_id="unknown",
                task_name="",
                output=None,
                error=str(e),
                started_at=started_at,
                finished_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                duration_ms=(time.monotonic() - started) * 1000,
            )
            return json.dumps(res.__dict__)

        pipeline_id = str(data.get("pipeline_id", "unknown"))
        task_name = str(data.get("task_name", ""))
        payload = data.get("payload", {})

        if task_name not in self.handlers:
            res = TaskResult(
                status="failed",
                pipeline_id=pipeline_id,
                task_name=task_name,
                output=None,
                error=f"No python task handler registered for '{task_name}'",
                started_at=started_at,
                finished_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                duration_ms=(time.monotonic() - started) * 1000,
            )
            self._stats["executed"] += 1
            self._stats["failed"] += 1
            return json.dumps(res.__dict__)

        try:
            out = self.handlers[task_name](payload)
            res = TaskResult(
                status="completed",
                pipeline_id=pipeline_id,
                task_name=task_name,
                output=out,
                started_at=started_at,
                finished_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                duration_ms=(time.monotonic() - started) * 1000,
            )
            self._stats["executed"] += 1
            self._stats["succeeded"] += 1
            return json.dumps(res.__dict__)
        except Exception as e:
            log.exception("task '%s' in pipeline '%s' failed", task_name, pipeline_id)
            res = TaskResult(
                status="failed",
                pipeline_id=pipeline_id,
                task_name=task_name,
                output=None,
                error=str(e),
                started_at=started_at,
                finished_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                duration_ms=(time.monotonic() - started) * 1000,
            )
            self._stats["executed"] += 1
            self._stats["failed"] += 1
            return json.dumps(res.__dict__)

    def execute_batch(self, lines) -> str:
        """Execute multiple JSON payloads (one per line); returns one result JSON per line."""
        results = []
        for line in lines:
            line = line.strip()
            if line:
                results.append(self.execute_payload(line))
        return "\n".join(results)


def load_handlers(worker: PythonTaskWorker, module_path: str) -> None:
    """Import a handlers module and call its register(worker) function."""
    import importlib

    mod = importlib.import_module(module_path)
    register = getattr(mod, "register", None)
    if register is None:
        raise RuntimeError(f"handlers module '{module_path}' has no register(worker) function")
    register(worker)


def main() -> None:
    """stdin/stdout batch mode.

    Reads one JSON task payload per line from stdin and writes one JSON result
    per line to stdout. Handlers are loaded from the module named by the
    MAGE_WORKER_HANDLERS environment variable (must expose register(worker)).
    """
    logging.basicConfig(
        level=os.environ.get("MAGE_WORKER_LOG", "INFO"),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )

    worker = PythonTaskWorker()
    handlers_module = os.environ.get("MAGE_WORKER_HANDLERS")
    if handlers_module:
        load_handlers(worker, handlers_module)

    for line in sys.stdin:
        result = worker.execute_payload(line)
        sys.stdout.write(result + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
