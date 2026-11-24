import { queryOptions } from '@tanstack/react-query';
import type { Namespace, TableDetail } from '@outpost/fixtures/types';
import { api, post } from './client';

export const namespacesQuery = queryOptions({ queryKey: ['tables'], queryFn: () => api<Namespace[]>('/tables') });
export const tableQuery = (ns: string, table: string) =>
  queryOptions({ queryKey: ['tables', ns, table], queryFn: () => api<TableDetail>(`/tables/${encodeURIComponent(ns)}/${encodeURIComponent(table)}`) });
export const exportTable = (ns: string, table: string) =>
  post<{ path: string; label: string }>(`/tables/${encodeURIComponent(ns)}/${encodeURIComponent(table)}/export`);
