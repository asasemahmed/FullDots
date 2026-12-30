// Puts a backup made with `npm run backup` back in place. Stop FullDots first.
//
//   npm run restore -- backups/fulldots-<time>.sqlite
//
// SQLite keeps recent changes in a -wal file beside the database. Copying a backup over the database
// alone leaves that file, and SQLite would write the newer changes into the restored copy. This moves
// the current files aside instead, so the result is exactly the backup and nothing is lost.
import { DatabaseSync } from 'node:sqlite';
import { copyFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const fail = (message) => {
  console.error(message);
  process.exit(1);
};
if (!process.argv[2])
  fail('Name the backup: npm run restore -- backups/fulldots-<time>.sqlite');
const backup = resolve(process.argv[2]);
const database = resolve(process.env.DATABASE_PATH ?? 'data/opendots.sqlite');
if (!existsSync(backup)) fail(`No backup at ${backup}.`);
if (backup === database) fail('The backup is the database itself.');

try {
  const copy = new DatabaseSync(backup, { readOnly: true });
  try {
    copy.prepare('SELECT count(*) FROM dots').get();
    const check = copy.prepare('PRAGMA quick_check(1)').get();
    if (Object.values(check)[0] !== 'ok') throw new Error('damaged');
  } finally {
    copy.close();
  }
} catch {
  fail(`${backup} is not a readable FullDots database. Nothing was changed.`);
}

if (existsSync(database)) {
  try {
    const current = new DatabaseSync(database);
    try {
      // Leaving WAL mode needs the database for itself, so this fails while FullDots runs. It also
      // writes the -wal file back, which makes the copy that is set aside complete.
      current.exec('PRAGMA journal_mode=DELETE');
    } finally {
      current.close();
    }
  } catch (error) {
    if (/locked|busy/i.test(String(error)))
      fail('FullDots is still running. Stop it, then restore again.');
    console.warn(
      'The current database cannot be read. Its files are set aside as they are.',
    );
  }
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').replace('Z', '');
const aside = `.before-restore-${stamp}`;
mkdirSync(dirname(database), { recursive: true });
for (const file of [database, `${database}-wal`, `${database}-shm`])
  if (existsSync(file)) {
    // SQLite finds these files by name, so the suffix goes before -wal and -shm.
    const moved = file.replace(database, `${database}${aside}`);
    renameSync(file, moved);
    if (file === database) console.log(`Your current data is kept: ${moved}`);
  }
copyFileSync(backup, database);
console.log(`Restored: ${database}`);

const key = join(dirname(database), 'connector.key');
const keyCopy = join(
  dirname(backup),
  basename(backup).replace(/^fulldots-(.+)\.sqlite$/, 'connector-$1.key'),
);
if (process.env.CONNECTOR_SECRET_KEY)
  console.log(
    'Stored keys use CONNECTOR_SECRET_KEY: set the value this backup was made with.',
  );
else if (keyCopy !== backup && existsSync(keyCopy)) {
  if (existsSync(key)) copyFileSync(key, `${key}${aside}`);
  copyFileSync(keyCopy, key);
  console.log(`Encryption key restored: ${key}`);
} else
  console.warn(
    `No encryption key was found beside the backup. Saved model keys and sign-ins work only if ${key} is the key this backup was made with.`,
  );
