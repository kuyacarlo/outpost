import { useQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { Panel } from '@outpost/ui';
import { tableQuery } from '../../api/tables';
import { panelStatus } from '../../app/panelStatus';

const route = getRouteApi('/_app/tables/$namespace/$table');

// Stub: console-data lane builds Schema / Preview / Snapshots / Lineage in a fixed-height panel.
export function TablePage() {
  const { namespace, table } = route.useParams();
  const q = useQuery(tableQuery(namespace, table));
  return (
    <main>
      <h1>{namespace}.{table}</h1>
      <Panel title="Table detail" status={panelStatus(q)}>
        <p>{q.data?.format}</p>
      </Panel>
    </main>
  );
}
