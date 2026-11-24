import { useQuery } from '@tanstack/react-query';
import { Panel } from '@outpost/ui';
import { syncQuery } from '../../api/sync';
import { panelStatus } from '../../app/panelStatus';

// Stub: console-data lane builds the target cards, queue, history and never-synced list.
export function SyncPage() {
  const q = useQuery(syncQuery);
  return (
    <main>
      <h1>Sync</h1>
      <Panel title="Queue" status={panelStatus(q, (d) => d.queue.length === 0)}>
        <ul>{q.data?.queue.map((b) => <li key={b.id}>{b.id}</li>)}</ul>
      </Panel>
    </main>
  );
}
