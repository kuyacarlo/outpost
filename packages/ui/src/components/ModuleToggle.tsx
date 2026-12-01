import { useId, type InputHTMLAttributes } from "react";
import styles from "./ModuleToggle.module.css";

export interface ModuleToggleProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "checked" | "onChange"> {
  name: string;
  description?: string;
  /** RAM estimate string, e.g. "~300 MB". */
  ram?: string;
  /** Status note instead of a toggle, e.g. "always on", "needs a hub". */
  status?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Word shown next to the checkbox: "on"/"off". */
  stateLabel?: string;
}

/** Settings › Modules row: name, description, RAM estimate, checkbox or status. */
export function ModuleToggle({
  name,
  description,
  ram,
  status,
  checked,
  onCheckedChange,
  stateLabel,
  id,
  disabled,
  ...rest
}: ModuleToggleProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const word = stateLabel ?? (checked ? "on" : "off");

  return (
    <div className={styles.row}>
      <div className={styles.info}>
        <span className={styles.name}>{name}</span>
        {description ? <span className={styles.description}>{description}</span> : null}
      </div>
      {ram ? <span className={styles.ram}>{ram}</span> : null}
      {status ? (
        <span className={styles.status}>{status}</span>
      ) : (
        <label htmlFor={inputId} className={styles.toggle}>
          <input
            id={inputId}
            type="checkbox"
            checked={checked}
            disabled={disabled}
            onChange={(e) => onCheckedChange(e.target.checked)}
            {...rest}
          />
          <span className={styles.word}>{word}</span>
        </label>
      )}
    </div>
  );
}
