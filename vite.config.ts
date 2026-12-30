import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({
  // The page (index.html) and its static files (public/) live with the client code.
  root: 'src/client',
  envDir: '../..',
  plugins: [react()],
  build: {
    outDir: '../../dist/client',
    emptyOutDir: true,
    // The security rules of the page do not load a font that is written into the stylesheet.
    assetsInlineLimit: (file) =>
      /\.(woff2?|ttf)$/.test(file) ? false : undefined,
  },
  server: {
    strictPort: true,
    host: '127.0.0.1',
    proxy: { '/api/': { target: 'http://127.0.0.1:4310', ws: true } },
  },
  test: {
    // The tests cover the whole repository, not only the client.
    root: import.meta.dirname,
    // File writes are slow on Windows CI runners: the on-disk SQLite tests take 0.3 s elsewhere and
    // have passed 5 s there. Other platforms keep the default, so a real hang still fails fast.
    testTimeout: process.platform === 'win32' ? 30_000 : 5_000,
    // The app turns CopilotKit's usage reports off in src/server/privacy.ts, which most tests do not
    // import. Without this they would send reports, and count them as calls of the app.
    env: { COPILOTKIT_TELEMETRY_DISABLED: 'true', DO_NOT_TRACK: '1' },
  },
});
