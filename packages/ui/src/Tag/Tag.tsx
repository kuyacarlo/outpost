import type { ReactNode } from 'react';

export type TagTone = 'success' | 'danger' | 'info' | 'neutral';

export interface TagProps {
  tone: TagTone;
  /** States never rely on color alone. Defaults: success ✓, danger ✕, info ⇅, neutral ○. */
  glyph?: string;
  children: ReactNode;
}

const GLYPH: Record<TagTone, string> = { success: '✓', danger: '✕', info: '⇅', neutral: '○' };
const COLOR: Record<TagTone, string> = { success: 'var(--success)', danger: 'var(--danger)', info: 'var(--info)', neutral: 'var(--text-muted)' };

// Status text with a glyph in the tone color.
export function Tag({ tone, glyph = GLYPH[tone], children }: TagProps) {
  return (
    <span style={{ color: COLOR[tone], fontFamily: 'var(--font-mono)' }}>
      <span aria-hidden="true">{glyph}</span> {children}
    </span>
  );
}
