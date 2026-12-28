// The panel about a Dot saves what is typed in it. Nothing the owner typed may get lost on the way.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dot, Task } from '../src/shared/types';

vi.mock('../src/client/api', () => ({
  api: async () => ({ dots: [] }),
  authHeaders: () => ({}),
}));
vi.mock('../src/client/dot-panel/DotModel', () => ({ DotModel: () => null }));
vi.mock('../src/client/Mascot', () => ({
  Mascot: () => null,
  dotLook: () => ({}),
}));
import { DotPanel } from '../src/client/dot-panel/DotPanel';

const base = {
  id: 'dot',
  name: 'Ann',
  instructions: 'Reads the mail.',
  spaceIds: [],
} as unknown as Dot;
const task = (patch: Partial<Task>) =>
  ({ id: 't', status: 'completed', nextRunAt: null, ...patch }) as Task;

let view: ReactTestRenderer | undefined;
const onEdit = vi.fn();
const onSave = vi.fn<(patch: object) => Promise<boolean>>();
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  onEdit.mockReset();
  onSave.mockReset().mockResolvedValue(true);
});
afterEach(async () => {
  await act(async () => view?.unmount());
  view = undefined;
  vi.unstubAllGlobals();
});

async function show(dot: Dot = base, tasks: Task[] = []) {
  const nothing = () => {};
  const panel = (
    <DotPanel
      dot={dot}
      dots={[dot]}
      tasks={tasks}
      defaultModel={null}
      onSave={onSave}
      onClose={nothing}
      onNewChat={nothing}
      onTogglePause={nothing}
      onComputer={nothing}
      onEdit={onEdit}
      onFlows={nothing}
      onUsage={nothing}
    />
  );
  await act(async () => {
    if (view) view.update(panel);
    else view = create(panel);
  });
}
const field = (label: string) =>
  view!.root.findByProps({ 'aria-label': label }).props;
const type = (label: string, value: string) =>
  act(async () => field(label).onChange({ target: { value } }));
const leave = (label: string) => act(async () => field(label).onBlur());
const alerts = () =>
  view!.root
    .findAll((item) => item.type !== 'button' && item.props.role === 'alert')
    .map((item) => item.children.join(''));

describe('the text of a Dot', () => {
  it('stays in the field when it could not be saved, and is saved the next time', async () => {
    await show();
    onSave.mockResolvedValueOnce(false);
    await type('Role instructions', 'Reads the mail and answers it.');
    await leave('Role instructions');
    expect(field('Role instructions').value).toBe(
      'Reads the mail and answers it.',
    );
    expect(alerts()).toEqual(['Not saved. Your text is still here.']);
    await leave('Role instructions');
    expect(onSave).toHaveBeenLastCalledWith({
      instructions: 'Reads the mail and answers it.',
    });
    expect(onSave).toHaveBeenCalledTimes(2);
    await type('Role instructions', 'Reads the mail and answers it. Daily.');
    expect(alerts()).toEqual([]);
  });

  it('says what is missing instead of putting the old text back', async () => {
    await show();
    await type('Role instructions', 'Hm');
    await leave('Role instructions');
    await type('Name', ' ');
    await leave('Name');
    expect(onSave).not.toHaveBeenCalled();
    expect(field('Role instructions').value).toBe('Hm');
    expect(alerts()).toEqual([
      'Not saved. A Dot needs a name.',
      'Not saved. Write at least 3 characters.',
    ]);
  });

  it('is not replaced by an older one while the owner goes on typing', async () => {
    await show();
    await type('Role instructions', 'One.');
    await leave('Role instructions');
    await type('Role instructions', 'One. Two.');
    await show({ ...base, instructions: 'One.' });
    expect(field('Role instructions').value).toBe('One. Two.');
  });

  it('follows a change made elsewhere', async () => {
    await show();
    await show({ ...base, instructions: 'Changed in the full form.' });
    expect(field('Role instructions').value).toBe('Changed in the full form.');
  });

  it('is saved before the full form opens', async () => {
    let saved = (_ok: boolean) => {};
    onSave.mockReturnValueOnce(new Promise((resolve) => (saved = resolve)));
    await show();
    await type('Role instructions', 'The new role.');
    await leave('Role instructions');
    await act(async () => field('All settings of this Dot').onClick());
    expect(onEdit).not.toHaveBeenCalled();
    await act(async () => saved(true));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });
});

it('says how much scheduled work a Dot has', async () => {
  const row = () =>
    view!.root
      .findAllByType('button')
      .map((item) => item.findAllByType('small')[0]?.children.join(''))
      .filter((text) => /active|Paused|None/.test(text ?? ''));
  await show(base, [
    task({ nextRunAt: 1 }),
    task({ status: 'queued' }),
    task({ status: 'paused', nextRunAt: 1 }),
    task({}),
  ]);
  expect(row()).toContain('2 active');
  await show(base, [task({ status: 'paused', nextRunAt: 1 })]);
  expect(row()).toContain('Paused');
  await show(base, [task({ status: 'cancelled' })]);
  expect(row()).not.toContain('Paused');
});
