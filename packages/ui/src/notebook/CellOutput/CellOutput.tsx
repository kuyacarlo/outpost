import type { CellOutputData } from '@outpost/fixtures/types';

export interface CellOutputProps {
  /** null renders the reserved, empty space (cell not run yet or running). */
  output: CellOutputData | null;
  /** Reserved minimum block size (rem) so running never shifts layout. */
  reserve?: string;
  /** Hidden outputs keep their space (opacity 0) while a demo runs. */
  visible?: boolean;
}

const tone = { success: 'var(--success)', danger: 'var(--danger)', neutral: 'var(--text-muted)' } as const;
const glyph = { success: '✓', danger: '✕', neutral: '○' } as const;

// Output under a cell on the page ground, no box: table, bars, a one-line result, or sandboxed HTML.
export function CellOutput({ output, reserve, visible = true }: CellOutputProps) {
  const style = { minBlockSize: reserve, opacity: visible ? 1 : 0 };
  if (!output) return <div style={style} aria-hidden="true" />;
  switch (output.type) {
    case 'result':
      return (
        <div style={{ ...style, fontFamily: 'var(--font-mono)', color: tone[output.tone] }} aria-live="polite">
          <span aria-hidden="true">{glyph[output.tone]}</span> {output.text}
        </div>
      );
    case 'bars': {
      const max = Math.max(...output.bars.map((b) => b.value), 1);
      return (
        <div style={{ ...style, fontFamily: 'var(--font-mono)' }} aria-live="polite">
          {output.caption && <div style={{ color: 'var(--text-subtle)' }}>{output.caption}</div>}
          {output.bars.map((b) => (
            <div key={b.label} style={{ display: 'grid', gridTemplateColumns: '10ch 1fr 8ch', gap: 'var(--space-2)', alignItems: 'center' }}>
              <span>{b.label}</span>
              <span aria-hidden="true"><span style={{ display: 'block', blockSize: '0.75rem', inlineSize: `${(b.value / max) * 100}%`, background: 'var(--info)' }} /></span>
              <span style={{ textAlign: 'end' }}>{b.value}</span>
            </div>
          ))}
        </div>
      );
    }
    case 'table':
      return (
        <div style={{ ...style, overflowX: 'auto', fontFamily: 'var(--font-mono)' }} aria-live="polite">
          {output.caption && <div style={{ color: 'var(--text-subtle)' }}>{output.caption}</div>}
          <table style={{ borderCollapse: 'collapse' }}>
            <thead><tr>{output.columns.map((c) => <th key={c} scope="col" style={{ textAlign: 'start', paddingInlineEnd: 'var(--space-4)', color: 'var(--text-subtle)', fontWeight: 400 }}>{c}</th>)}</tr></thead>
            <tbody>
              {output.rows.map((r, i) => (
                <tr key={i}>{r.map((v, j) => <td key={j} style={{ paddingInlineEnd: 'var(--space-4)', borderBlockStart: 'var(--hairline) solid var(--border)' }}>{v ?? ''}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'html':
      // Rich outputs never run with the console's origin.
      return <iframe title={output.title} sandbox="allow-scripts" srcDoc={output.html} style={{ ...style, inlineSize: '100%', border: 0 }} />;
  }
}
