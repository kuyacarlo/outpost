import { useEffect, useState, type ReactNode } from 'react';
import { Button, type ButtonVariant } from '../Button/Button';

export interface ConfirmButtonProps {
  /** First press. e.g. "Delete permanently". */
  label: string;
  /** Second press. e.g. "Confirm delete". */
  confirmLabel: string;
  /** After confirming. e.g. "Deleted · purge logged". */
  doneLabel: string;
  /** Shown (role=alert) between the two presses: what will be purged. */
  warning: ReactNode;
  onConfirm: () => void | Promise<void>;
  variant?: ButtonVariant;
  minWidth?: string;
  /** Changing this resets the two-step state (e.g. a new target was picked). */
  resetKey?: string | number;
}

type Step = 'idle' | 'asking' | 'working' | 'done';

// Two-step destructive action: press, read the warning, press again.
export function ConfirmButton({ label, confirmLabel, doneLabel, warning, onConfirm, variant = 'danger', minWidth, resetKey }: ConfirmButtonProps) {
  const [step, setStep] = useState<Step>('idle');
  useEffect(() => setStep('idle'), [resetKey]);
  const press = async () => {
    if (step === 'idle') return setStep('asking');
    if (step !== 'asking') return;
    setStep('working');
    await onConfirm();
    setStep('done');
  };
  return (
    <div>
      {step === 'asking' && <p role="alert">{warning}</p>}
      <Button variant={variant} minWidth={minWidth} loading={step === 'working'} disabled={step === 'done'} onClick={press}>
        {step === 'done' ? doneLabel : step === 'idle' ? label : confirmLabel}
      </Button>
    </div>
  );
}
