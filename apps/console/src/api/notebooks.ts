import { queryOptions } from '@tanstack/react-query';
import type { Notebook, NotebookSummary, RunResult } from '@outpost/fixtures/types';
import { api, post } from './client';

export const notebooksQuery = queryOptions({ queryKey: ['notebooks'], queryFn: () => api<NotebookSummary[]>('/notebooks') });
export const notebookQuery = (id: string) =>
  queryOptions({ queryKey: ['notebooks', id], queryFn: () => api<Notebook>(`/notebooks/${encodeURIComponent(id)}`) });
export const runNotebook = (id: string) => post<RunResult>(`/notebooks/${encodeURIComponent(id)}/run`);
