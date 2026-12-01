import type { ButtonHTMLAttributes } from "react";
import styles from "./RoleSwitcher.module.css";

export interface RoleOption {
  value: string;
  label: string;
}

export interface RoleSwitcherProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "value" | "onChange"> {
  options: RoleOption[];
  value: string;
  onValueChange: (value: string) => void;
  /** Accessible group label. */
  label?: string;
}

/** Segmented control for the hero demo role switcher (analyst/engineer/scientist). */
export function RoleSwitcher({
  options,
  value,
  onValueChange,
  label = "Show Outpost for",
  className,
  ...rest
}: RoleSwitcherProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className={[styles.group, className].filter(Boolean).join(" ")}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            className={[styles.option, active ? styles.active : ""].filter(Boolean).join(" ")}
            onClick={() => onValueChange(opt.value)}
            {...rest}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
