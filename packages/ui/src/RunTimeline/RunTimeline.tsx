import type { CSSProperties, ReactNode } from 'react';
import type { RunStatus } from '@outpost/fixtures/types';

export interface RunTimelineMark {
  id: string;
  /** ISO start time; placed proportionally inside the window. */
  at: string;
  status: RunStatus;
  /** Accessible name and tooltip, e.g. "weather_ingest 17:42 · passed · 0.6s". */
  label: string;
  href: string;
}

export interface RunTimelineRow {
  id: string;
  label: string;
  href: string;
  marks: RunTimelineMark[];
}

export interface RunTimelineProps {
  windowStart: string;
  windowEnd: string;
  /** Axis labels left to right, e.g. ["19:00", "01:00", "07:00", "13:00", "now"]. */
  ticks: string[];
  rows: RunTimelineRow[];
  renderLink?: (props: { href: string; children: ReactNode; 'aria-label'?: string; title?: string; style?: CSSProperties }) => ReactNode;
}

const defaultLink: NonNullable<RunTimelineProps['renderLink']> = ({ href, children, ...rest }) => <a href={href} {...rest}>{children}</a>;
const GLYPH: Record<RunStatus, string> = { passed: '✓', failed: '✕', running: '*', queued: '○' };

// 24h run timeline: one row per pipeline, one linked mark per run.
export function RunTimeline({ windowStart, windowEnd, ticks, rows, renderLink = defaultLink }: RunTimelineProps) {
  const t0 = Date.parse(windowStart);
  const span = Date.parse(windowEnd) - t0;
  const pos = (at: string) => `${Math.min(100, Math.max(0, ((Date.parse(at) - t0) / span) * 100)).toFixed(2)}%`;
  return (
    <div>
      {rows.map((r) => (
        <div key={r.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(8rem, 14rem) 1fr', gap: 'var(--space-4)', alignItems: 'center', minBlockSize: 'var(--target)' }}>
          {renderLink({ href: r.href, children: r.label })}
          <div style={{ position: 'relative', blockSize: 'var(--target)', borderBlockEnd: 'var(--hairline) solid var(--border)' }}>
            {r.marks.map((m) => (
              <span key={m.id} style={{ position: 'absolute', insetInlineStart: pos(m.at), insetBlockStart: 0 }}>
                {renderLink({ href: m.href, 'aria-label': m.label, title: m.label, children: <span aria-hidden="true">{GLYPH[m.status]}</span> })}
              </span>
            ))}
          </div>
        </div>
      ))}
      <div aria-hidden="true" style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-subtle)', fontFamily: 'var(--font-mono)' }}>
        {ticks.map((t) => <span key={t}>{t}</span>)}
      </div>
    </div>
  );
}
