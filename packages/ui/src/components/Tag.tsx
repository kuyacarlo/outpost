import type { HTMLAttributes } from "react";
import styles from "./Tag.module.css";

export type TagTone = "success" | "info" | "danger" | "muted";

export interface TagProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: TagTone;
  /** Short status text; the glyph is chosen automatically per tone. */
  children: React.ReactNode;
}

const GLYPHS: Record<TagTone, string> = {
  success: "✓",
  info: "i",
  danger: "✕",
  muted: "·",
};

/** Status tag: tone sets color, glyph keeps state readable without color. */
export function Tag({ tone = "muted", children, className, ...rest }: TagProps) {
  return (
    <span
      className={[styles.tag, styles[tone], className].filter(Boolean).join(" ")}
      {...rest}
    >
      <span aria-hidden="true" className={styles.glyph}>
        {GLYPHS[tone]}
      </span>
      <span>{children}</span>
    </span>
  );
}
