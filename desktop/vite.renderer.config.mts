import { defineConfig } from 'vite';

// The renderer here is only the boot screen (index.html). The app itself is the web client, built
// by the repository root and served by the bundled server.
// https://vitejs.dev/config
export default defineConfig({
  // The boot screen draws the web app's own loader, from ../src/client.
  server: { fs: { allow: ['..'] } },
});
