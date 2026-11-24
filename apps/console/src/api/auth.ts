import { queryOptions } from '@tanstack/react-query';
import type { LoginRequest, LoginResult, ResetRequest, Session, SetupRequest } from '@outpost/fixtures/types';
import { api, post } from './client';

export const sessionQuery = queryOptions({ queryKey: ['session'], queryFn: () => api<Session>('/session') });
export const login = (body: LoginRequest) => post<LoginResult>('/auth/login', body);
export const logout = () => post<null>('/auth/logout');
export const resetPassword = (body: ResetRequest) => post<LoginResult>('/auth/reset', body);
export const setupAdmin = (body: SetupRequest) => post<LoginResult>('/auth/setup', body);
export const exportDiagnostics = () => post<{ written_to: string }>('/diagnostics');
