// Attaching files in the message box (button, paste, drop) and showing them in the transcript.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatTranscript } from '../src/client/ChatTranscript';
import { Composer } from '../src/client/composer/Composer';
import type { ComposerAttachments } from '../src/client/attachments/useAttachments';
import { ShownContext } from '../src/client/pages/shown';
import { attachToMessage } from '../src/shared/attachments';

const listeners = new Map<string, (event: unknown) => void>();
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('window', {
    addEventListener: (name: string, fn: () => void) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  });
});
let view: ReactTestRenderer | undefined;
afterEach(async () => {
  await act(async () => view?.unmount());
  view = undefined;
  vi.unstubAllGlobals();
});

function attachments(
  props: Partial<ComposerAttachments> = {},
): ComposerAttachments {
  return {
    files: [],
    error: '',
    uploading: false,
    add: vi.fn(async () => {}),
    remove: vi.fn(),
    set: vi.fn(),
    upload: vi.fn(async () => []),
    ...props,
  };
}
const box = (value: ComposerAttachments, props = {}) => (
  <Composer
    mode="chat"
    label="Message your Dot"
    placeholder=""
    submitLabel="Send message"
    value=""
    onChange={() => {}}
    onSubmit={() => {}}
    canSubmit
    attachments={value}
    {...props}
  />
);
const mount = async (value: ComposerAttachments, props = {}) => {
  await act(async () => {
    view = create(box(value, props), {
      createNodeMock: () => ({ style: {}, focus() {}, click() {} }),
    });
  });
  return view!.root;
};
const file = new File(['x'], 'a.txt');

describe('the message box', () => {
  it('lists the files, can remove each, and may be sent without text', () => {
    const html = renderToStaticMarkup(
      box(
        attachments({
          files: [{ key: '1', name: 'a.csv', kind: 'text', size: 2048 }],
          error: 'b.pdf cannot be attached.',
        }),
      ),
    );
    expect(html).toContain('aria-label="Attach files"');
    expect(html).toContain('aria-label="Remove a.csv"');
    expect(html).toContain('2.0 KB');
    expect(html).toMatch(/role="alert"[^>]*>b.pdf cannot be attached/);
    expect(html).toMatch(/aria-label="Send message"><svg/);
    expect(renderToStaticMarkup(box(attachments()))).toMatch(
      /aria-label="Send message" disabled=""/,
    );
  });

  it('cannot be sent or changed while the files upload', async () => {
    const root = await mount(
      attachments({
        files: [{ key: '1', name: 'a.csv', kind: 'text' }],
        uploading: true,
      }),
    );
    for (const label of ['Attach files', 'Remove a.csv', 'Send message'])
      expect(
        root.findByProps({ 'aria-label': label, disabled: true }),
      ).toBeTruthy();
  });

  it('takes pasted files, and leaves copied text that brings a picture along', async () => {
    const value = attachments();
    const root = await mount(value);
    const paste = (text: string) => {
      const event = {
        clipboardData: { files: [file], getData: () => text },
        preventDefault: vi.fn(),
      };
      root.findByType('textarea').props.onPaste(event);
      return event.preventDefault;
    };
    expect(paste('A1\tB1')).not.toHaveBeenCalled();
    expect(value.add).not.toHaveBeenCalled();
    expect(paste('')).toHaveBeenCalled();
    expect(value.add).toHaveBeenCalledWith([file]);
  });

  it('takes files dropped anywhere on the page, but not in a dialog', async () => {
    const value = attachments();
    const root = await mount(value);
    const event = (inDialog = false, types = ['Files']) => ({
      defaultPrevented: false,
      dataTransfer: { types, files: [file] },
      target: { closest: () => (inDialog ? {} : null) },
      preventDefault: vi.fn(),
    });
    const over = event();
    await act(async () => listeners.get('dragover')!(over));
    expect(over.preventDefault).toHaveBeenCalled();
    expect(root.findByProps({ className: 'fd-composer-drop' })).toBeTruthy();
    await act(async () => listeners.get('drop')!(event()));
    expect(value.add).toHaveBeenCalledWith([file]);
    expect(root.findAllByProps({ className: 'fd-composer-drop' })).toEqual([]);
    for (const other of [event(true), event(false, ['text/plain'])]) {
      await act(async () => listeners.get('drop')!(other));
      expect(other.preventDefault).not.toHaveBeenCalled();
    }
    expect(value.add).toHaveBeenCalledTimes(1);
    await act(async () => view!.unmount());
    view = undefined;
    expect(listeners.size).toBe(0);
  });
});

it('leaves a file dropped on another page alone, and the browser may not open it', async () => {
  const value = attachments();
  await act(async () => {
    view = create(
      <ShownContext.Provider value={false}>{box(value)}</ShownContext.Provider>,
      { createNodeMock: () => ({ style: {}, focus() {}, click() {} }) },
    );
  });
  const event = () => ({
    defaultPrevented: false,
    dataTransfer: { types: ['Files'], files: [file], dropEffect: 'copy' },
    target: { closest: () => null },
    preventDefault: vi.fn(),
  });
  const over = event();
  await act(async () => listeners.get('dragover')!(over));
  expect(over.dataTransfer.dropEffect).toBe('none');
  expect(view!.root.findAllByProps({ className: 'fd-composer-drop' })).toEqual(
    [],
  );
  const drop = event();
  await act(async () => listeners.get('drop')!(drop));
  expect(drop.preventDefault).toHaveBeenCalled();
  expect(value.add).not.toHaveBeenCalled();
});

describe('the transcript', () => {
  const files = [
    { id: '00000000-0000-4000-8000-000000000001', name: 'a.csv' },
    { id: '00000000-0000-4000-8000-000000000002', name: 'shot.png' },
  ];
  const show = (role: 'user' | 'assistant', content: string) =>
    renderToStaticMarkup(
      <ChatTranscript
        messages={[{ id: 'm', role, content }] as never}
        calls={[]}
      />,
    );

  it('shows a message’s files under its text, not the marker lines', () => {
    const html = show('user', attachToMessage('Compare *these*', files));
    expect(html).toContain('<em>these</em>');
    expect(html).toContain('aria-label="Download a.csv"');
    expect(html).toContain('aria-label="Enlarge shot.png"');
    expect(html).not.toContain('attachment:');
  });

  it('shows nothing of the kind for a Dot’s own text', () => {
    const html = show('assistant', attachToMessage('Look', files));
    expect(html).not.toContain('Download a.csv');
  });
});
