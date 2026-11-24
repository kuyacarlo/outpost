// One dataset for the whole build: MSW handlers, the site demo and tests all read from here.
// JSON stays plain so it can be diffed against real FastAPI responses later; types live in ./types.
import authJson from '../data/auth.json';
import askJson from '../data/ask.json';
import demoJson from '../data/demo.json';
import nodeJson from '../data/node.json';
import notebookRunJson from '../data/notebook-run.json';
import notebooksJson from '../data/notebooks.json';
import overviewJson from '../data/overview.json';
import pipelineRunJson from '../data/pipeline-run.json';
import pipelinesJson from '../data/pipelines.json';
import runsJson from '../data/runs.json';
import settingsActionsJson from '../data/settings-actions.json';
import settingsJson from '../data/settings.json';
import syncJson from '../data/sync.json';
import tablesJson from '../data/tables.json';
import usersJson from '../data/users.json';
import type {
  ApiError, AskAnswer, AuthFixtures, CreatedToken, DemoData, Namespace, NodeInfo, Notebook,
  NotebookSummary, OverviewData, Pipeline, PipelineSummary, RunResult, RunsWindow, SettingsData,
  SyncData, TableDetail, TableFreshness, User,
} from './types';

export * from './types';

// JSON imports widen string unions to `string`; test/fixtures.test.ts checks every enum value instead.
const as = <T>(v: unknown) => v as T;

export const node = as<NodeInfo>(nodeJson);
export const auth = as<AuthFixtures>(authJson);
export const pipelines = as<Pipeline[]>(pipelinesJson);
export const pipelineRun = as<RunResult>(pipelineRunJson);
export const ask = as<AskAnswer>(askJson);
export const notebooks = as<Notebook[]>(notebooksJson);
export const notebookRun = as<RunResult>(notebookRunJson);
export const runs = as<RunsWindow>(runsJson);
export const tables = as<{ namespaces: Namespace[]; details: TableDetail[] }>(tablesJson);
export const sync = as<SyncData>(syncJson);
export const users = as<User[]>(usersJson);
export const settings: SettingsData = { ...as<Omit<SettingsData, 'users'>>(settingsJson), users };
export const settingsActions = as<{
  created_token: CreatedToken;
  invite_code: { code: string; valid_hours: number };
  reset_code: { code: string; valid_hours: number };
  diagnostics: { written_to: string };
  backup: { written_to: string };
  restore_test: { passed: boolean; label: string };
  update: { found: boolean; label: string };
  error: ApiError;
}>(settingsActionsJson);
export const demo = as<DemoData>(demoJson);

const overviewRaw = as<{ attention: OverviewData['attention']; recent_run_ids: string[]; freshness: TableFreshness[] }>(overviewJson);
export const overview: OverviewData = {
  attention: overviewRaw.attention,
  recent_runs: overviewRaw.recent_run_ids.map((id) => {
    const run = runs.runs.find((r) => r.id === id);
    if (!run) throw new Error(`overview.json: unknown run ${id}`);
    return run;
  }),
  freshness: overviewRaw.freshness,
};

/** List shapes (summaries) as the API returns them from collection endpoints. */
export const pipelineSummaries: PipelineSummary[] = pipelines.map(
  ({ id, name, path, schedule, last_run_status, last_run_at }) => ({ id, name, path, schedule, last_run_status, last_run_at }),
);
export const notebookSummaries: NotebookSummary[] = notebooks.map(
  ({ id, title, path, edited_at, edited_label }) => ({ id, title, path, edited_at, edited_label }),
);

/** Every fixture, keyed by domain. */
export const fixtures = {
  node, auth, pipelines, pipelineRun, ask, notebooks, notebookRun, runs, overview, tables, sync,
  users, settings, settingsActions, demo,
} as const;
