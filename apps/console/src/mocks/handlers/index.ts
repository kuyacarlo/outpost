// Handler registry. Each lane owns its own file; this list only grows by one import per domain.
import { authHandlers } from './auth';
import { nodeHandlers } from './node';
import { notebookHandlers } from './notebooks';
import { pipelineHandlers } from './pipelines';
import { runHandlers } from './runs';
import { settingsHandlers } from './settings';
import { syncHandlers } from './sync';
import { tableHandlers } from './tables';

export const handlers = [
  ...nodeHandlers,
  ...authHandlers,
  ...pipelineHandlers,
  ...notebookHandlers,
  ...runHandlers,
  ...tableHandlers,
  ...syncHandlers,
  ...settingsHandlers,
];
