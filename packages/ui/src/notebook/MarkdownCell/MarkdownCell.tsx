export interface MarkdownCellProps {
  id?: string;
  /** Markdown source. Rendered: serif heading + muted body. */
  source: string;
  /** Level used for "#"-headings in the source. Default 3 (under the page h1/h2). */
  headingLevel?: 2 | 3;
  selected?: boolean;
  /** Double-click to edit when true. */
  editable?: boolean;
  onSourceChange?: (source: string) => void;
}

// Minimal renderer: "#" lines become headings, other blocks become paragraphs.
export function MarkdownCell({ id, source, headingLevel = 3 }: MarkdownCellProps) {
  const H = `h${headingLevel}` as const;
  const blocks = source.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <div id={id} style={{ display: 'grid', gridTemplateColumns: 'var(--gutter) minmax(0, 1fr)', columnGap: 'var(--space-4)' }}>
      <span aria-hidden="true" />
      <div>
        {blocks.map((b, i) =>
          b.startsWith('#') ? (
            <H key={i} style={{ fontFamily: 'var(--font-serif)', fontWeight: 500, fontSize: 'var(--type-prose-heading-size)', margin: 0 }}>{b.replace(/^#+\s*/, '')}</H>
          ) : (
            <p key={i} style={{ color: 'var(--text-muted)' }}>{b}</p>
          ),
        )}
      </div>
    </div>
  );
}
