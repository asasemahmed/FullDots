import { afterEach, expect, it, vi } from 'vitest';
import { Store } from '../src/server/store.js';
import { Runner } from '../src/server/runner.js';
import { NO_TIME_LIMIT_MS } from '../src/server/limits.js';
import { research, type Config } from '../src/server/research.js';
const config: Config = {
  mode: 'live',
  apiKey: 'test',
  model: 'test',
  browserUrl: 'http://browser:4311',
  browserSecret: 'test',
  baseUrl: 'https://model.example/v1',
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it('lets a run without a limit go on for days, until it is stopped', async () => {
  vi.useFakeTimers();
  const store = new Store(':memory:');
  const task = store.createTask('A very long job.');
  let signal: AbortSignal | undefined;
  const runner = new Runner(
    store,
    config,
    (_claim, _memories, given) =>
      new Promise((_resolve, reject) => {
        signal = given;
        given.addEventListener('abort', () => reject(given.reason));
      }),
    NO_TIME_LIMIT_MS,
  );
  const tick = runner.tick();
  // Two days in one jump would run the ownership check nearly two million times.
  vi.setSystemTime(Date.now() + 2 * NO_TIME_LIMIT_MS);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(signal?.aborted).toBe(false);
  expect(store.recoverExpired(Date.now(), new Set())).toEqual([]);
  runner.abort(task.id);
  await tick;
  expect(signal?.aborted).toBe(true);
  store.close();
});
it('aborts research when permissions are revoked outside the runner instance', async () => {
  const store = new Store(':memory:');
  const runner = new Runner(store, config);
  let requestSignal: AbortSignal | undefined;
  const request = vi.fn(
    (_url: string, options: RequestInit) =>
      new Promise((_resolve, reject) => {
        requestSignal = options.signal ?? undefined;
        requestSignal?.addEventListener(
          'abort',
          () => reject(new Error('Aborted')),
          { once: true },
        );
      }),
  );
  vi.stubGlobal('fetch', request);
  store.createTask('Read https://example.com');
  const tick = runner.tick();
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  store.updateSettings({ memoryAllowed: false });
  await tick;
  expect(requestSignal?.aborted).toBe(true);
  expect(request).toHaveBeenCalledOnce();
  expect(store.tasks()[0].status).toBe('interrupted');
  runner.stop();
  store.close();
});
it('checks abort again before sending source evidence or memories to the model', async () => {
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      title: 'Source',
      text: 'Page text',
      url: 'https://example.com',
    }),
  );
  vi.stubGlobal('fetch', fetch);
  const controller = new AbortController();
  await expect(
    research(
      'Read https://example.com',
      [],
      config,
      controller.signal,
      (text) => {
        if (text.startsWith('Sources captured')) controller.abort();
      },
    ),
  ).rejects.toThrow();
  expect(fetch).toHaveBeenCalledOnce();
});
it('omits stored memories from research when memory permission is disabled', async () => {
  const store = new Store(':memory:');
  store.saveMemory('Sensitive preference');
  store.updateSettings({ memoryAllowed: false });
  const task = store.createTask('Read this sample');
  const runner = new Runner(store, { mode: 'sample', baseUrl: '' });
  await runner.tick();
  expect(store.detail(task.id)?.runs[0].result?.text).not.toContain(
    'Sensitive preference',
  );
  store.close();
});
it('holds active work for review on graceful shutdown', async () => {
  const store = new Store(':memory:');
  const runner = new Runner(store, config);
  const fetch = vi.fn(
    (_url: string, options: RequestInit) =>
      new Promise((_resolve, reject) =>
        options.signal?.addEventListener(
          'abort',
          () => reject(new Error('Aborted')),
          { once: true },
        ),
      ),
  );
  vi.stubGlobal('fetch', fetch);
  store.createTask('Read https://example.com');
  const pending = runner.tick();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  runner.stop();
  await pending;
  expect(store.tasks()[0].status).toBe('interrupted');
  expect(store.claim()).toBeNull();
  store.action(store.tasks()[0].id, 'run');
  expect(store.claim()).toBeTruthy();
  store.close();
});
it('never runs a task listed by excluded()', async () => {
  const store = new Store(':memory:');
  const task = store.createTask('Excluded work');
  const execute = vi
    .fn()
    .mockResolvedValue({ text: 'done', sources: [], sample: true });
  const runner = new Runner(store, config, execute, 90_000, {
    excluded: () => [task.id],
  });
  await runner.tick();
  expect(execute).not.toHaveBeenCalled();
  expect(store.task(task.id)?.status).toBe('queued');
  store.close();
});
it('puts a task back in the queue when its Dot turned out to be busy', async () => {
  const store = new Store(':memory:');
  const task = store.createTask('Busy race');
  const execute = vi
    .fn()
    .mockRejectedValue(
      new Error(
        'This Dot is busy with another conversation. Stop it or wait for it to finish.',
      ),
    );
  const runner = new Runner(store, config, execute, 90_000);
  await runner.tick();
  expect(execute).toHaveBeenCalledTimes(1);
  expect(store.task(task.id)?.status).toBe('queued');
  expect(store.task(task.id)?.error).toBeNull();
  store.close();
});
it('still claims when excluded() throws, and logs once', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const store = new Store(':memory:');
  const first = store.createTask('First');
  store.createTask('Second');
  const execute = vi
    .fn()
    .mockResolvedValue({ text: 'done', sources: [], sample: true });
  const runner = new Runner(store, config, execute, 90_000, {
    excluded: () => {
      throw new Error('registry down');
    },
  });
  await runner.tick();
  await runner.tick();
  expect(execute).toHaveBeenCalledTimes(2);
  expect(store.task(first.id)?.status).toBe('completed');
  const failures = error.mock.calls.filter((call) =>
    String(call[0]).startsWith('Runner exclusions failed: registry down'),
  );
  expect(failures).toHaveLength(1);
  error.mockRestore();
  store.close();
});
it('survives a claim failure and runs work on the next tick', async () => {
  const store = new Store(':memory:');
  const runner = new Runner(store, { mode: 'sample', baseUrl: '' });
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const claim = vi.spyOn(store, 'claim').mockImplementationOnce(() => {
    throw new Error('SQLITE_BUSY');
  });
  const task = store.createTask('Read this sample');
  try {
    await expect(runner.tick()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledOnce();
    await runner.tick();
    expect(claim).toHaveBeenCalledTimes(2);
    expect(store.detail(task.id)?.runs[0].result).toBeTruthy();
  } finally {
    log.mockRestore();
    store.close();
  }
});
it('survives failure persistence errors and clears active work', async () => {
  const store = new Store(':memory:');
  const execute = vi
    .fn()
    .mockRejectedValueOnce(new Error('Provider failure'))
    .mockResolvedValueOnce({ text: 'Recovered', sources: [], memories: [] });
  const runner = new Runner(store, config, execute);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const fail = vi.spyOn(store, 'fail').mockImplementationOnce(() => {
    throw new Error('SQLITE_BUSY');
  });
  store.createTask('First');
  try {
    await expect(runner.tick()).resolves.toBeUndefined();
    expect(fail).toHaveBeenCalledOnce();
    store.createTask('Second');
    await runner.tick();
    expect(execute).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledOnce();
  } finally {
    log.mockRestore();
    store.close();
  }
});
it('aborts work instead of throwing from an ownership timer', async () => {
  const store = new Store(':memory:');
  store.createTask('First');
  const runner = new Runner(
    store,
    config,
    (_claim, _memories, signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), {
          once: true,
        });
      }),
  );
  vi.spyOn(store, 'owns').mockImplementationOnce(() => {
    throw new Error('Database unavailable');
  });
  try {
    await expect(runner.tick()).resolves.toBeUndefined();
    expect(store.tasks()[0].status).toBe('failed');
  } finally {
    store.close();
  }
});
