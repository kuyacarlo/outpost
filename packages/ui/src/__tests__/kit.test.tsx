import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { node, overview, runs, settings } from '@outpost/fixtures';
import {
  Button, ConfirmButton, DataTable, InstallPopover, Logo, ModuleToggle, PRODUCT_NAME, Panel,
  RoleSwitcher, RunTimeline, Tag, TopBar, useDemoPlayer,
} from '../index';
import { renderHook } from '@testing-library/react';

describe('kit components render with their typed props', () => {
  it('Logo draws the Signal mark from tokens, never hex in source', () => {
    const { container } = render(<Logo wordmark theme="dark" size="2rem" />);
    expect(container.querySelector('svg')).toHaveAttribute('width', '2rem');
    expect(container.querySelector('circle')?.getAttribute('fill')).toMatch(/^#/); // resolved from tokens.ts
    expect(screen.getByText(PRODUCT_NAME)).toBeInTheDocument();
    const auto = render(<Logo title="Home" />);
    expect(auto.getByRole('img', { name: 'Home' }).querySelector('circle')).toHaveAttribute('fill', 'var(--accent)');
  });

  it('Button reports busy and keeps its min width', () => {
    render(<Button variant="primary" loading minWidth="14rem">Running…</Button>);
    const b = screen.getByRole('button', { name: 'Running…' });
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute('aria-busy', 'true');
    expect(b.style.minInlineSize).toBe('14rem');
  });

  it('TopBar marks the active tab and signs out', async () => {
    const onSignOut = vi.fn();
    render(
      <TopBar nodeName={node.name} homeHref="/overview" activeTab="sync" helpHref="/settings/support" onSignOut={onSignOut}
        user={{ name: '[USER NAME]', href: '/settings/account' }}
        tabs={[{ id: 'overview', label: 'Overview', href: '/overview' }, { id: 'sync', label: 'Sync', href: '/sync', badge: 3 }]} />,
    );
    expect(screen.getByRole('link', { name: /Sync/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText(`/ ${node.name}`)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it('Panel shows the loading, empty and error slots', () => {
    const { rerender } = render(<Panel title="Queue" status="loading">rows</Panel>);
    expect(screen.getByRole('status')).toHaveTextContent('Loading queue');
    rerender(<Panel title="Queue" status="empty" empty={<p>Nothing queued.</p>}>rows</Panel>);
    expect(screen.getByText('Nothing queued.')).toBeInTheDocument();
    rerender(<Panel title="Queue" status="error" onRetry={() => {}}>rows</Panel>);
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load queue');
    rerender(<Panel title="Queue" status="ready">rows</Panel>);
    expect(screen.getByText('rows')).toBeInTheDocument();
  });

  it('DataTable renders rows and Tag carries a glyph', () => {
    render(
      <DataTable caption="Recent runs" rows={overview.recent_runs} rowKey={(r) => r.id}
        columns={[{ key: 'pipeline', header: 'pipeline' }, { key: 'status', header: 'status', render: (r) => <Tag tone={r.status === 'passed' ? 'success' : 'danger'}>{r.status}</Tag> }]} />,
    );
    expect(screen.getAllByRole('row')).toHaveLength(overview.recent_runs.length + 1);
    expect(screen.getAllByText('✓').length).toBeGreaterThan(0);
  });

  it('ModuleToggle toggles and says its state in words', async () => {
    const m = settings.modules.items.find((i) => !i.locked)!;
    const onChange = vi.fn();
    render(<ModuleToggle id={m.id} name={m.name} description={m.description} ramLabel={m.ram_label} checked={m.enabled} onChange={onChange} />);
    expect(screen.getByText('enabled')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('ConfirmButton needs two presses', async () => {
    const onConfirm = vi.fn();
    render(<ConfirmButton label="Delete permanently" confirmLabel="Confirm delete" doneLabel="Deleted · purge logged" warning="Press again to confirm." onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Press again');
    expect(onConfirm).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(await screen.findByRole('button', { name: 'Deleted · purge logged' })).toBeDisabled();
  });

  it('RunTimeline links every run mark', () => {
    const rows = [{ id: 'forms_sync', label: 'forms_sync', href: '/pipelines/forms_sync',
      marks: runs.runs.filter((r) => r.pipeline_id === 'forms_sync').map((r) => ({ id: r.id, at: r.started_at, status: r.status, label: `${r.pipeline} ${r.started_label} · ${r.status}`, href: '/pipelines/forms_sync' })) }];
    render(<RunTimeline windowStart={runs.window_start} windowEnd={runs.window_end} ticks={runs.ticks} rows={rows} />);
    expect(screen.getAllByRole('link', { name: /forms_sync today/ })).toHaveLength(3);
  });

  it('RoleSwitcher presses one role', async () => {
    const onChange = vi.fn();
    render(<RoleSwitcher label="Show the workspace for" value="analyst" onChange={onChange} roles={[{ id: 'analyst', label: 'Data analyst' }, { id: 'engineer', label: 'Data engineer' }]} />);
    expect(screen.getByRole('button', { name: 'Data analyst' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Data engineer' }));
    expect(onChange).toHaveBeenCalledWith('engineer');
  });

  it('useDemoPlayer jumps to the finished state under reduced motion', () => {
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    const { result } = renderHook(() => useDemoPlayer({ steps: 3 }));
    expect(result.current.step).toBe(3);
    expect(result.current.playing).toBe(false);
    window.matchMedia = mm;
  });

  it('InstallPopover opens on focus and copies', async () => {
    render(<InstallPopover triggerLabel="Install" command="./outpost install" guideHref="/docs/install-offline" guideLabel="Read the install guide" />);
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.tab();
    expect(screen.getByRole('dialog', { name: 'Install command' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });
});
