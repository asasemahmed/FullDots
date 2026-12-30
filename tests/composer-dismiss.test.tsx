import { useState } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Composer } from '../src/client/composer/Composer';

let root: ReactTestRenderer;

/** The composer with a mention list that Escape closes, as the real one does. */
function Page() {
  const [value, setValue] = useState('');
  return (
    <Composer
      mode="chat"
      label="Message"
      placeholder=""
      submitLabel="Send"
      value={value}
      onChange={setValue}
      onSubmit={() => setValue('')}
      canSubmit
      triggers={[
        {
          char: '@',
          render: () => <ul data-list="mentions" />,
          onKeyDown(event, context) {
            if (event.key !== 'Escape') return false;
            context.close();
            return true;
          },
        },
      ]}
    />
  );
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  await act(async () => {
    root = create(<Page />, {
      createNodeMock: () => ({ style: {}, scrollHeight: 0 }),
    });
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

const field = () => root.root.findByType('textarea');
const type = (value: string) =>
  act(async () =>
    field().props.onChange({ target: { value, selectionStart: value.length } }),
  );
const escape = () =>
  act(async () => field().props.onKeyDown({ key: 'Escape' }));
const listOpen = () =>
  root.root.findAllByProps({ 'data-list': 'mentions' }).length > 0;

it('keeps the list closed while the same mention is typed on', async () => {
  await type('@');
  expect(listOpen()).toBe(true);
  await escape();
  expect(listOpen()).toBe(false);
  await type('@sc');
  expect(listOpen()).toBe(false);
});

it('opens the list for a new mention at the same place', async () => {
  await type('@');
  await escape();
  await type('');
  await type('@');
  expect(listOpen()).toBe(true);
});

it('opens the list again after the message was sent', async () => {
  await type('@sc');
  await escape();
  await act(async () =>
    root.root.findByType('form').props.onSubmit({ preventDefault() {} }),
  );
  expect(field().props.value).toBe('');
  await type('@');
  expect(listOpen()).toBe(true);
});
