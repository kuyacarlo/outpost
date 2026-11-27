// /500 — standalone error page: no stack trace, export diagnostics, back.

import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Logo } from "@outpost/ui";
import { common } from "@outpost/fixtures";

export function Error500Page() {
  const [exported, setExported] = useState(false);

  const exportDiagnostics = async () => {
    const res = await fetch("/api/diagnostics");
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `outpost-diagnostics-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExported(true);
  };

  return (
    <div className="centerPage">
      <div style={{ width: "100%", maxWidth: "40rem", display: "flex", flexDirection: "column", gap: "1.5rem" }}>
        <div className="centerBrand">
          <Logo size={28} wordmark={false} />
          <span style={{ fontWeight: 600, fontSize: "1.25rem", letterSpacing: "-0.03em" }}>
            Outpost
          </span>
          <span className="centerNode">{common.common.nodeName}</span>
        </div>
        <h1 className="centerTitle">Something went wrong</h1>
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <p className="centerCopy">
            The node couldn’t finish this request. No data was changed. Try again, or export diagnostics and send them to support.
          </p>
          <p className="meta">error id e-7f3a · 18:04</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.625rem" }}>
            <button type="button" className="smallButton" onClick={exportDiagnostics}>
              {exported ? "Written to field-ssd" : "Export diagnostics"}
            </button>
            <Link to="/overview" className="smallButton" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
              Back to Overview
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
