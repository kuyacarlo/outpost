import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { notebooks, pipelines } from '@outpost/fixtures';
import { Cell, CellOutput, LineageRail, MarkdownCell, NotebookHeader, formatCount } from '../index';

const pipeline = pipelines[0]!;

describe('notebook components render with their typed props', () => {
  it('formats execution counts as [n], [*], [ ]', () => {
    expect(formatCount(3)).toBe('[3]');
    expect(formatCount(3, 'running')).toBe('[*]');
    expect(formatCount(null)).toBe('[ ]');
  });

  it('Cell shows gutter, label, state label, source and output; no line numbers', () => {
    const c = pipeline.cells.find((x) => x.state === 'edited')!;
    render(<Cell kind={c.kind as 'sql'} label={c.label} source={c.source} count={c.count} state={c.state} stateLabel={c.state_label}
      output={<CellOutput output={c.outputs[0]!} />} />);
    expect(screen.getByText('[2]')).toBeInTheDocument();
    expect(screen.getByText('edited · not run')).toBeInTheDocument();
    expect(screen.getByText(/-- block join_weather/)).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('MarkdownCell renders a heading and body', () => {
    const md = pipeline.cells.find((x) => x.kind === 'markdown')!;
    render(<MarkdownCell source={md.source} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Highland crop survey' })).toBeInTheDocument();
  });

  it('CellOutput renders bars, results and reserved space', () => {
    const bars = notebooks[0]!.cells[1]!.outputs[0]!;
    const { container, rerender } = render(<CellOutput output={bars} />);
    expect(screen.getByText('potato')).toBeInTheDocument();
    rerender(<CellOutput output={{ type: 'result', tone: 'success', text: 'ok' }} />);
    expect(screen.getByText('✓')).toBeInTheDocument();
    rerender(<CellOutput output={null} reserve="6rem" />);
    expect((container.firstChild as HTMLElement).style.minBlockSize).toBe('6rem');
  });

  it('CellOutput sandboxes rich HTML without same-origin', () => {
    render(<CellOutput output={{ type: 'html', title: 'plot', html: '<p>x</p>' }} />);
    expect(screen.getByTitle('plot')).toHaveAttribute('sandbox', 'allow-scripts');
  });

  it('NotebookHeader runs', async () => {
    const onRun = vi.fn();
    render(<NotebookHeader path={pipeline.path} meta={['git main', 'saved']} runLabel="Run pipeline" onRun={onRun} />);
    expect(screen.getByRole('status')).toHaveTextContent('pipelines/highland_crop_survey.py · git main · saved');
    await userEvent.click(screen.getByRole('button', { name: 'Run pipeline' }));
    expect(onRun).toHaveBeenCalledOnce();
  });

  it('LineageRail lists nodes with status words', () => {
    render(<LineageRail nodes={pipeline.lineage} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(pipeline.lineage.length);
    expect(screen.getByText('cell 3 · stale')).toBeInTheDocument();
  });
});
