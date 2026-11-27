import { forwardRef } from "react";
import type { HTMLAttributes, SVGProps } from "react";

export interface LogoProps extends HTMLAttributes<HTMLSpanElement> {
  /** Pixel size of the square mark. The wordmark scales with `em`. */
  size?: number;
  /** Show the "Outpost" wordmark next to the mark. */
  wordmark?: boolean;
}

const LOGO_NAME = "Outpost";

function SignalMark({ ink }: { ink: string }) {
  return (
    <g>
      <circle cx="8" cy="24" r="3.4" fill="var(--accent)" />
      <path
        d="M8 15a9 9 0 0 1 9 9"
        stroke={ink}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M8 6a18 18 0 0 1 18 18"
        stroke={ink}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeDasharray="3.2 4.2"
      />
    </g>
  );
}

/** Product logo: mark + wordmark. Arcs always render in `text`. */
export const Logo = forwardRef<HTMLSpanElement, LogoProps>(function Logo(
  { size = 22, wordmark = true, style, ...rest },
  ref,
) {
  return (
    <span
      ref={ref}
      role="img"
      aria-label={LOGO_NAME}
      style={{ display: "inline-flex", alignItems: "center", gap: "0.625rem", ...style }}
      {...rest}
    >
      <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <SignalMark ink="var(--text)" />
      </svg>
      {wordmark ? (
        <span style={{ fontWeight: 600, fontSize: "1.0625rem", letterSpacing: "-0.03em", color: "var(--text)" }}>
          {LOGO_NAME}
        </span>
      ) : null}
    </span>
  );
});

export interface AppIconProps extends Omit<SVGProps<SVGSVGElement>, "width" | "height"> {
  size?: number;
}

/** App icon: mark in `bg` on an `accent` rounded square (radius-md). */
export const AppIcon = forwardRef<SVGSVGElement, AppIconProps>(function AppIcon(
  { size = 32, ...rest },
  ref,
) {
  return (
    <svg
      ref={ref}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      role="img"
      aria-label={LOGO_NAME}
      {...rest}
    >
      <rect width="32" height="32" rx="5" fill="var(--accent)" />
      <g transform="translate(5.4 2.4) scale(0.675)">
        <SignalMark ink="var(--bg)" />
      </g>
    </svg>
  );
});

export { LOGO_NAME };
