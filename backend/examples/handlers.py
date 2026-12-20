"""Example handler module for offline-pipeline (`-handlers examples.handlers`)."""

from __future__ import annotations


def register(worker):
    @worker.register("echo")
    def echo(request):
        return {"echo": request.get("payload", {})}

    @worker.register("sum_inputs")
    def sum_inputs(request):
        total = 0
        for value in (request.get("inputs") or {}).values():
            if isinstance(value, dict):
                value = value.get("value", value.get("row_count", 0))
            if isinstance(value, (int, float)) and not isinstance(value, bool):
                total += value
        return {"sum": total}

    @worker.register("ping")
    def ping(request):
        return {"pong": True, "payload": request.get("payload", {})}
