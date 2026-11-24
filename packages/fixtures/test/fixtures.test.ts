import { describe, expect, it } from 'vitest';
import {
  SETTINGS_SECTIONS, auth, demo, notebooks, overview, pipelines, runs, settings, sync, tables,
  type Cell, type CellOutputData,
} from '../src/index';

const oneOf = (allowed: readonly string[], v: unknown, where: string) =>
  expect(allowed, `${where}: "${String(v)}"`).toContain(v);

function checkCell(c: Cell, where: string) {
  oneOf(['sql', 'python', 'markdown'], c.kind, `${where}.kind`);
  oneOf(['never_run', 'queued', 'running', 'idle', 'edited', 'stale', 'error'], c.state, `${where}.state`);
  expect(c.count === null || c.count === '*' || Number.isInteger(c.count), `${where}.count`).toBe(true);
  c.outputs.forEach((o: CellOutputData, i) => {
    oneOf(['table', 'bars', 'result', 'html'], o.type, `${where}.outputs[${i}].type`);
    if (o.type === 'table') for (const r of o.rows) expect(r).toHaveLength(o.columns.length);
    if (o.type === 'result') oneOf(['success', 'danger', 'neutral'], o.tone, `${where}.outputs[${i}].tone`);
  });
}

describe('fixtures match the API contract', () => {
  it('cells in pipelines, notebooks and the demo use valid kinds, states and outputs', () => {
    pipelines.forEach((p) => p.cells.forEach((c) => checkCell(c, `pipelines.${p.id}.${c.id}`)));
    notebooks.forEach((n) => n.cells.forEach((c) => checkCell(c, `notebooks.${n.id}.${c.id}`)));
    demo.personas.forEach((p) => p.notebook.cells.forEach((c) => checkCell(c, `demo.${p.id}.${c.id}`)));
  });

  it('lineage statuses are known', () => {
    for (const p of pipelines) for (const n of p.lineage)
      oneOf(['pending', 'running', 'done', 'stale', 'failed', 'editing'], n.status, `${p.id}.lineage.${n.id}`);
  });

  it('runs belong to known pipelines and sit inside the 24h window', () => {
    const ids = new Set(pipelines.map((p) => p.id));
    const start = Date.parse(runs.window_start);
    for (const r of runs.runs) {
      expect(ids.has(r.pipeline_id), r.id).toBe(true);
      oneOf(['passed', 'failed', 'running', 'queued'], r.status, `${r.id}.status`);
    }
    expect(runs.runs.filter((r) => Date.parse(r.started_at) >= start).length).toBeGreaterThan(0);
  });

  it('overview links point at routes that exist in the dataset', () => {
    for (const a of overview.attention) {
      const [, section, a1, a2] = a.link.to.split('/');
      if (section === 'pipelines') expect(pipelines.some((p) => p.id === a1)).toBe(true);
      if (section === 'tables') expect(tables.namespaces.find((n) => n.name === a1)?.tables).toContain(a2);
    }
    expect(overview.recent_runs).toHaveLength(5);
  });

  it('table details are listed in the catalog tree', () => {
    for (const d of tables.details) expect(tables.namespaces.find((n) => n.name === d.namespace)?.tables).toContain(d.name);
  });

  it('sync targets cover hub, bucket and USB', () => {
    expect(sync.targets.map((t) => t.kind).sort()).toEqual(['bucket', 'hub', 'usb']);
  });

  it('settings has data for every section', () => {
    for (const s of SETTINGS_SECTIONS) expect(settings, s).toHaveProperty(s === 'account' ? 'account' : s);
    // RAM estimate from the canvas: base 1 GB + enabled modules = ~8.6 GB of 16 GB.
    const est = settings.modules.items.filter((m) => m.enabled && !m.locked).reduce((t, m) => t + m.ram_gb, settings.modules.base_ram_gb);
    expect(est.toFixed(1)).toBe('8.6');
  });

  it('backup targets are a second disk and USB only (owner decision)', () => {
    expect(settings.backups.targets.map((t) => t.kind).sort()).toEqual(['second_disk', 'usb']);
  });

  it('lockout is 5 attempts for 15 minutes (owner decision)', () => {
    expect(auth.lockout).toEqual({ max_attempts: 5, minutes: 15 });
    expect(auth.locked.locked_minutes).toBe(15);
  });

  it('demo has three roles, each with its own side panel', () => {
    expect(demo.personas.map((p) => p.id)).toEqual(['analyst', 'engineer', 'scientist']);
    expect(new Set(demo.personas.map((p) => p.side.kind)).size).toBe(3);
  });
});
