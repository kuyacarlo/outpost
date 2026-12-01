// /404 — catch-all: links back into the console.

import { Link } from "@tanstack/react-router";
import { Logo } from "@outpost/ui";
import { common } from "@outpost/fixtures";

export function NotFoundPage() {
  return (
    <div className="centerPage">
      <div style={{ width: "100%", maxWidth: "40rem", display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        <div className="centerBrand">
          <Logo size={28} wordmark={false} />
          <span style={{ fontWeight: 600, fontSize: "1.25rem", letterSpacing: "-0.03em" }}>
            Outpost
          </span>
          <span className="centerNode">{common.common.nodeName}</span>
        </div>
        <h1 className="centerTitle">Page not found</h1>
        <p className="centerCopy">
          The page you asked for doesn’t exist or has moved.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "1.25rem", fontSize: "1.0625rem" }}>
          <Link to="/overview">Overview</Link>
          <Link to="/pipelines">Pipelines</Link>
          <Link to="/tables">Tables</Link>
          <Link to="/notebooks">Notebooks</Link>
          <Link to="/sync">Sync</Link>
          <Link to="/settings/$section" params={{ section: "account" }}>Settings</Link>
        </div>
      </div>
    </div>
  );
}
