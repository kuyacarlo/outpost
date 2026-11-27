import { forwardRef } from "react";
import type { ButtonHTMLAttributes, CSSProperties } from "react";
import styles from "./Button.module.css";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** Shows a spinner-ish state and blocks clicks. */
  loading?: boolean;
  /** Fixed min-width so label swaps don't shift layout. Pass a rem string like "12rem". */
  minWidth?: string;
}

/** Console button. Min height 2.75rem; hairline border for secondary/ghost. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", loading = false, minWidth, disabled, children, style, className, ...rest },
  ref,
) {
  const cls = [styles.button, styles[variant], loading ? styles.loading : "", className]
    .filter(Boolean)
    .join(" ");
  const css: CSSProperties = {
    minWidth: minWidth ?? (variant === "primary" ? "7.5rem" : undefined),
    ...style,
  };
  return (
    <button
      ref={ref}
      type="button"
      className={cls}
      style={css}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      <span className={styles.label}>{children}</span>
      {loading ? <span className={styles.spinner} aria-hidden="true" /> : null}
    </button>
  );
});
