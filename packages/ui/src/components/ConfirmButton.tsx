import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Button } from "./Button";
import type { ButtonVariant } from "./Button";
import styles from "./ConfirmButton.module.css";

export interface ConfirmButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> {
  /** First-step label, e.g. "Delete permanently". */
  label: ReactNode;
  /** Second-step label, e.g. "Confirm delete". */
  confirmLabel?: ReactNode;
  /** Called after the confirm step. */
  onConfirm: () => void;
  /** Auto-reset delay in ms. Default 4000. */
  resetAfter?: number;
  variant?: ButtonVariant;
}

/** Two-step destructive button: first click arms, second confirms, auto-resets. */
export function ConfirmButton({
  label,
  confirmLabel = "Confirm",
  onConfirm,
  resetAfter = 4000,
  variant = "danger",
  disabled,
  className,
  ...rest
}: ConfirmButtonProps) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const arm = () => {
    setArmed(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setArmed(false), resetAfter);
  };

  const confirm = () => {
    if (timer.current) clearTimeout(timer.current);
    setArmed(false);
    onConfirm();
  };

  return (
    <Button
      variant={variant}
      disabled={disabled}
      className={[styles.button, className].filter(Boolean).join(" ")}
      onClick={armed ? confirm : arm}
      aria-live="polite"
      {...rest}
    >
      {armed ? confirmLabel : label}
    </Button>
  );
}
