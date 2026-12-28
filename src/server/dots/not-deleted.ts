/** For the end of a condition: `dotId ${NOT_DELETED}`. */
export const NOT_DELETED =
  'NOT IN (SELECT id FROM dots WHERE deletedAt IS NOT NULL)';
