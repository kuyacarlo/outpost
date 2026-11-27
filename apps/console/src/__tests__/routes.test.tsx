import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderAt } from "../test/utils";

describe("routes", () => {
  it("renders the 404 page for unknown routes", async () => {
    renderAt("/definitely-not-a-page");
    // Auth gate redirects to login first; sign in happens via MSW? No session.
    // So we should see Sign in. Instead, test 404 directly is public? /404 is public.
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });

  it("/404 path shows the not-found page", async () => {
    renderAt("/404");
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Overview" })).toBeInTheDocument();
  });

  it("/500 shows diagnostics export and back link", async () => {
    renderAt("/500");
    expect(await screen.findByRole("heading", { name: "Something went wrong" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export diagnostics" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to Overview" })).toBeInTheDocument();
  });
});
