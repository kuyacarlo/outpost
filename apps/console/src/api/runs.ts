import { queryOptions } from '@tanstack/react-query';
import type { OverviewData, RunsWindow } from '@outpost/fixtures/types';
import { api, post } from './client';

export const runsQuery = queryOptions({ queryKey: ['runs', '24h'], queryFn: () => api<RunsWindow>('/runs?window=24h') });
export const overviewQuery = queryOptions({ queryKey: ['overview'], queryFn: () => api<OverviewData>('/overview') });
export const runAllPipelines = () => post<{ queued: number; label: string }>('/pipelines/run-all');
