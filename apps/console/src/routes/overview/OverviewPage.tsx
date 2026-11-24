import { useQuery } from '@tanstack/react-query';
import { Panel } from '@outpost/ui';
import { overviewQuery } from '../../api/runs';
import { panelStatus } from '../../app/panelStatus';

// Stub: console-data lane builds the run timeline and the three panels.
export function OverviewPage() {
  const q = useQuery(overviewQuery);
  return (
    <main>
      <h1>Overview</h1>
      <Panel title="Needs attention" status={panelStatus(q, (d) => d.attention.length === 0)}>
        <ul>{q.data?.attention.map((a) => <li key={a.id}>{a.title}</li>)}</ul>
      </Panel>
    </main>
  );
}
