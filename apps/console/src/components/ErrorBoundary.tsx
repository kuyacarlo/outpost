import { useState, useEffect } from "react";

export function ErrorBoundary({ children }: { children: React.ReactNode }) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    if (hasError) {
      // Report error to console without leaking stack traces in production
      console.error("An error occurred in the console UI");
    }
  }, [hasError]);

  return (
    <div
      style={{
        ...(hasError && {
          padding: "2rem",
          maxWidth: "46rem",
          margin: "0 auto",
          border: "0.0625rem solid var(--border)",
          borderRadius: "var(--radius-md)",
          background: "var(--surface)",
          color: "var(--text)",
          fontFamily: "var(--font-family-sans)",
        }),
        ...(!hasError && { display: "none" }),
      }}
    >
      {hasError && (
        <div>
          <h2 className="error-title" style={{
            fontFamily: "var(--font-serif)",
            fontWeight: 500,
            margin: "0 0 1rem",
            fontSize: "1.5rem",
            letterSpacing: "-0.015em",
          }}>
            An error occurred
          </h2>
          <p className="error-text" style={{
            margin: 0,
            color: "var(--text-muted)",
            fontSize: "1.0625rem",
            lineHeight: "1.7",
          }}>
            Something went wrong. The issue has been logged for review.
          </p>
          <a
            href="#"
            onClick={() => setHasError(false)}
            style={{
              color: "var(--accent)",
              textDecoration: "underline",
              cursor: "pointer",
            }}
          >
            Try again
          </a>
        </div>
      )}
      {children}
    </div>
  );
}