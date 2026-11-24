import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Panel } from '@outpost/ui';
import { pipelinesQuery } from '../../api/pipelines';
import { panelStatus } from '../../app/panelStatus';

// Stub: list of pipelines linking to each notebook.
export function PipelinesPage() {
  const q = useQuery(pipelinesQuery);
  return (
    <main>
      <h1>Pipelines</h1>
      <Panel title="All pipelines" status={panelStatus(q, (d) => d.length === 0)}>
        <ul>{q.data?.map((p) => <li key={p.id}><Link to="/pipelines/$pipelineId" params={{ pipelineId: p.id }}>{p.name}</Link></li>)}</ul>
      </Panel>
    </main>
  );
}
