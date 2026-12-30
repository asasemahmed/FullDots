import { afterEach, expect, it, vi } from 'vitest';

// The download helper imports the API client, which reads the session token from storage as it
// loads. Tests run without a DOM, so it gets an empty one before the module is imported.
vi.stubGlobal('sessionStorage', {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
});
const { downloadSpacePages, exportConversation, filenameFrom } =
  await import('../src/client/conversation-export');
const realNavigator = globalThis.navigator;
afterEach(() => {
  vi.stubGlobal('navigator', realNavigator);
  vi.stubGlobal('fetch', undefined);
});

it('reads the UTF-8 file name the export route writes', () => {
  expect(
    filenameFrom(
      `attachment; filename="Plane the launch.md"; filename*=UTF-8''Pl%C3%A4ne%20f%C3%BCr%20den%20Start.md`,
    ),
  ).toBe('Pläne für den Start.md');
});

it('falls back to the plain file name', () => {
  expect(filenameFrom('attachment; filename="Plan the launch.md"')).toBe(
    'Plan the launch.md',
  );
});

it('uses the plain file name when the UTF-8 value is malformed', () => {
  expect(
    filenameFrom(
      `attachment; filename="Fallback.md"; filename*=UTF-8''%E0%A4%A`,
    ),
  ).toBe('Fallback.md');
});

it('reports no file name for a missing or malformed header', () => {
  expect(filenameFrom(null)).toBeUndefined();
  expect(filenameFrom(`attachment; filename*=UTF-8''%E0%A4%A`)).toBeUndefined();
  expect(filenameFrom('attachment')).toBeUndefined();
});

it('copies the Markdown export to the clipboard', async () => {
  const writeText = vi.fn(async () => {});
  const fetched = vi.fn(async () => new Response('# Plan the launch\n'));
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  vi.stubGlobal('fetch', fetched);
  await exportConversation('t/1', 'copy');
  expect(fetched).toHaveBeenCalledWith(
    '/api/conversations/t%2F1/export.md',
    expect.anything(),
  );
  expect(writeText).toHaveBeenCalledWith('# Plan the launch\n');
});

it('says why a chat could not be copied', async () => {
  const fetched = vi.fn(async () => new Response('text'));
  vi.stubGlobal('fetch', fetched);
  // Plain http on a network address: the browser offers no clipboard at all.
  vi.stubGlobal('navigator', {});
  await expect(exportConversation('t1', 'copy')).rejects.toThrow(
    'does not allow copying here',
  );
  expect(fetched).not.toHaveBeenCalled();
  vi.stubGlobal('navigator', {
    clipboard: { writeText: () => Promise.reject(new Error('denied')) },
  });
  await expect(exportConversation('t1', 'copy')).rejects.toThrow(
    'refused to copy',
  );
  fetched.mockResolvedValueOnce(
    Response.json({ error: 'Conversation not found.' }, { status: 404 }),
  );
  await expect(exportConversation('t1', 'copy')).rejects.toThrow(
    'Conversation not found.',
  );
});

it('saves the pages of a Space under the name the server gives', async () => {
  const link = { href: '', download: '', click: vi.fn() };
  vi.stubGlobal('document', { createElement: () => link });
  const fetched = vi.fn(
    async () =>
      new Response('zip', {
        headers: { 'Content-Disposition': 'attachment; filename="Launch.zip"' },
      }),
  );
  vi.stubGlobal('fetch', fetched);
  await downloadSpacePages('s/1');
  expect(fetched).toHaveBeenCalledWith(
    '/api/spaces/s%2F1/export.zip',
    expect.anything(),
  );
  expect(link.download).toBe('Launch.zip');
  expect(link.click).toHaveBeenCalledOnce();
  vi.stubGlobal('document', undefined);
});
