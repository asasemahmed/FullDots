import { expect, it, vi } from 'vitest';
import { dotDraftRoutes, readDraft } from '../src/server/dot-draft';
import type { WriteRequest } from '../src/server/practice-writer';

it('reads a name and a role, however the model marks the name', () => {
  const role = 'You are a bookkeeper.\nAsk first.';
  for (const first of ['Ledger', '**Ledger**', '# Name: Ledger', '"Ledger".'])
    expect(readDraft(`${first}\n\n${role}`)).toEqual({
      name: 'Ledger',
      instructions: role,
    });
  expect(readDraft('Only a name')).toBeUndefined();
});

it('writes with the default model and makes nothing', async () => {
  const write = vi.fn(
    async (_request: WriteRequest) => 'Ledger\n\nYou are a bookkeeper.',
  );
  const app = dotDraftRoutes(
    { dots: () => [{ id: 'dot', model: 'own' }] } as never,
    write,
  );
  const ask = (wish: string) =>
    app.request('/dots/draft', {
      method: 'POST',
      body: JSON.stringify({ wish }),
    });
  expect(await (await ask('Watch my invoices')).json()).toEqual({
    name: 'Ledger',
    instructions: 'You are a bookkeeper.',
  });
  expect(write.mock.calls[0]![0]).toMatchObject({
    dot: { id: 'dot' },
    prompt: 'Watch my invoices',
  });
  expect(write.mock.calls[0]![0].dot).not.toHaveProperty('model');
  expect((await ask(' ')).status).toBe(400);
  write.mockRejectedValueOnce(new Error('401 Wrong key'));
  const failed = await ask('Watch my invoices');
  expect(failed.status).toBe(502);
  expect(await failed.json()).toEqual({ error: '401 Wrong key' });
});
