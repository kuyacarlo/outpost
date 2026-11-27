import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Button } from "./Button";
import styles from "./InstallPopover.module.css";

export interface InstallPopoverProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Command shown in the popover, e.g. "./outpost install". */
  command?: string;
  /** Trigger label. Default "Install Outpost". */
  label?: ReactNode;
}

/** "Install" button that opens a popover with the command + Copy. Closes on Esc/outside click. */
export function InstallPopover({
  command = "./outpost install",
  label = "Install Outpost",
  className,
  ...rest
}: InstallPopoverProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const copy = async () => {
    try {
      await navigator.clipboard?.writeText(command);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div ref={rootRef} className={[styles.root, className].filter(Boolean).join(" ")}>
      <Button
        variant="secondary"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        {...rest}
      >
        {label}
      </Button>
      {open ? (
        <div className={styles.pop} role="dialog" aria-label="Install command">
          <div className={styles.commandRow}>
            <span className={styles.prompt} aria-hidden="true">$</span>
            <code className={styles.command}>{command}</code>
            <Button variant="secondary" onClick={copy} className={styles.copy}>
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
