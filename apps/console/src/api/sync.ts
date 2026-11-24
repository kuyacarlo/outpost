import { queryOptions } from '@tanstack/react-query';
import type { SyncData } from '@outpost/fixtures/types';
import { api, post } from './client';

export const syncQuery = queryOptions({ queryKey: ['sync'], queryFn: () => api<SyncData>('/sync') });
export const retryLink = () => post<{ ok: boolean; label: string }>('/sync/retry');
export const exportToUsb = () => post<{ ok: boolean; label: string }>('/sync/export-usb');
