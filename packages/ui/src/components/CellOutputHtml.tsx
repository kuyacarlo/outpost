import type { HTMLAttributes, ReactNode } from "react";
import styles from "./CellOutput.module.css";

export interface CellOutputHtmlProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /** Raw HTML/JS output fragment. Never mounted in the console document. */
  html: string;
  /** Accessible name for the output frame. */
  title?: string;
  /** Caption line above the frame, e.g. "soil pH by barangay · widget". */
  caption?: ReactNode;
}

/**
 * HTML/JS cell output in a sandboxed iframe. `allow-scripts` alone keeps an
 * opaque origin: no access to the console origin, cookies or API token.
 * Content goes in through srcDoc so nothing loads from a console-origin URL.
 */
export function CellOutputHtml({
  html,
  title = "Cell output",
  caption,
  className,
  ...rest
}: CellOutputHtmlProps) {
  return (
    <div
      className={[styles.output, styles.html, className].filter(Boolean).join(" ")}
      {...rest}
    >
      {caption ? <div className={styles.caption}>{caption}</div> : null}
      <iframe
        className={styles.htmlFrame}
        title={title}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        srcDoc={html}
      />
    </div>
  );
}
