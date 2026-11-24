import type { UseQueryResult } from '@tanstack/react-query';
import type { PanelStatus } from '@outpost/ui';

/** Map a query to a Panel status. `isEmpty` decides when loaded data counts as empty. */
export function panelStatus<T>(q: Pick<UseQueryResult<T>, 'isPending' | 'isError' | 'data'>, isEmpty: (d: T) => boolean = () => false): PanelStatus {
  if (q.isPending) return 'loading';
  if (q.isError || q.data === undefined) return 'error';
  return isEmpty(q.data) ? 'empty' : 'ready';
}
