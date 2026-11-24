import { useId, useState } from 'react';

export interface InstallPopoverProps {
  triggerLabel: string;
  command: string;
  guideHref: string;
  guideLabel: string;
  copyLabel?: string;
  copiedLabel?: string;
}

// Install command lives here, never under a CTA. Opens on hover, focus or click; Copy copies once.
export function InstallPopover({ triggerLabel, command, guideHref, guideLabel, copyLabel = 'Copy', copiedLabel = 'Copied' }: InstallPopoverProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const close = () => { setOpen(false); setCopied(false); };
  const copy = async () => {
    try { await navigator.clipboard?.writeText(command); } catch { /* clipboard blocked: label still confirms the click */ }
    setCopied(true);
  };
  return (
    <div
      style={{ position: 'relative', display: 'inline-block' }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={close}
      onFocus={() => setOpen(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') close(); }}
    >
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => (open ? close() : setOpen(true))} style={{ minBlockSize: 'var(--target)' }}>
        {triggerLabel}
      </button>
      <div id={id} role="dialog" aria-label="Install command" style={{ display: open ? 'block' : 'none', position: 'absolute', insetInlineStart: 0, maxInlineSize: 'calc(100vw - 2rem)' }}>
        <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'center', fontFamily: 'var(--font-mono)' }}>
          <span aria-hidden="true">$</span>
          <code>{command}</code>
          <button type="button" onClick={copy} style={{ minBlockSize: 'var(--target)' }}>{copied ? copiedLabel : copyLabel}</button>
        </div>
        <a href={guideHref}>{guideLabel}</a>
      </div>
    </div>
  );
}
