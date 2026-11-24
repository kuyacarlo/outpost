import { queryOptions } from '@tanstack/react-query';
import type { NodeInfo } from '@outpost/fixtures/types';
import { api } from './client';

export const nodeQuery = queryOptions({ queryKey: ['node'], queryFn: () => api<NodeInfo>('/node'), staleTime: Infinity });
