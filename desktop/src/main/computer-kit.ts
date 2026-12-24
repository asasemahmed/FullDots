// What the guided Docker setup for Dot computers needs beside the server: the folder with
// the compose file and the build files it names. A self-hosted checkout has it; the desktop app keeps a
// copy in the data folder, which is where the server runs and where `.env` (with the tokens the setup
// writes) already lives.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const COMPOSE_FILE = 'deployment/computers/compose.yml';
const BUILD_FILES = path.join('deployment', 'computers');

/**
 * The images are built with the data folder as their context. Only the build files may be sent to
 * Docker: never the database, the key or `.env`.
 */
export const DOCKERIGNORE = `# Written by FullDots Desktop on every start. Do not edit.
# Building a Dot's computer sends only deployment/ to Docker, never your data.
*
!deployment
`;

/** Copies the kit into the data folder. Returns whether there was one to copy. */
export function syncComputerKit(kit: string, home: string): boolean {
  if (!existsSync(path.join(kit, COMPOSE_FILE))) return false;
  mkdirSync(home, { recursive: true });
  // Overwritten each start, so an updated app brings its own versions of these files.
  cpSync(path.join(kit, BUILD_FILES), path.join(home, BUILD_FILES), {
    recursive: true,
    force: true,
  });
  writeFileSync(path.join(home, '.dockerignore'), DOCKERIGNORE);
  return true;
}
