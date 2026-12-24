// "Talk it out": a voice message becomes cards in the Inbox, and nothing exists until the owner keeps it.
import '../src/server/privacy.js';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SpeechSettings } from '../src/client/voice-notes/SpeechSettings';
import {
  VoiceNoteCard,
  type VoiceNoteActions,
} from '../src/client/voice-notes/VoiceNoteCard';
import {
  RECORDING_BYTES,
  asTextMessage,
  loadRecording,
  recordingOf,
} from '../src/server/channels/recordings.js';
import { createApp } from '../src/server/app.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import {
  numbered,
  readItems,
  sentencesOf,
  sortPrompt,
} from '../src/server/voice-notes/sort.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import type { InboxResponse } from '../src/shared/inbox.js';
import { modelPresets } from '../src/shared/model-presets.js';
import type { VoiceNote } from '../src/shared/voice-notes.js';
import {
  buttonIds,
  channelTurn,
  fakeChannels,
} from './fixtures/fake-channel.js';
import { completion } from './fixtures/model-stream.js';

/** A Thursday, 09:00 in Berlin. */
const NOW = Date.parse('2026-12-24T08:00:00Z');
const FRIDAY = Date.parse('2027-01-08T08:00:00Z');
const CLOCK = { now: NOW, timeZone: 'Europe/Berlin' };
const SAID =
  'Remind me on the eighth to send the quote. The workshop should start with the demo. Tell Mia that Thursday works.';
const SORTED = {
  items: [
    {
      kind: 'reminder',
      text: 'Send the quote',
      at: '2027-01-08T09:00',
      from: [1],
    },
    {
      kind: 'note',
      title: 'Workshop',
      text: 'Start with the demo.',
      from: [2],
    },
    {
      kind: 'draft',
      title: 'Mail to Mia',
      text: 'Hi Mia, Thursday works.',
      from: [3],
    },
  ],
};

const cleanups: (() => void | Promise<void>)[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('sorting what was said', () => {
  const read = (answer: string, text = SAID) =>
    readItems(answer, sentencesOf(text), CLOCK);

  it('numbers the sentences, and says what day it is for the owner', () => {
    expect(numbered(sentencesOf('One. Two? Three!'))).toBe(
      '1. One.\n2. Two?\n3. Three!',
    );
    expect(sortPrompt(CLOCK)).toContain(
      'Thursday 2026-12-24 09:00 (Europe/Berlin)',
    );
  });

  it('quotes the words of the owner, not those of the model', () => {
    const items = read(`Here you go:\n${JSON.stringify(SORTED)}\nDone.`)!;
    expect(items.map(({ kind, at, said }) => ({ kind, at, said }))).toEqual([
      {
        kind: 'reminder',
        at: FRIDAY,
        said: 'Remind me on the eighth to send the quote.',
      },
      {
        kind: 'note',
        at: null,
        said: 'The workshop should start with the demo.',
      },
      { kind: 'draft', at: null, said: 'Tell Mia that Thursday works.' },
    ]);
  });

  it('leaves a time open that is missing, wrong or over', () => {
    const at = (value: unknown) =>
      read(
        JSON.stringify({
          items: [{ kind: 'reminder', text: 'Call', at: value, from: [1] }],
        }),
      )![0]!.at;
    expect(at(undefined)).toBeNull();
    expect(at('on Friday')).toBeNull();
    expect(at('2026-12-23T09:00')).toBeNull();
  });

  it('takes an answer apart from one that makes no sense', () => {
    expect(read('{"items":[]}')).toEqual([]);
    expect(read('I would rather not.')).toBeUndefined();
    expect(read('{"items":[{"kind":"poem","text":"Oh"}]}')).toBeUndefined();
    expect(
      read('{"items":[{"kind":"poem"},{"kind":"note","text":"Plants"}]}'),
    ).toMatchObject([{ title: 'Plants', text: 'Plants', said: '' }]);
  });
});

describe('the recording', () => {
  const voice = { file_id: 'f1', duration: 12, mime_type: 'audio/ogg' };
  const answer = (body: BodyInit) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body)),
    );
  const load = (
    patch: object = {},
    address = async () => 'https://x.invalid',
  ) =>
    loadRecording(
      { ...voice, file_size: 0, ...patch },
      address,
      new AbortController().signal,
    );

  it('goes past the SDK as text, also when a message answers to one', () => {
    const message = asTextMessage({
      message_id: 1,
      voice,
      reply_to_message: { message_id: 0, audio: voice },
    });
    expect(message).toMatchObject({
      text: 'Voice message',
      voice: undefined,
      reply_to_message: { message_id: 0, audio: undefined },
    });
    expect(
      recordingOf({ identityContext: { raw: message } as never }),
    ).toMatchObject({ file_id: 'f1', duration: 12 });
    const text = asTextMessage({ message_id: 2, text: 'Hello' });
    expect(text).toEqual({ message_id: 2, text: 'Hello' });
    expect(
      recordingOf({ identityContext: { raw: text } as never }),
    ).toBeUndefined();
  });

  it('is not loaded when it is too long', async () => {
    answer('');
    await expect(load({ duration: 16 * 60 })).rejects.toThrow('too long');
    await expect(load({ file_size: RECORDING_BYTES + 1 })).rejects.toThrow(
      'too long',
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('stops when more arrives than Telegram said', async () => {
    const cancel = vi.fn();
    answer(
      new ReadableStream({
        pull: (controller) =>
          controller.enqueue(new Uint8Array(4 * 1024 * 1024)),
        cancel,
      }),
    );
    await expect(load()).rejects.toThrow('too long');
    expect(cancel).toHaveBeenCalled();
  });

  it('never says the address, which holds the token of the bot', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      throw new Error(`no route to ${url}`);
    });
    const failure = await load(
      {},
      async () => 'https://x.invalid/botSECRET',
    ).catch((error: unknown) => error);
    expect(String(failure)).toContain('could not get that recording');
    expect(String(failure)).not.toContain('SECRET');
  });
});

describe('a voice message in Telegram', () => {
  async function rig(options: { speech?: boolean } = {}) {
    const store = new Store(':memory:');
    const workspace = new WorkspaceStore(':memory:', 'owner');
    const model = {
      said: SAID as string | Response,
      sorted: JSON.stringify(SORTED) as string | Response,
      reply: 'It is Thursday.',
    };
    const heard: { url: string; key: string | null; form: FormData }[] = [];
    const asked: { tools?: unknown; messages: { content: unknown }[] }[] = [];
    vi.stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
      if (String(url).endsWith('/audio/transcriptions')) {
        heard.push({
          url: String(url),
          key: new Headers(init.headers).get('authorization'),
          form: init.body as FormData,
        });
        return typeof model.said === 'string'
          ? Response.json({ text: model.said })
          : model.said;
      }
      const body = JSON.parse(String(init.body)) as (typeof asked)[number];
      asked.push(body);
      const sorting = JSON.stringify(body.messages).includes('into a recorder');
      const content = sorting ? model.sorted : model.reply;
      return typeof content === 'string' ? completion({ content }) : content;
    });
    const platform = new Platform(
      store,
      workspace,
      {
        apiKey: 'fixture-key',
        model: 'fake-small',
        baseUrl: 'https://fixture.invalid/v1',
        voiceName: 'fixture',
      },
      ':memory:',
    );
    const channel = fakeChannels();
    platform.channels.setTransportFactory(channel.factory);
    cleanups.push(async () => {
      await platform.stop();
      workspace.close();
      store.close();
    });
    const [provider] = platform.models.list();
    store.updateSettings({
      timeZone: 'Europe/Berlin',
      ...(options.speech === false
        ? {}
        : { speechModel: { providerId: provider!.id, model: 'whisper' } }),
    });
    const dot = workspace.dots()[0]!;
    await platform.channels.configure('telegram', {
      enabled: true,
      dotId: dot.id,
      ownerUserIds: ['111'],
      workspaceId: '',
      chatId: '',
      botToken: 'bot-fixture',
    });
    await platform.channels.start();
    await vi.waitFor(() => expect(channel.sinks.has('telegram')).toBe(true));
    const config = { mode: 'live' as const, baseUrl: '' };
    const app = createApp({
      store,
      runner: new Runner(store, config),
      config,
      platform,
    });
    const frame = channelTurn('telegram');
    const say = async () => {
      const raw = asTextMessage({
        voice: { file_id: 'f1', duration: 12, mime_type: 'audio/ogg' },
      });
      const turn = channelTurn('telegram', {
        userText: 'Voice message',
        identityContext: { ...frame.identityContext, raw },
      });
      await channel.sinks.get('telegram')!.onTurn(turn);
      await platform.channels.tick();
    };
    const call = async (method: string, path: string, body: object = {}) => {
      const response = await app.request(`/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(method === 'GET' ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, body: await response.json() };
    };
    const inbox = async () =>
      (await call('GET', '/inbox')).body as InboxResponse;
    return {
      store,
      workspace,
      platform,
      channel,
      dot,
      model,
      heard,
      asked,
      say,
      call,
      inbox,
      sent: () => JSON.stringify(channel.posts),
      click: async () => {
        const [id] = channel.posts.flatMap(({ nodes }) => buttonIds(nodes));
        await channel.sinks
          .get('telegram')!
          .onInteraction({ ...frame, id: id! });
        await platform.channels.tick();
      },
      pages: () => workspace.pages.list(dot.spaceId),
      reminders: () => workspace.reminders.coming(),
    };
  }

  it('is written down, sorted and shown, and creates nothing', async () => {
    const r = await rig();
    await r.say();
    expect(r.heard).toHaveLength(1);
    expect(r.heard[0]).toMatchObject({
      url: 'https://fixture.invalid/v1/audio/transcriptions',
      key: 'Bearer fixture-key',
    });
    expect(r.heard[0]!.form.get('model')).toBe('whisper');
    expect((r.heard[0]!.form.get('file') as File).name).toBe('recording.ogg');
    // One call, and it has no tools.
    expect(r.asked).toHaveLength(1);
    expect(r.asked[0]!.tools ?? []).toEqual([]);

    const { voiceNotes, counts } = await r.inbox();
    expect(voiceNotes).toMatchObject([{ text: SAID, started: false }]);
    expect(voiceNotes[0]!.items).toHaveLength(3);
    expect(counts).toMatchObject({ voice: 1, needsYou: 1 });
    expect(r.reminders()).toEqual([]);
    expect(r.pages()).toEqual([]);

    expect(r.sent()).toContain(
      'Reminder, Friday 8 January at 09:00 (Europe/Berlin): Send the quote',
    );
    expect(r.sent()).toContain('Nothing is saved or sent until you keep it.');
    // The conversation has both sides, for the Dot to look back at.
    const messages = r.platform.runner.getThreadMessages(
      voiceNotes[0]!.threadId,
    );
    expect(messages.map(({ role }) => role)).toEqual(['user', 'assistant']);
    expect(messages[0]).toMatchObject({ content: SAID });
  });

  it('is kept as a whole with the button in Telegram, once', async () => {
    const r = await rig();
    await r.say();
    await r.click();
    expect(r.reminders()).toMatchObject([
      { text: 'Send the quote', at: FRIDAY, dotId: r.dot.id },
    ]);
    expect(
      r
        .pages()
        .map(({ title }) => title)
        .sort(),
    ).toEqual(['Mail to Mia', 'Workshop']);
    expect((await r.inbox()).voiceNotes).toEqual([]);
    expect(r.sent()).toContain('Kept.');
    await r.click();
    expect(r.reminders()).toHaveLength(1);
  });

  it('says which card still needs a day', async () => {
    const r = await rig();
    r.model.sorted = JSON.stringify({
      items: [
        { kind: 'reminder', text: 'Call the bank', from: [1] },
        SORTED.items[1],
      ],
    });
    await r.say();
    expect(r.sent()).toContain('Reminder, no day yet: Call the bank');
    await r.click();
    expect(r.sent()).toContain('Kept 1. 1 still needs a day and time');
    expect((await r.inbox()).voiceNotes[0]).toMatchObject({
      started: true,
      items: [{ text: 'Call the bank' }],
    });
  });

  it('is a normal message when there is nothing to keep', async () => {
    const r = await rig();
    r.model.said = 'What day is it today?';
    r.model.sorted = '{"items":[]}';
    await r.say();
    expect((await r.inbox()).voiceNotes).toEqual([]);
    expect(r.asked).toHaveLength(2);
    expect(JSON.stringify(r.asked[1]!.messages)).toContain(
      'What day is it today?',
    );
    expect(r.sent()).toContain('It is Thursday.');
  });

  it('is not lost when the model cannot sort it', async () => {
    const r = await rig();
    r.model.sorted = 'Sorry, no.';
    await r.say();
    const [note] = (await r.inbox()).voiceNotes;
    expect(note).toMatchObject({ text: SAID, items: [] });
    expect(r.sent()).toContain('could not sort it');
    expect(r.channel.posts.flatMap(({ nodes }) => buttonIds(nodes))).toEqual(
      [],
    );
    const again = await r.call('PATCH', `/voice-notes/${note!.id}`, {
      text: SAID,
    });
    expect(again.status).toBe(502);
    r.model.sorted = JSON.stringify(SORTED);
    await r.call('PATCH', `/voice-notes/${note!.id}`, { text: SAID });
    expect((await r.inbox()).voiceNotes[0]!.items).toHaveLength(3);
  });

  it('reaches the Inbox while the Dot is busy with other work', async () => {
    const r = await rig();
    const release = r.platform.turns.acquire(
      r.dot.id,
      'app-thread',
      'chat',
      () => {},
    );
    try {
      await r.say();
      expect((await r.inbox()).voiceNotes).toHaveLength(1);
      expect(r.sent()).toContain('I put this in your Inbox');
      expect(r.sent()).not.toContain('busy');
    } finally {
      release();
    }
  });

  it('says how to set it up, without loading the recording', async () => {
    const r = await rig({ speech: false });
    await r.say();
    expect(r.sent()).toContain('Settings → Channels → Voice messages');
    r.store.updateSettings({
      speechModel: { providerId: 'gone', model: 'whisper' },
    });
    await r.say();
    expect(r.sent()).toContain('is gone or turned off');
    expect(r.channel.loadRecording).not.toHaveBeenCalled();
    expect(r.heard).toEqual([]);
    expect(r.workspace.conversations()).toEqual([]);
  });

  it('says why it could not be heard, without the key', async () => {
    const r = await rig();
    r.model.said = Response.json(
      { error: { message: 'Bad key fixture-key' } },
      { status: 401 },
    );
    await r.say();
    expect(r.sent()).toContain('could not turn that into text. HTTP 401');
    expect(r.sent()).not.toContain('fixture-key');
    r.model.said = '  ';
    await r.say();
    expect(r.sent()).toContain('could not hear any words');
    expect(r.workspace.conversations()).toEqual([]);
  });

  it('keeps one card with what the owner changed, and drops another', async () => {
    const r = await rig();
    await r.say();
    const [note] = (await r.inbox()).voiceNotes;
    const [reminder, page, draft] = note!.items;
    const item = (id: string) => `/voice-notes/${note!.id}/items/${id}`;
    const later = FRIDAY + 3_600_000;
    await r.call('POST', item(reminder!.id), { text: 'Send it', at: later });
    expect(r.reminders()).toMatchObject([{ text: 'Send it', at: later }]);
    // Sorting again would bring back what was kept.
    const again = await r.call('PATCH', `/voice-notes/${note!.id}`, {
      text: 'New text',
    });
    expect(again.status).toBe(409);
    await r.call('DELETE', item(draft!.id));
    expect((await r.call('POST', item(draft!.id))).status).toBe(404);
    const past = await r.call('POST', item(page!.id), { title: ' ' });
    expect(past.status).toBe(400);
    await r.call('POST', item(page!.id), { title: 'Demo first' });
    expect(r.pages()).toMatchObject([{ title: 'Demo first' }]);
    expect((await r.inbox()).voiceNotes).toEqual([]);
  });

  it('goes away with its conversation, or when the owner discards it', async () => {
    const r = await rig();
    await r.say();
    const [note] = (await r.inbox()).voiceNotes;
    expect((await r.call('DELETE', `/voice-notes/${note!.id}`)).status).toBe(
      200,
    );
    expect((await r.call('DELETE', `/voice-notes/${note!.id}`)).status).toBe(
      404,
    );
    await r.say();
    r.workspace.deleteThread(note!.threadId);
    expect((await r.inbox()).voiceNotes).toEqual([]);
  });
});

describe('on screen', () => {
  function draw(element: React.ReactElement) {
    let view: ReactTestRenderer;
    act(() => {
      view = create(element);
    });
    cleanups.push(() => {
      act(() => view.unmount());
    });
    return {
      root: () => view.root,
      press: (label: string, index = 0) =>
        act(async () => {
          const buttons = view.root.findAll(
            (node) =>
              node.type === 'button' &&
              (node.children.includes(label) ||
                node.findAll((child) => child.children.includes(label)).length >
                  0),
          );
          await buttons[index]!.props.onClick();
        }),
      submit: () =>
        act(async () => {
          await view.root
            .findAllByType('form')[0]!
            .props.onSubmit({ preventDefault() {} });
        }),
      text: () => JSON.stringify(view.toJSON()),
    };
  }
  const items = readItems(JSON.stringify(SORTED), sentencesOf(SAID), CLOCK)!;
  const note: VoiceNote = {
    id: 'v1',
    threadId: 'chat',
    dotId: 'scout',
    text: SAID,
    items,
    started: false,
    createdAt: NOW,
  };
  const card = (patch: Partial<VoiceNote> = {}) => {
    const actions = {
      correct: vi.fn(async () => {}),
      remove: vi.fn(async () => {}),
      keep: vi.fn(async () => {}),
      discard: vi.fn(async () => {}),
    } satisfies VoiceNoteActions;
    const view = draw(
      <VoiceNoteCard
        note={{ ...note, ...patch }}
        where="Telegram"
        actions={actions}
        onOpenThread={() => {}}
      />,
    );
    return { actions, view };
  };

  it('shows each card with the sentence it came from', async () => {
    const { actions, view } = card();
    expect(view.text()).toContain('Remind me on the eighth to send the quote.');
    await view.press('Keep');
    expect(actions.keep).toHaveBeenLastCalledWith(
      'v1',
      items[0]!.id,
      undefined,
    );
    await view.press('Discard', 1);
    expect(actions.discard).toHaveBeenCalledWith('v1', items[1]!.id);
    await view.press('Change…', 1);
    await view.submit();
    expect(actions.keep).toHaveBeenLastCalledWith('v1', items[1]!.id, {
      title: 'Workshop',
      text: 'Start with the demo.',
    });
    actions.remove.mockRejectedValueOnce(new Error('Not saved.'));
    await view.press('Discard all');
    expect(view.text()).toContain('Not saved.');
  });

  it('asks for the day nobody named', async () => {
    const { view } = card({ items: [{ ...items[0]!, at: null }] });
    expect(view.text()).toContain('no day yet');
    expect(view.text()).not.toContain('"Keep"');
    await view.press('Choose a day…');
    expect(view.text()).toContain('Day and time');
  });

  it('lets the owner correct the text until something was kept', async () => {
    const { actions, view } = card({ items: [] });
    expect(view.root().findByType('details').props.open).toBe(true);
    await view.submit();
    expect(actions.correct).toHaveBeenCalledWith('v1', SAID);
    expect(
      card({ started: true }).view.root().findAllByType('textarea'),
    ).toEqual([]);
  });

  it('offers the providers that can listen, with their model', async () => {
    const provider = (id: string, enabled = true) => ({
      id,
      presetId: id,
      name: id,
      enabled,
    });
    vi.stubGlobal('fetch', async () =>
      Response.json({
        providers: [
          provider('groq'),
          provider('anthropic'),
          provider('custom'),
          provider('lmstudio'),
          provider('mistral', false),
        ],
        presets: modelPresets,
      }),
    );
    const onSave = vi.fn(async () => true);
    const view = draw(<SpeechSettings value={undefined} onSave={onSave} />);
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(view.text()).toContain('groq');
    });
    const select = view.root().findByType('select');
    expect(
      select.findAllByType('option').map(({ props }) => props.value as string),
    ).toEqual(['', 'groq', 'custom', 'lmstudio']);
    act(() => select.props.onChange({ target: { value: 'groq' } }));
    await view.press('Save voice messages');
    expect(onSave).toHaveBeenLastCalledWith({
      providerId: 'groq',
      model: 'whisper-large-v3-turbo',
    });
    act(() => select.props.onChange({ target: { value: '' } }));
    await view.press('Save voice messages');
    expect(onSave).toHaveBeenLastCalledWith(null);
  });
});
