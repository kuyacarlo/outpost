import { queryOptions } from '@tanstack/react-query';
import type { CreatedToken, SettingsData, SettingsSection, User } from '@outpost/fixtures/types';
import { api, post } from './client';

export const settingsQuery = queryOptions({ queryKey: ['settings'], queryFn: () => api<SettingsData>('/settings') });
export const settingsSectionQuery = <S extends SettingsSection>(section: S) =>
  queryOptions({ queryKey: ['settings', section], queryFn: () => api<SettingsData[S]>(`/settings/${section}`) });
export const usersQuery = queryOptions({ queryKey: ['users'], queryFn: () => api<User[]>('/users') });
export const createToken = (name: string, scope: string) => post<CreatedToken>('/settings/tokens', { name, scope });
export const revokeToken = (id: string) => api<null>(`/settings/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const issueResetCode = (userId: string) => post<{ code: string; valid_hours: number }>(`/users/${encodeURIComponent(userId)}/reset-code`);
export const deleteData = (targetId: string) => post<{ ok: boolean; label: string }>(`/settings/deletion/${encodeURIComponent(targetId)}`);
