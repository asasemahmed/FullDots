import { expect, it } from 'vitest';
import { flowHash, parseAppHash, threadHash } from '../src/client/app-hash';

it('parses the inbox, mission, thread and space hashes', () => {
  expect(parseAppHash('#/inbox')).toEqual({ view: 'inbox' });
  expect(parseAppHash('#/mission')).toEqual({ view: 'mission' });
  expect(parseAppHash('#/dots/dot-1/threads/th-9')).toEqual({
    view: 'thread',
    dotId: 'dot-1',
    threadId: 'th-9',
  });
  expect(threadHash('a b', 'c/d')).toBe('#/dots/a%20b/threads/c%2Fd');
  expect(parseAppHash('#/dots/a%20b/threads/c%2Fd')).toEqual({
    view: 'thread',
    dotId: 'a b',
    threadId: 'c/d',
  });
  expect(parseAppHash('#/spaces/s1')).toEqual({
    view: 'space',
    spaceId: 's1',
    pageId: undefined,
  });
  expect(parseAppHash('#/spaces/s1/pages/p2')).toEqual({
    view: 'space',
    spaceId: 's1',
    pageId: 'p2',
  });
});

it('keeps #/approvals as an alias that opens the inbox on its Approvals section', () => {
  expect(parseAppHash('#/approvals')).toEqual({
    view: 'inbox',
    section: 'approvals',
  });
});

it('opens one task in Flows', () => {
  expect(parseAppHash(flowHash('task 1'))).toEqual({
    view: 'tasks',
    taskId: 'task 1',
  });
  expect(parseAppHash('#/flows')).toEqual({ view: 'tasks' });
});

it('ignores unknown or malformed hashes', () => {
  for (const hash of [
    '',
    '#',
    '#/',
    '#/approvals/extra',
    '#/inbox/',
    '#/inbox/questions/x',
    '#/mission/1',
    '#/flows/',
    '#/flows/a/b',
    '#/flows/%E0%A4%A',
    '#/dots/d1',
    '#/dots/d1/threads',
    '#/dots/d1/threads/t1/more',
    '#/dots/%E0%A4%A/threads/t1',
    '#/other',
  ])
    expect(parseAppHash(hash), hash).toBeUndefined();
});

it('parses a file link and ignores unknown space sub-paths', () => {
  expect(parseAppHash('#/spaces/s1/files/f9')).toEqual({
    view: 'space',
    spaceId: 's1',
    fileId: 'f9',
  });
  expect(parseAppHash('#/spaces/s1/other/x')).toBeUndefined();
});
