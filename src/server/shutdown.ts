export function createShutdown(options: {
  stopRunner: () => void;
  stopPlatform: () => Promise<void>;
  closeServer: () => Promise<void>;
  /** Closes the databases, so SQLite writes its -wal file back. Runs last, right before the exit. */
  closeStores?: () => void;
  exit: (code: number) => void;
  report: (operation: string, error: unknown) => void;
  timeoutMs?: number;
}) {
  let pending: Promise<void> | undefined;
  return () =>
    (pending ??= (async () => {
      let failed = false;
      const report = (operation: string, error: unknown) => {
        failed = true;
        options.report(operation, error);
      };
      try {
        options.stopRunner();
      } catch (error) {
        report('Stopping scheduler failed', error);
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          report('Shutdown deadline exceeded', new Error('Timeout'));
          resolve();
        }, options.timeoutMs ?? 8000);
      });
      const settle = async (operation: string, action: () => Promise<void>) => {
        try {
          await action();
        } catch (error) {
          report(operation, error);
        }
      };
      await Promise.race([
        Promise.all([
          settle('Stopping Channels failed', options.stopPlatform),
          settle('Closing HTTP server failed', options.closeServer),
        ]),
        deadline,
      ]);
      clearTimeout(timer);
      try {
        options.closeStores?.();
      } catch (error) {
        report('Closing the database failed', error);
      }
      options.exit(failed ? 1 : 0);
    })());
}
