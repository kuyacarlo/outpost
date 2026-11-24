export interface ModuleToggleProps {
  id: string;
  name: string;
  description: string;
  /** e.g. "~300 MB". */
  ramLabel: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Non-toggleable modules show this instead of a switch ("always on", "needs a hub"). */
  locked?: string | null;
  enabledLabel?: string;
  disabledLabel?: string;
}

// One module row: name, description, RAM estimate, and an enable checkbox with a word for its state.
export function ModuleToggle({ id, name, description, ramLabel, checked, onChange, locked, enabledLabel = 'enabled', disabledLabel = 'disabled' }: ModuleToggleProps) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--space-4)', minBlockSize: 'var(--target)' }}>
      <div style={{ flex: '1 1 16rem' }}>
        <span style={{ display: 'block', fontWeight: 600 }}>{name}</span>
        <span style={{ color: 'var(--text-muted)' }}>{description}</span>
      </div>
      <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-subtle)' }}>{ramLabel}</span>
      {locked ? (
        <span style={{ color: 'var(--text-subtle)' }}>{locked}</span>
      ) : (
        <label htmlFor={`module-${id}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--space-2)', minBlockSize: 'var(--target)' }}>
          <input id={`module-${id}`} type="checkbox" checked={checked} onChange={(e) => onChange(e.currentTarget.checked)} />
          {checked ? enabledLabel : disabledLabel}
          <span style={{ position: 'absolute', inlineSize: '0.0625rem', blockSize: '0.0625rem', overflow: 'hidden', clipPath: 'inset(50%)' }}> {name}</span>
        </label>
      )}
    </div>
  );
}
