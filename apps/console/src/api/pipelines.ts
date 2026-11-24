import { queryOptions } from '@tanstack/react-query';
import type { AskAnswer, Pipeline, PipelineSummary, RunResult } from '@outpost/fixtures/types';
import { api, post } from './client';

export const pipelinesQuery = queryOptions({ queryKey: ['pipelines'], queryFn: () => api<PipelineSummary[]>('/pipelines') });
export const pipelineQuery = (id: string) =>
  queryOptions({ queryKey: ['pipelines', id], queryFn: () => api<Pipeline>(`/pipelines/${encodeURIComponent(id)}`) });
export const runPipeline = (id: string) => post<RunResult>(`/pipelines/${encodeURIComponent(id)}/run`);
export const askPipeline = (id: string, question: string) => post<AskAnswer>(`/pipelines/${encodeURIComponent(id)}/ask`, { question });
