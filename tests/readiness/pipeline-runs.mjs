#!/usr/bin/env node
/* Probe: T0-PIPELINE-RUNS
   Claim: POST /api/pipelines/{id}/run queues a pipeline run and GET /api/runs/{id} returns its status.
   Tier: 0 | Area: pipelines | applies_if: dev_audience
   Run: node tests/readiness/pipeline-runs.mjs
   Exit: 0 PASS | 1 FAIL | 2 ERROR */

import {
  assert,
  bootApi,
  createClient,
  createProbe,
  failSetup,
  jsonPost,
} from "./lib/harness.mjs";

const ID = "T0-PIPELINE-RUNS";
const { check, finish } = createProbe(ID);

const app = bootApi();
let base = "";
try {
  base = (await app.listen(0)).url;
} catch (e) {
  await failSetup(ID, e.message, app);
}
const api = createClient(() => base);

let pipelineId = "";
let runId = "";

try {
  await check("pipelines are listed with a runnable id", async () => {
    const res = await api("/api/pipelines");
    assert(res.status === 200, `GET /api/pipelines returned ${res.status}: ${res.text}`);
    const list = res.body?.data ?? [];
    assert(Array.isArray(list) && list.length > 0, `pipeline list is empty: ${res.text}`);
    pipelineId = list[0]?.id ?? "";
    assert(pipelineId !== "", `first pipeline has no id: ${JSON.stringify(list[0])}`);
  });

  await check("POST /api/pipelines/{id}/run queues a run", async () => {
    assert(pipelineId !== "", "no pipeline to run");
    const res = await api(`/api/pipelines/${pipelineId}/run`, jsonPost("POST", {}));
    assert(res.status === 200, `POST /api/pipelines/${pipelineId}/run returned ${res.status}: ${res.text}`);
    assert(res.body?.data?.ok === true, `body: ${res.text}`);
    runId = res.body?.data?.run_id ?? "";
    assert(runId !== "", `response carries no run id: ${res.text}`);
    assert(res.body?.data?.pipeline === pipelineId, `run was recorded for ${res.body?.data?.pipeline}`);
  });

  await check("GET /api/runs/{id} returns the run status", async () => {
    assert(runId !== "", "no run id to look up");
    const res = await api(`/api/runs/${runId}`);
    assert(res.status === 200, `GET /api/runs/${runId} returned ${res.status}: ${res.text}`);
    const run = res.body?.data ?? {};
    assert(typeof run.status === "string" && run.status !== "", `run has no status: ${res.text}`);
    assert(run.id === runId, `looked up ${runId}, got ${run.id}`);
  });

  await check("the queued run appears in the overview run timeline", async () => {
    assert(runId !== "", "no run id to look up");
    const res = await api("/api/overview");
    assert(res.status === 200, `GET /api/overview returned ${res.status}`);
    const runs = res.body?.data?.runs ?? [];
    const found = runs.find((r) => r.id === runId);
    assert(found, `run ${runId} is not in the overview timeline`);
    assert(found.pipeline === pipelineId, `run ${runId} is recorded against ${found.pipeline}`);
  });
} catch (e) {
  await failSetup(ID, `probe aborted: ${e.message}`, app);
}

await app.close();
process.exit(finish());
