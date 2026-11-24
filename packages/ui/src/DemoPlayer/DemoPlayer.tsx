import { useCallback, useEffect, useState, type ReactNode } from 'react';

/** True when the user asked for reduced motion. */
export function usePrefersReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduce, setReduce] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setReduce(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduce;
}

export interface DemoPlayerOptions {
  /** Number of steps in one pass (e.g. 3 cells -> steps 0..3, 3 = finished). */
  steps: number;
  /** Time per step. Default 1100 ms. */
  stepMs?: number;
  /** Extra steps to hold the finished state before the pass ends. */
  holdSteps?: number;
  autoPlay?: boolean;
  /** Restart after each pass; false stops on the finished state. */
  loop?: boolean;
  /** Called when a pass ends (e.g. move to the next role). */
  onPassEnd?: () => void;
}

export interface DemoPlayerState {
  /** 0..steps; `steps` means every step has finished. */
  step: number;
  playing: boolean;
  reducedMotion: boolean;
}

export interface DemoPlayerControls {
  play: () => void;
  pause: () => void;
  toggle: () => void;
  /** Start the pass over from step 0 and play. */
  restart: () => void;
}

// Step timer for live demos. Reduced motion jumps to the finished state and never animates.
export function useDemoPlayer({ steps, stepMs = 1100, holdSteps = 4, autoPlay = true, loop = true, onPassEnd }: DemoPlayerOptions): DemoPlayerState & DemoPlayerControls {
  const reducedMotion = usePrefersReducedMotion();
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(autoPlay);
  useEffect(() => {
    if (!playing || reducedMotion) return;
    const t = setTimeout(() => {
      if (step < steps + holdSteps) return setStep(step + 1);
      onPassEnd?.();
      if (loop) setStep(0); else setPlaying(false);
    }, stepMs);
    return () => clearTimeout(t);
  }, [playing, reducedMotion, step, steps, holdSteps, stepMs, loop, onPassEnd]);
  const play = useCallback(() => setPlaying(true), []);
  const pause = useCallback(() => setPlaying(false), []);
  const toggle = useCallback(() => setPlaying((p) => !p), []);
  const restart = useCallback(() => { setStep(0); setPlaying(true); }, []);
  return {
    step: reducedMotion ? steps : Math.min(step, steps),
    playing: playing && !reducedMotion,
    reducedMotion,
    play, pause, toggle, restart,
  };
}

export interface DemoPlayerProps extends DemoPlayerOptions {
  pauseLabel?: string;
  playLabel?: string;
  /** Renders the demo for the current step. */
  children: (state: DemoPlayerState, controls: DemoPlayerControls) => ReactNode;
}

// Render-prop wrapper around useDemoPlayer with a visible Pause / Play control.
export function DemoPlayer({ children, pauseLabel = 'Pause demo', playLabel = 'Play demo', ...options }: DemoPlayerProps) {
  const p = useDemoPlayer(options);
  return (
    <div>
      <button type="button" aria-pressed={!p.playing} onClick={p.toggle} disabled={p.reducedMotion} style={{ minBlockSize: 'var(--target)' }}>
        {p.playing ? pauseLabel : playLabel}
      </button>
      {children(p, p)}
    </div>
  );
}
