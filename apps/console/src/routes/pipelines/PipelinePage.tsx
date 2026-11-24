import { useQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { Panel } from '@outpost/ui';
import { pipelineQuery } from '../../api/pipelines';
import { panelStatus } from '../../app/panelStatus';

const route = getRouteApi('/_app/pipelines/$pipelineId');

// Stub: console-notebooks lane builds the notebook, lineage rail and "Ask about this pipeline".
export function PipelinePage() {
  const { pipelineId } = route.useParams();
  const q = useQuery(pipelineQuery(pipelineId));
  return (
    <main>
      <h1>{q.data?.title ?? pipelineId}</h1>
      <Panel title="Pipeline notebook" status={panelStatus(q, (d) => d.cells.length === 0)}>
        <p>{q.data?.path}</p>
      </Panel>
    </main>
  );
}
