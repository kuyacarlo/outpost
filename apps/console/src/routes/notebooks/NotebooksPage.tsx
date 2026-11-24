import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Panel } from '@outpost/ui';
import { notebooksQuery } from '../../api/notebooks';
import { panelStatus } from '../../app/panelStatus';

// Stub: list of notebooks.
export function NotebooksPage() {
  const q = useQuery(notebooksQuery);
  return (
    <main>
      <h1>Notebooks</h1>
      <Panel title="All notebooks" status={panelStatus(q, (d) => d.length === 0)}>
        <ul>{q.data?.map((n) => <li key={n.id}><Link to="/notebooks/$notebookId" params={{ notebookId: n.id }}>{n.title}</Link></li>)}</ul>
      </Panel>
    </main>
  );
}
