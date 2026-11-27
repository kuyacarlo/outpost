import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  AppIcon,
  Button,
  Cell,
  CellOutput,
  ConfirmButton,
  DataTable,
  DemoPlayer,
  InstallPopover,
  LineageRail,
  Logo,
  MarkdownCell,
  ModuleToggle,
  NotebookHeader,
  Panel,
  RoleSwitcher,
  RunTimeline,
  SyntaxCode,
  Tag,
  TopBar,
} from "../index";

const THEMES = ["dark", "light"] as const;

function renderBoth(ui: (theme: string) => React.ReactElement) {
  for (const theme of THEMES) {
    const { unmount } = render(<div data-theme={theme}>{ui(theme)}</div>);
    unmount();
  }
}

describe("smoke render in both themes", () => {
  it("renders every component without crashing", () => {
    renderBoth(() => (
      <>
        <Logo />
        <AppIcon />
        <Button>Run</Button>
        <Tag tone="success">ok</Tag>
        <Panel title="Panel">body</Panel>
        <Cell kind="sql" label="sql · block x" count={3} output={<CellOutput>✓ done</CellOutput>}>
          select 1
        </Cell>
        <MarkdownCell heading="Heading" content="Body text" />
        <NotebookHeader title="nb" kernel="idle" actions={<Button>Run</Button>} />
        <LineageRail nodes={[{ id: "a", label: "node", status: "done" }]} />
        <RunTimeline runs={[{ id: "r", label: "p", position: 0.5, status: "passed", time: "12:00" }]} />
        <ModuleToggle name="Mod" checked={false} onCheckedChange={() => {}} />
        <RoleSwitcher options={[{ value: "a", label: "A" }]} value="a" onValueChange={() => {}} />
        <DemoPlayer steps={2}>{(s) => <div>step {s}</div>}</DemoPlayer>
        <InstallPopover />
        <ConfirmButton label="Delete" onConfirm={() => {}} />
        <DataTable columns={[{ key: "a", header: "A" }]} rows={[{ a: 1 }]} rowKey={() => "1"} />
        <TopBar tabs={[{ label: "Overview", href: "#" }]} activeTab="Overview" />
        <SyntaxCode code="select 1" lang="sql" />
      </>
    ));
    expect(true).toBe(true);
  });

  it("asserts key roles are present", () => {
    render(
      <>
        <Button>Save</Button>
        <Tag tone="danger">fail</Tag>
        <Panel title="Errors" error="boom" />
        <Cell kind="python" label="python" count="*" state="running" />
        <MarkdownCell heading="Read" content="prose" />
        <NotebookHeader title="nb" kernel="busy" editedNotRun />
        <LineageRail nodes={[{ id: "n", label: "clean", status: "cell 1" }]} />
        <RunTimeline runs={[{ id: "r", label: "pipe", position: 0.4, status: "failed", time: "10:00", href: "#run" }]} />
        <ModuleToggle name="AI" checked onCheckedChange={() => {}} />
        <RoleSwitcher options={[{ value: "analyst", label: "analyst" }]} value="analyst" onValueChange={() => {}} />
        <InstallPopover />
        <ConfirmButton label="Delete" onConfirm={() => {}} />
        <DataTable columns={[{ key: "name", header: "Name" }]} rows={[{ name: "x" }]} rowKey={() => "k"} label="things" />
        <TopBar tabs={[{ label: "Overview", href: "#o" }, { label: "Sync", href: "#s", count: 3 }]} activeTab="Overview" nodeName="field-station-01" />
        <SyntaxCode code="select 1 -- hi" lang="sql" />
      </>,
    );
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(screen.getByText("fail")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("boom");
    expect(screen.getByLabelText(/cell/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Read" })).toBeInTheDocument();
    expect(screen.getByText("edited · not run")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Lineage" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Runs, last 24 hours" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).toBeChecked();
    expect(screen.getByRole("group", { name: "Show Outpost for" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Install Outpost" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "things" })).toBeInTheDocument();
    expect(screen.getAllByRole("banner").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /Overview/ })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("-- hi")).toBeInTheDocument();
  });
});
