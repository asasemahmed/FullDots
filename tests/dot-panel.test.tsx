// The panel about a Dot saves what is typed in it. Nothing the owner typed may get lost on the way.
import { renderToStaticMarkup } from 'react-dom/server';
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
  dotColor: () => 'indigo',
  dotLook: () => ({}),
}));
import { DotNotesView } from '../src/client/DotNotes';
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
const onFlows = vi.fn();
const onUsage = vi.fn();
const onSave = vi.fn<(patch: object) => Promise<boolean>>();
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  for (const call of [onEdit, onFlows, onUsage]) call.mockReset();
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
      onFlows={onFlows}
      onUsage={onUsage}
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

it('says how a text is saved only while it is changed', async () => {
  const text = () => JSON.stringify(view!.toJSON());
  await show();
  expect(text()).not.toContain('Saved when you leave the field');
  expect(text()).not.toContain('4000');
  await type('Role instructions', 'Reads the mail and answers it.');
  expect(text()).toContain('Saved when you leave the field');
  await show({ ...base, instructions: 'Reads the mail and answers it.' });
  expect(text()).not.toContain('Saved when you leave the field');
});

describe('the settings of a Dot', () => {
  /** The rows under the role: [name, value]. */
  const rows = () =>
    view!.root
      .findAll((item) => /\bdot-panel-row\b/.test(item.props.className ?? ''))
      .filter((item) => item.type === 'button')
      .map((item) => [
        item.findByType('span').children.join(''),
        item.findAllByType('small')[0]?.children.join(''),
      ]);
  const press = (name: string) =>
    act(async () =>
      view!.root
        .findAllByType('button')
        .find((item) =>
          item
            .findAllByType('span')
            .some((label) => label.children.join('') === name),
        )!
        .props.onClick(),
    );
  const settings = {
    ...base,
    spaceIds: ['a', 'b'],
    researchAllowed: true,
    memoryAllowed: true,
    historySearch: true,
  };

  it('have the names and the order of the form, with what is known of each', async () => {
    await show(settings);
    expect(rows()).toEqual([
      ['What it may use', '2 Spaces, web pages'],
      ['Memory', 'Saved memories, past chats'],
      ['Other Dots', undefined],
      ['Advanced', 'Standard'],
      ['Scheduled work', 'None'],
      ['Used this month', undefined],
    ]);
    await show({
      ...base,
      spaceIds: ['a'],
      manages: ['routines'],
      fallbackModel: 'small',
      reasoningEffort: 'high',
    });
    expect(rows().slice(0, 4)).toEqual([
      ['What it may use', '1 Space'],
      ['Memory', 'Off'],
      ['Other Dots', 'May change FullDots'],
      ['Advanced', 'Thinking effort set, backup model set'],
    ]);
    // No switch is left in the panel: the form has them all.
    expect(view!.root.findAllByProps({ role: 'switch' })).toHaveLength(0);
  });

  it('are what it uses now: with Full access everything', async () => {
    await show({ ...base, fullAccess: true });
    expect(rows().slice(0, 3)).toEqual([
      ['What it may use', 'Everything'],
      ['Memory', 'Saved memories, past chats'],
      ['Other Dots', 'May change FullDots'],
    ]);
  });

  it.each([
    ['What it may use', 'connectors'],
    ['Memory', 'memory'],
    ['Other Dots', 'team'],
    ['Advanced', 'fallback'],
  ])('%s opens the form at its page', async (name, section) => {
    await show(settings);
    await press(name);
    expect(onEdit).toHaveBeenCalledExactlyOnceWith(section);
  });

  it('open the routines and the usage', async () => {
    await show(settings);
    await press('Scheduled work');
    expect(onFlows).toHaveBeenCalledOnce();
    await press('Used this month');
    expect(onUsage).toHaveBeenCalledOnce();
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('save when it asks at once, but open the form for Full access', async () => {
    await show(settings);
    const asks = () => view!.root.findByType('select');
    const label = view!.root.findByType('label');
    expect(label.children).toEqual(['When it asks you']);
    expect(label.props.htmlFor).toBe(asks().props.id);
    const choose = (value: string) =>
      act(async () => asks().props.onChange({ target: { value } }));
    expect(asks().props.value).toBe('sensitive');
    await choose('writes');
    expect(onSave).toHaveBeenLastCalledWith({ approvalMode: 'writes' });
    onSave.mockClear();
    await choose('full');
    expect(onSave).not.toHaveBeenCalled();
    expect(onEdit).toHaveBeenCalledExactlyOnceWith('approvals');
    await show({ ...settings, fullAccess: true });
    expect(asks().props.value).toBe('full');
    await choose('off');
    expect(onSave).toHaveBeenLastCalledWith({
      approvalMode: 'off',
      fullAccess: false,
    });
  });

  it('name the own agent in place of a model and of when it asks', async () => {
    // It has none of the tools that Full access opens.
    await show({
      ...base,
      fullAccess: true,
      agentEndpoint: 'https://a.example',
    });
    expect(view!.root.findAllByType('select')).toHaveLength(0);
    expect(rows().slice(0, 5)).toEqual([
      ['Your own agent', undefined],
      ['What it may use', 'No Spaces'],
      ['Memory', 'Off'],
      ['Other Dots', undefined],
      // The agent has the first row, so it is not said twice.
      ['Advanced', 'Standard'],
    ]);
    await press('Your own agent');
    expect(onEdit).toHaveBeenCalledExactlyOnceWith('agent');
  });
});

describe('the note of a Dot', () => {
  const off = { ...base, memoryAllowed: false };

  it('counts also when only Full access lets it read that', () => {
    const nothing = () => {};
    const note = (dot: Dot) =>
      renderToStaticMarkup(
        <DotNotesView
          dot={dot}
          loaded
          draft="Lives in Cairo."
          dirty={false}
          versions={[]}
          proposals={false}
          onDraft={nothing}
          onSave={nothing}
          onAskClear={nothing}
          onCancelClear={nothing}
          onClear={nothing}
          onRestore={nothing}
          onProposals={nothing}
        />,
      );
    const warning = 'Saved memories are off for Ann';
    expect(note(off)).toContain(warning);
    expect(note({ ...off, fullAccess: true })).not.toContain(warning);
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
