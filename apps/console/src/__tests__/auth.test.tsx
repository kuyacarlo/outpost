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

describe("auth", () => {
  it("redirects unauthenticated users to /login", async () => {
    renderAt("/overview");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });

  it("signs in with any credentials and lands on /overview", async () => {
    const user = userEvent.setup();
    renderAt("/login");
    await screen.findByRole("heading", { name: "Sign in" });
    await signIn(user);
    expect(await screen.findByRole("heading", { name: "Overview" })).toBeInTheDocument();
  });

  it("shows the locked-out state via preview", async () => {
    const user = userEvent.setup();
    renderAt("/login");
    await screen.findByRole("heading", { name: "Sign in" });
    await user.click(screen.getByRole("button", { name: "locked out" }));
    expect(
      await screen.findByText(/Too many attempts for this account/),
    ).toBeInTheDocument();
  });

  it("locks out after 5 failed sign-ins for an unknown user", async () => {
    const user = userEvent.setup();
    renderAt("/login");
    await screen.findByRole("heading", { name: "Sign in" });
    for (let i = 0; i < 5; i++) {
      const u = screen.getByLabelText("Username");
      const p = screen.getByLabelText("Password");
      await user.clear(u);
      await user.clear(p);
      await user.type(u, "nobody");
      await user.type(p, "bad");
      await user.click(screen.getByRole("button", { name: "Sign in" }));
      // Wait for the attempt to settle (error or lockout message).
      await waitFor(() => {
        const body = document.body.textContent ?? "";
        expect(
          body.includes("Wrong username or password") ||
            body.includes("Too many attempts"),
        ).toBe(true);
      });
    }
    expect(
      await screen.findByText(/Too many attempts for this account/),
    ).toBeInTheDocument();
  });
});
