import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Panel } from '@outpost/ui';
import { namespacesQuery } from '../../api/tables';
import { panelStatus } from '../../app/panelStatus';

// Stub: catalog tree.
export function TablesPage() {
  const q = useQuery(namespacesQuery);
  return (
    <main>
      <h1>Tables</h1>
      <Panel title="Catalog" status={panelStatus(q, (d) => d.length === 0)}>
        <ul>
          {q.data?.flatMap((ns) => ns.tables.map((t) => (
            <li key={`${ns.name}.${t}`}><Link to="/tables/$namespace/$table" params={{ namespace: ns.name, table: t }}>{ns.name}.{t}</Link></li>
          )))}
        </ul>
      </Panel>
    </main>
  );
}
