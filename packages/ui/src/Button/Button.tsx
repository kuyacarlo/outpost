import type { ButtonHTMLAttributes } from 'react';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** Busy state: disables the button and sets aria-busy. Label stays the caller's (e.g. "Running…"). */
  loading?: boolean;
  /** Minimum inline size (rem/ch) so result labels like "Ran · 3 cells passed" never shift layout. */
  minWidth?: string;
}

/** Class names for a link styled as a button (router links, anchors). */
export const buttonClassName = (variant: ButtonVariant = 'secondary') => `${styles.button} ${styles[variant]}`;

export function Button({ variant = 'secondary', loading = false, minWidth, type = 'button', className, style, disabled, children, ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={[buttonClassName(variant), className].filter(Boolean).join(' ')}
      style={minWidth ? { minInlineSize: minWidth, ...style } : style}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {children}
    </button>
  );
}
