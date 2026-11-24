export interface RoleOption<Id extends string = string> {
  id: Id;
  label: string;
}

export interface RoleSwitcherProps<Id extends string = string> {
  /** Group label, e.g. "Show the workspace for". */
  label: string;
  roles: RoleOption<Id>[];
  value: Id;
  onChange: (id: Id) => void;
}

// Pressed-button group; each role swaps the whole workspace, not just a caption.
export function RoleSwitcher<Id extends string>({ label, roles, value, onChange }: RoleSwitcherProps<Id>) {
  return (
    <div role="group" aria-label={label} style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-1)' }}>
      {roles.map((r) => (
        <button key={r.id} type="button" aria-pressed={r.id === value} onClick={() => onChange(r.id)} style={{ minBlockSize: 'var(--target)' }}>
          {r.label}
        </button>
      ))}
    </div>
  );
}
