import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "./Button";
import styles from "./DemoPlayer.module.css";

export interface DemoPlayerProps {
  /** Timed steps; children is a function receiving the current step index. */
  steps: number;
  /** Milliseconds per step. Default ~1.1s per the design. */
  interval?: number;
  /** Whether playback starts automatically. Default true. */
  autoPlay?: boolean;
  /** Extra class on the wrapper. */
  className?: string;
  /** Render function receiving the current step index. */
  children: (step: number) => ReactNode;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true,
  );
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  return reduced;
}

/**
 * Steps children through timed states for hero/lineage demos.
 * Respects prefers-reduced-motion by jumping to the final state and not animating.
 * Exposes step via the render function; play/pause via a small control row.
 */
export function DemoPlayer({
  steps,
  interval = 1100,
  autoPlay = true,
  className,
  children,
}: DemoPlayerProps) {
  const total = Math.max(1, steps);
  const reducedMotion = usePrefersReducedMotion();
  const [step, setStep] = useState(reducedMotion ? total - 1 : 0);
  const [playing, setPlaying] = useState(autoPlay && !reducedMotion);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (reducedMotion) {
      setStep(total - 1);
      setPlaying(false);
      return;
    }
    if (!playing) return;
    if (step >= total - 1) {
      setPlaying(false);
      return;
    }
    timer.current = setTimeout(() => setStep((s) => Math.min(total - 1, s + 1)), interval);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [playing, step, interval, total, reducedMotion]);

  return (
    <div className={[styles.root, className].filter(Boolean).join(" ")}>
      {!reducedMotion ? (
        <div className={styles.controls}>
          <Button
            variant="ghost"
            onClick={() => {
              if (playing) {
                setPlaying(false);
              } else {
                if (step >= total - 1) setStep(0);
                setPlaying(true);
              }
            }}
            aria-pressed={playing}
          >
            {playing ? "Pause demo" : "Play demo"}
          </Button>
          <div className={styles.progress} aria-hidden="true">
            {Array.from({ length: total }, (_, i) => (
              <span key={i} data-active={i <= step} />
            ))}
          </div>
        </div>
      ) : null}
      <div className={styles.stage}>{children(step)}</div>
    </div>
  );
}
