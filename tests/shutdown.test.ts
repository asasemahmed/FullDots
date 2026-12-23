import { afterEach, expect, it, vi } from 'vitest';
import { createShutdown } from '../src/server/shutdown.js';
afterEach(() => vi.useRealTimers());
it('waits for Channels and HTTP shutdown and handles repeated signals once', async () => {
  let finish!: () => void;
  const wait = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const stopRunner = vi.fn(),
    stopPlatform = vi.fn(() => wait),
    closeServer = vi.fn(async () => {}),
    exit = vi.fn(),
    report = vi.fn();
  const shutdown = createShutdown({
    stopRunner,
    stopPlatform,
    closeServer,
    exit,
    report,
  });
  const first = shutdown();
  const second = shutdown();
  expect(first).toBe(second);
  await Promise.resolve();
  expect(exit).not.toHaveBeenCalled();
  finish();
  await first;
  expect(stopRunner).toHaveBeenCalledTimes(1);
  expect(stopPlatform).toHaveBeenCalledTimes(1);
  expect(closeServer).toHaveBeenCalledTimes(1);
  expect(exit).toHaveBeenCalledWith(0);
});
it('closes the databases last, also when something else failed', async () => {
  const steps: string[] = [];
  const shutdown = createShutdown({
    stopRunner: () => void steps.push('runner'),
    stopPlatform: async () => {
      steps.push('platform');
      throw new Error('stuck');
    },
    closeServer: async () => {
      await Promise.resolve();
      steps.push('server');
    },
    closeStores: () => {
      steps.push('stores');
      throw new Error('already closed');
    },
    exit: (code) => void steps.push(`exit ${code}`),
    report: () => {},
  });
  await shutdown();
  expect(steps).toEqual(['runner', 'platform', 'server', 'stores', 'exit 1']);
});
it('bounds a stuck shutdown and reports operation failures without stopping other cleanup', async () => {
  vi.useFakeTimers();
  const exit = vi.fn(),
    report = vi.fn(),
    closeServer = vi.fn(async () => {});
  const shutdown = createShutdown({
    stopRunner: () => {
      throw new Error('secret');
    },
    stopPlatform: () => new Promise(() => {}),
    closeServer,
    exit,
    report,
    timeoutMs: 100,
  });
  const pending = shutdown();
  await vi.advanceTimersByTimeAsync(100);
  await pending;
  expect(closeServer).toHaveBeenCalledTimes(1);
  expect(exit).toHaveBeenCalledWith(1);
  expect(report).toHaveBeenCalledTimes(2);
});
