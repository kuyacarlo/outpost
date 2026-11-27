import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderAt } from "../test/utils";

async function signIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText("Username"), "admin");
  await user.type(screen.getByLabelText("Password"), "pw");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByRole("heading", { name: "Overview" });
}

describe("settings modules", () => {
  it("module toggle updates the RAM estimate live", async () => {
    const user = userEvent.setup();
    renderAt("/login");
    await signIn(user);
    await user.click(screen.getByRole("link", { name: "Settings" }));
    await user.click(await screen.findByRole("link", { name: "Modules" }));
    const ramLine = await screen.findByText(/estimated RAM with this selection/);
    const before = ramLine.textContent;
    // Toggle "Dashboards" on (it starts disabled in fixtures).
    const toggle = screen.getByRole("checkbox", { name: "Dashboards module" });
    await user.click(toggle);
    await waitFor(async () => {
      const after = (await screen.findByText(/estimated RAM with this selection/)).textContent;
      expect(after).not.toBe(before);
    });
  });
});

describe("delete data", () => {
  it("requires a two-step confirm", async () => {
    const user = userEvent.setup();
    renderAt("/login");
    await signIn(user);
    await user.click(screen.getByRole("link", { name: "Settings" }));
    await user.click(await screen.findByRole("link", { name: "Delete data" }));
    const btn = await screen.findByRole("button", { name: "Delete permanently" });
    await user.click(btn);
    // Now armed — label flips to confirm, warning appears.
    expect(await screen.findByRole("button", { name: "Confirm delete" })).toBeInTheDocument();
    expect(screen.getByText(/Press again to confirm/)).toBeInTheDocument();
  });
});
