import type { DatabaseSync } from 'node:sqlite';

/** For the end of a condition: `dotId ${NOT_DELETED}`. */
export const NOT_DELETED =
  'NOT IN (SELECT id FROM dots WHERE deletedAt IS NOT NULL)';

/** The same for a store that is also used on a database without the table of the Dots. */
export const notDeletedIn = (db: DatabaseSync) =>
  db.prepare("SELECT 1 FROM sqlite_master WHERE name='dots'").get()
    ? NOT_DELETED
    : 'IS NOT NULL';
