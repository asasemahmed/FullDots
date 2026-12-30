import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from 'react-test-renderer';
import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/client/api', () => ({ api: vi.fn() }));
import { api } from '../src/client/api';
import { PromptsSettings } from '../src/client/palette/PromptsSettings';

const request = vi.mocked(api);
beforeEach(() => {
  request.mockReset();
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

const text = (node: ReactTestInstance): string =>
  node.children
    .map((child) => (typeof child === 'string' ? child : text(child)))
    .join('');

/** The prompt editor, opened and filled in. */
async function editor(title = 'Weekly review', body = 'What changed?') {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(<PromptsSettings dots={[]} initial={[]} />);
  });
  const { root } = renderer;
  const button = (label: string) =>
    root.findAllByType('button').find((node) => text(node) === label)!;
  const change = (type: 'input' | 'textarea', value: string) =>
    act(async () =>
      root.findByType(type).props.onChange({ target: { value } }),
    );
  await act(async () => button('New prompt').props.onClick());
  await change('input', title);
  await change('textarea', body);
  const enter = async (nativeEvent = {}) => {
    const preventDefault = vi.fn();
    await act(async () =>
      root
        .findByType('input')
        .props.onKeyDown({ key: 'Enter', nativeEvent, preventDefault }),
    );
    return preventDefault;
  };
  return { root, button, enter };
}

it('is not a form, so saving a prompt cannot submit the Settings form around it', async () => {
  const { root, button } = await editor();
  expect(root.findAllByType('form')).toHaveLength(0);
  for (const node of root.findAllByType('button'))
    expect(node.props.type, text(node)).toBe('button');
  request.mockResolvedValue({ prompts: [] });
  await act(async () => button('Save prompt').props.onClick());
  expect(request).toHaveBeenCalledWith('/prompts', 'POST', {
    title: 'Weekly review',
    body: 'What changed?',
    scope: 'global',
    dotId: null,
  });
  expect(root.findAllByType('textarea')).toHaveLength(0);
});

it('keeps the text and shows the error when saving fails', async () => {
  const { root, button } = await editor();
  request.mockRejectedValue(new Error('The server is not reachable.'));
  await act(async () => button('Save prompt').props.onClick());
  expect(text(root.findByProps({ role: 'alert' }))).toBe(
    'The server is not reachable.',
  );
  expect(root.findByType('textarea').props.value).toBe('What changed?');
});

it('saves with Enter in the title, and never lets that key reach the form around it', async () => {
  const { enter } = await editor();
  request.mockResolvedValue({ prompts: [] });
  // Enter that confirms a word of an input method is not a save.
  expect(await enter({ isComposing: true })).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
  expect(await enter()).toHaveBeenCalled();
  expect(request).toHaveBeenCalledWith('/prompts', 'POST', expect.anything());

  const unfinished = await editor('Weekly review', ' ');
  request.mockClear();
  expect(await unfinished.enter()).toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});
