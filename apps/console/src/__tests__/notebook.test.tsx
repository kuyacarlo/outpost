import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderAt } from "../test/utils";

async function signIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText("Username"), "admin");
  await user.type(screen.getByLabelText("Password"), "pw");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByRole("heading", { name: "Overview" });
}

describe("notebook run", () => {
  it("runs a pipeline cell: count goes [*] then to a number", async () => {
    const user = userEvent.setup();
    renderAt("/login");
    await signIn(user);
    await user.click(screen.getByRole("link", { name: "Pipelines" }));
    const links = await screen.findAllByRole("link", { name: /highland_crop_survey/ });
    await user.click(links[0]);
    await screen.findAllByText(/sql · block/);
    const runButtons = screen.getAllByRole("button", { name: /Run sql · block cell/ });
    await user.click(runButtons[0]);
    await waitFor(() => {
      expect(document.body.textContent).toContain("[*]");
    });
    await waitFor(
      () => {
        expect(document.body.textContent).not.toContain("running…");
      },
      { timeout: 5000 },
    );
  });

  it("run all flips kernel to busy then idle", async () => {
    const user = userEvent.setup();
    renderAt("/login");
    await signIn(user);
    await user.click(screen.getByRole("link", { name: "Notebooks" }));
    const nav = await screen.findByRole("navigation", { name: "Notebooks" });
    const link = await within(nav).findByRole("link", { name: /Yield vs rainfall/ });
    await user.click(link);
    await screen.findByText("Does weekly rainfall explain yield?");
    await user.click(screen.getByRole("button", { name: "Run all" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Running/ })).toBeInTheDocument();
    });
    await waitFor(
      () => {
        expect(screen.getByRole("button", { name: "Run all" })).toBeInTheDocument();
      },
      { timeout: 8000 },
    );
  });
});
