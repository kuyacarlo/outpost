#!/usr/bin/env python3
"""Black-box acceptance evals for offline-pipeline. Stdlib only."""

from __future__ import annotations

import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

TOKEN = "eval-secret"
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BINARY = os.path.join(REPO, "bin", "pipeline")
WORKER = os.path.join(REPO, "engine", "worker.py")


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


class Server:
    def __init__(self, tmp: str, port: int):
        self.port = port
        self.db = os.path.join(tmp, "pipeline.db")
        self.data = os.path.join(tmp, "data")
        self.log = open(os.path.join(tmp, "server.log"), "ab")
        os.makedirs(self.data, exist_ok=True)
        env = {
            "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
            "HOME": tmp,
            "TMPDIR": tmp,
            "PYTHONDONTWRITEBYTECODE": "1",
            "PIPELINE_AUTH_TOKEN": TOKEN,
        }
        self.proc = subprocess.Popen(
            [
                BINARY,
                "-addr", f"127.0.0.1:{port}",
                "-db", self.db,
                "-data-dir", self.data,
                "-worker", "python3",
                "-worker-script", WORKER,
                "-auth-token", TOKEN,
            ],
            cwd=REPO,
            env=env,
            stdout=self.log,
            stderr=subprocess.STDOUT,
        )

    def wait_health(self, timeout: float = 10.0) -> None:
        deadline = time.time() + timeout
        while time.time() < deadline:
            if self.proc.poll() is not None:
                raise AssertionError(f"server exited early with {self.proc.returncode}")
            try:
                status, body = self.request("GET", "/healthz", auth=False)
                if status == 200 and body.get("status") == "ok":
                    return
            except Exception:
                pass
            time.sleep(0.05)
        raise AssertionError("server did not become healthy")

    def request(self, method: str, path: str, body=None, auth: bool = True):
        data = None
        headers = {"Accept": "application/json"}
        if body is not None:
            if isinstance(body, str):
                data = body.encode()
            else:
                data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        if auth:
            headers["Authorization"] = f"Bearer {TOKEN}"
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}",
            data=data,
            headers=headers,
            method=method,
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                raw = resp.read().decode()
                return resp.status, (json.loads(raw) if raw else {})
        except urllib.error.HTTPError as e:
            raw = e.read().decode()
            try:
                parsed = json.loads(raw) if raw else {}
            except Exception:
                parsed = {"raw": raw}
            return e.code, parsed

    def stop(self, sig=signal.SIGTERM) -> None:
        if self.proc.poll() is None:
            self.proc.send_signal(sig)
            try:
                self.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait(timeout=5)
        self.log.close()

    def restart(self, port: int) -> "Server":
        self.stop()
        s = Server(os.path.dirname(self.db), port)
        s.wait_health()
        return s

    def wait_run(self, run_id: str, statuses: set[str], timeout: float = 20.0):
        deadline = time.time() + timeout
        last = None
        while time.time() < deadline:
            status, run = self.request("GET", f"/api/v1/runs/{run_id}")
            last = run
            if status == 200 and run.get("status") in statuses:
                return run
            time.sleep(0.05)
        raise AssertionError(f"run {run_id} did not reach {statuses}; last={last}")


PASSED = []


def check(name: str, fn):
    fn()
    PASSED.append(name)
    print(f"PASS {name}")


def write_file(path: str, text: str) -> None:
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def main() -> int:
    if not os.path.exists(BINARY):
        raise SystemExit(f"missing binary {BINARY}; run go build first")
    if not os.path.exists(WORKER):
        raise SystemExit(f"missing worker {WORKER}")

    tmp = tempfile.mkdtemp(prefix="offline-pipeline-eval-")
    port = free_port()
    server = Server(tmp, port)
    try:
        check("K1 boot + health", lambda: server.wait_health())

        def auth_checks():
            s1, _ = server.request("GET", "/api/v1/pipelines", auth=False)
            assert s1 == 401, s1
            req = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/v1/pipelines",
                headers={"Authorization": "Bearer wrong"},
            )
            try:
                urllib.request.urlopen(req, timeout=5)
                raise AssertionError("wrong token accepted")
            except urllib.error.HTTPError as e:
                assert e.code == 401, e.code
            s2, body = server.request("GET", "/api/v1/pipelines")
            assert s2 == 200 and "pipelines" in body, (s2, body)
            s3, _ = server.request("GET", "/healthz", auth=False)
            assert s3 == 200, s3

        check("K4 auth", auth_checks)

        chain = {
            "id": "sales_chain",
            "name": "Sales chain",
            "tasks": [
                {
                    "id": "seed",
                    "type": "sql",
                    "query": (
                        "CREATE TABLE IF NOT EXISTS raw_sales (region TEXT, amount REAL);"
                        "DELETE FROM raw_sales;"
                        "INSERT INTO raw_sales VALUES ('north', 10), ('south', 20), ('north', 5);"
                    ),
                },
                {
                    "id": "totals",
                    "type": "sql",
                    "depends_on": ["seed"],
                    "output_table": "clean_region_totals",
                    "query": "SELECT region, SUM(amount) AS total FROM raw_sales GROUP BY region ORDER BY region",
                },
                {
                    "id": "summarize",
                    "type": "python",
                    "depends_on": ["totals"],
                    "code": (
                        "rows = db.execute('SELECT region, total FROM clean_region_totals ORDER BY total DESC').fetchall()\n"
                        "grand = db.execute('SELECT SUM(total) FROM clean_region_totals').fetchone()[0]\n"
                        "db.execute('DROP TABLE IF EXISTS analytics_summary')\n"
                        "db.execute('CREATE TABLE analytics_summary (label TEXT, value REAL)')\n"
                        "db.executemany('INSERT INTO analytics_summary VALUES (?, ?)', [('grand_total', grand), ('top_region', rows[0][0])])\n"
                        "result = {'grand_total': grand, 'top': rows[0][0]}"
                    ),
                },
                {
                    "id": "finalize",
                    "type": "sql",
                    "depends_on": ["summarize"],
                    "output_table": "analytics_summary_final",
                    "query": "SELECT label, value FROM analytics_summary ORDER BY label",
                },
            ],
        }

        state = {"run1": None}

        def create_and_run():
            status, p = server.request("POST", "/api/v1/pipelines", chain)
            assert status in (200, 201), (status, p)
            status, listing = server.request("GET", "/api/v1/pipelines")
            assert status == 200 and any(x["id"] == "sales_chain" for x in listing["pipelines"]), listing
            status, got = server.request("GET", "/api/v1/pipelines/sales_chain")
            assert status == 200 and len(got["tasks"]) == 4, got
            status, r = server.request("POST", "/api/v1/pipelines/sales_chain/runs", {"payload": {"week": 1}})
            assert status == 202 and r.get("run_id"), (status, r)
            state["run1"] = r["run_id"]

        check("K5 create/list/get pipeline + run", create_and_run)

        def chain_exec():
            run = server.wait_run(state["run1"], {"passed", "failed"})
            assert run["status"] == "passed", run
            assert [t["status"] for t in run["tasks"]] == ["passed"] * 4, run["tasks"]
            status, table = server.request("GET", "/api/v1/tables/analytics_summary_final")
            assert status == 200, (status, table)
            rows = table["rows"]
            assert rows == [["grand_total", 35.0], ["top_region", "south"]], rows
            status, preview = server.request("GET", "/api/v1/tables/clean_region_totals")
            assert status == 200 and len(preview["rows"]) == 2, preview
            status, tables = server.request("GET", "/api/v1/tables")
            names = {t["name"] for t in tables["tables"]}
            assert {"analytics_summary_final", "clean_region_totals"}.issubset(names), names
            status, runs = server.request("GET", "/api/v1/runs")
            assert status == 200 and runs["runs"][0]["id"] == state["run1"], runs

        check("K2 SQL->Python->SQL chain + tables", chain_exec)

        def graph_checks():
            cyclic = {
                "id": "cyclic",
                "name": "Cyclic",
                "tasks": [
                    {"id": "a", "type": "sql", "query": "SELECT 1", "depends_on": ["b"]},
                    {"id": "b", "type": "sql", "query": "SELECT 1", "depends_on": ["a"]},
                ],
            }
            s, _ = server.request("POST", "/api/v1/pipelines", cyclic)
            assert s == 400, s
            missing = {
                "id": "missing_dep",
                "name": "Missing dep",
                "tasks": [{"id": "a", "type": "sql", "query": "SELECT 1", "depends_on": ["nope"]}],
            }
            s, _ = server.request("POST", "/api/v1/pipelines", missing)
            assert s == 400, s
            failing = {
                "id": "failing_chain",
                "name": "Failing chain",
                "tasks": [
                    {"id": "boom", "type": "python", "code": "raise RuntimeError('kaboom')"},
                    {
                        "id": "after",
                        "type": "sql",
                        "depends_on": ["boom"],
                        "query": "SELECT 1",
                    },
                ],
            }
            s, _ = server.request("POST", "/api/v1/pipelines", failing)
            assert s in (200, 201), s
            s, r = server.request("POST", "/api/v1/pipelines/failing_chain/runs", {})
            assert s == 202, s
            run = server.wait_run(r["run_id"], {"failed", "passed"})
            assert run["status"] == "failed", run
            by_id = {t["id"]: t for t in run["tasks"]}
            assert by_id["boom"]["status"] == "failed", by_id
            assert by_id["after"]["status"] == "skipped", by_id

        check("K2b cycle/missing dep rejection + failure skips downstream", graph_checks)

        def api_errors():
            s, _ = server.request("GET", "/api/v1/runs/does-not-exist")
            assert s == 404, s
            s, _ = server.request("GET", "/api/v1/pipelines/does-not-exist")
            assert s == 404, s
            s, _ = server.request("GET", "/api/v1/tables/does_not_exist")
            assert s == 404, s
            s, _ = server.request("POST", "/api/v1/pipelines", "{not json")
            assert s == 400, s

        check("K5 error statuses", api_errors)

        def persistence_and_recovery():
            slow = {
                "id": "slow_recover",
                "name": "Slow recover",
                "tasks": [
                    {
                        "id": "work",
                        "type": "python",
                        "code": (
                            "import time\n"
                            "time.sleep(2)\n"
                            "db.execute('DROP TABLE IF EXISTS recovered')\n"
                            "db.execute('CREATE TABLE recovered (value TEXT)')\n"
                            "db.execute(\"INSERT INTO recovered VALUES ('ok')\")\n"
                            "result = {'recovered': True}"
                        ),
                    }
                ],
            }
            s, _ = server.request("POST", "/api/v1/pipelines", slow)
            assert s in (200, 201), s
            s, r = server.request("POST", "/api/v1/pipelines/slow_recover/runs", {})
            assert s == 202, s
            run_id = r["run_id"]
            deadline = time.time() + 5
            while time.time() < deadline:
                s, run = server.request("GET", f"/api/v1/runs/{run_id}")
                if run.get("status") == "running":
                    break
                time.sleep(0.02)
            else:
                raise AssertionError("slow run never reached running")
            server.stop(signal.SIGKILL)
            server2 = Server(tmp, free_port())
            try:
                server2.wait_health()
                # completed run and its table survived
                s, old = server2.request("GET", f"/api/v1/runs/{state['run1']}")
                assert s == 200 and old["status"] == "passed", old
                s, table = server2.request("GET", "/api/v1/tables/analytics_summary_final")
                assert s == 200 and len(table["rows"]) == 2, table
                # interrupted run recovered and finishes
                recovered = server2.wait_run(run_id, {"passed", "failed"}, timeout=15)
                assert recovered["status"] == "passed", recovered
                s, rec = server2.request("GET", "/api/v1/tables/recovered")
                assert s == 200 and rec["rows"] == [["ok"]], rec
            finally:
                server2.stop()
            # keep outer teardown harmless
            server.proc = subprocess.Popen(["true"])

        check("K3 persistence + interrupted run recovery", persistence_and_recovery)
    finally:
        try:
            server.stop()
        except Exception:
            pass
        shutil.rmtree(tmp, ignore_errors=True)

    print(f"\n{len(PASSED)} eval groups passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
