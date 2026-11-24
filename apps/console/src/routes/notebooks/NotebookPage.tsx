import { useQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { Panel } from '@outpost/ui';
import { notebookQuery } from '../../api/notebooks';
import { panelStatus } from '../../app/panelStatus';

const route = getRouteApi('/_app/notebooks/$notebookId');

// Stub: console-notebooks lane builds the list + notebook pattern with Run all.
export function NotebookPage() {
  const { notebookId } = route.useParams();
  const q = useQuery(notebookQuery(notebookId));
  return (
    <main>
      <h1>{q.data?.title ?? notebookId}</h1>
      <Panel title="Notebook" status={panelStatus(q, (d) => d.cells.length === 0)}>
        <p>{q.data?.path}</p>
      </Panel>
    </main>
  );
}
