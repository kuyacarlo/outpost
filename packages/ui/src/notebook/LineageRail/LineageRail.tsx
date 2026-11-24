import type { LineageNode, LineageStatus } from '@outpost/fixtures/types';

export interface LineageRailProps {
  nodes: LineageNode[];
  title?: string;
  headingLevel?: 2 | 3 | 4;
}

const GLYPH: Record<LineageStatus, string> = { pending: '○', running: '*', done: '✓', stale: '○', failed: '✕', editing: '✎' };

// Vertical rail: a dot per node on a hairline, name, and a mono status line. Status always has words.
export function LineageRail({ nodes, title = 'Lineage', headingLevel = 2 }: LineageRailProps) {
  const H = `h${headingLevel}` as const;
  return (
    <section aria-label={title}>
      <H style={{ margin: 0, fontSize: 'var(--type-ui-size)' }}>{title}</H>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {nodes.map((n) => (
          <li key={n.id} data-status={n.status} style={{ display: 'flex', gap: 'var(--space-2)', minBlockSize: 'var(--target)' }}>
            <span aria-hidden="true" style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-subtle)' }}>{GLYPH[n.status]}</span>
            <span>
              <span style={{ display: 'block', fontFamily: 'var(--font-mono)' }}>{n.name}</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-subtle)' }}>{n.detail}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
