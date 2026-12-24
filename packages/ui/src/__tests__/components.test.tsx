import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "../components/Button";
import { Cell } from "../components/Cell";
import { CellOutputHtml } from "../components/CellOutputHtml";
import { ConfirmButton } from "../components/ConfirmButton";
import { InstallPopover } from "../components/InstallPopover";
import { Tag } from "../components/Tag";
import { SyntaxCode } from "../components/SyntaxCode";

describe("Cell", () => {
  it("renders count, label, kind and output", () => {
    render(
      <Cell kind="sql" label="sql · block clean" count={3} state="done" output={<div>rows</div>}>
        select 1
      </Cell>,
    );
    expect(screen.getByText("[3]")).toBeInTheDocument();
    expect(screen.getByText("sql · block clean")).toBeInTheDocument();
    expect(screen.getByText("select 1")).toBeInTheDocument();
    expect(screen.getByText("rows")).toBeInTheDocument();
  });

  it("shows running state with accent bar class and [*] count", () => {
    const { container } = render(
      <Cell kind="python" count="*" state="running" label="python" />,
    );
    expect(screen.getByText("[*]")).toBeInTheDocument();
    expect(container.querySelector("[data-cell-state='running']")).toBeTruthy();
  });

  it("formats never-run count as [ ]", () => {
    render(<Cell kind="r" count=" " label="r" />);
    expect(screen.getByText("[ ]")).toBeInTheDocument();
  });
});

describe("CellOutputHtml", () => {
  it("mounts HTML output in a sandboxed srcDoc iframe without same-origin access", () => {
    render(<CellOutputHtml html="<p>widget</p>" title="barangay widget" caption="sample data" />);
    const frame = screen.getByTitle("barangay widget");
    expect(frame.tagName).toBe("IFRAME");
    expect(frame).toHaveAttribute("sandbox", "allow-scripts");
    expect(frame).not.toHaveAttribute("src");
    expect(frame.getAttribute("srcdoc")).toBe("<p>widget</p>");
    expect(screen.getByText("sample data")).toBeInTheDocument();
  });
});

describe("Button", () => {
  it("loading disables and shows busy", () => {
    render(<Button loading>Run</Button>);
    const btn = screen.getByRole("button", { name: "Run" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
  });

  it("calls onClick for enabled", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Go</Button>);
    await userEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe("Tag", () => {
  it.each([
    ["success", "✓"],
    ["info", "i"],
    ["danger", "✕"],
    ["muted", "·"],
  ] as const)("tone %s shows glyph %s", (tone, glyph) => {
    render(<Tag tone={tone}>status</Tag>);
    expect(screen.getByText(glyph)).toBeInTheDocument();
    expect(screen.getByText("status")).toBeInTheDocument();
  });
});

describe("ConfirmButton", () => {
  it("requires two clicks", async () => {
    const onConfirm = vi.fn();
    render(<ConfirmButton label="Delete" confirmLabel="Confirm delete" onConfirm={onConfirm} />);
    const btn = screen.getByRole("button", { name: "Delete" });
    await userEvent.click(btn);
    expect(screen.getByRole("button", { name: "Confirm delete" })).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});

describe("InstallPopover", () => {
  it("opens on click and closes on Escape", async () => {
    render(<InstallPopover command="./outpost install" />);
    const trigger = screen.getByRole("button", { name: "Install Outpost" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "Install command" })).toBeInTheDocument();
    expect(screen.getByText("./outpost install")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("SyntaxCode", () => {
  it("highlights sql keywords and comments", () => {
    render(<SyntaxCode code={"select 1 -- hi"} lang="sql" />);
    const code = document.querySelector("code");
    expect(code?.querySelector("[class*='keyword']")).toHaveTextContent("select");
    expect(code?.querySelector("[class*='comment']")).toHaveTextContent("-- hi");
  });
});
