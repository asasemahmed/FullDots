// The built web client: its files, and index.html for every address that is a page of the app.
import { Hono, type Context } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';
import { join, relative, sep } from 'node:path';

export function clientFiles(root: string) {
  // The names under assets/ hold a hash of the contents, so such a file never changes. Every other
  // file keeps its name from version to version: without "no-cache" a browser may go on using its
  // copy for hours, and show the version before an update.
  const onFound = (file: string, c: Context) =>
    c.header(
      'Cache-Control',
      relative(root, file).startsWith(`assets${sep}`)
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    );
  return new Hono()
    .use('/*', serveStatic({ root, onFound }))
    .get('*', serveStatic({ path: join(root, 'index.html'), onFound }));
}
