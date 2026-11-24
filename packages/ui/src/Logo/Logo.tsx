import { tokens } from '@outpost/tokens';
import { PRODUCT_NAME } from '../brand';

export interface LogoProps {
  /** Mark size as a CSS length in rem/em (never px). Default 1.375rem. */
  size?: string;
  /** "auto" follows the page theme via CSS variables; "dark"/"light" pin the token values. */
  theme?: 'auto' | 'dark' | 'light';
  /** Show the wordmark next to the mark. */
  wordmark?: boolean;
  /** Accessible name. Without it the logo is decorative (aria-hidden). */
  title?: string;
  className?: string;
}

// The Signal mark: accent dot (the node), solid arc (local work), dashed arc (the link not there yet).
export function Logo({ size = '1.375rem', theme = 'auto', wordmark = false, title, className }: LogoProps) {
  const ink = theme === 'auto' ? 'var(--text)' : tokens.color[theme].text;
  const dot = theme === 'auto' ? 'var(--accent)' : tokens.color[theme].accent;
  const mark = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      role={title && !wordmark ? 'img' : undefined}
      aria-label={title && !wordmark ? title : undefined}
      aria-hidden={title && !wordmark ? undefined : true}
      focusable="false"
    >
      <circle cx="8" cy="24" r="3.4" fill={dot} />
      <path d="M8 15a9 9 0 0 1 9 9" stroke={ink} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M8 6a18 18 0 0 1 18 18" stroke={ink} strokeWidth="2.6" strokeLinecap="round" strokeDasharray="3.2 4.2" />
    </svg>
  );
  if (!wordmark) return <span className={className} style={{ display: 'inline-flex', lineHeight: 0 }}>{mark}</span>;
  return (
    <span className={className} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.625rem', color: ink }}>
      {mark}
      <span style={{ fontWeight: 600, letterSpacing: '-0.03em' }}>{PRODUCT_NAME}</span>
    </span>
  );
}
