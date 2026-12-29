// Files and pages are noted as outside text for every Dot, and only a Dot with Full access asks because of
// them. The notes for the owner say no more about the others than before.
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { RoleAuthor } from '../src/client/dots/RoleAuthor';
import { TaskText } from '../src/client/flows/TaskText';
import {
  sourceText,
  thatCount,
  type OutsideSource,
} from '../src/shared/outside-text';
import type { Dot, ListedTask } from '../src/shared/types';

const FILE: OutsideSource = { kind: 'file', name: 'cv.txt' };
const PAGE: OutsideSource = { kind: 'page', name: 'Mail notes' };
const SITE: OutsideSource = { kind: 'website', name: 'a.com' };

const role = (wroteAfter: OutsideSource[], fullAccess: boolean) =>
  renderToStaticMarkup(
    <RoleAuthor
      dot={{ id: 'd1', roleBy: 'd2', wroteAfter, fullAccess } as Dot}
      dots={[{ id: 'd2', name: 'Chief' }]}
    />,
  );
const task = (wroteAfter: OutsideSource[], fullAccess: boolean) =>
  renderToStaticMarkup(
    <TaskText
      task={
        { id: 't', kind: 'repeat', prompt: 'Look.', wroteAfter } as ListedTask
      }
      madeBy="Chief"
      fullAccess={fullAccess}
      busy={false}
      change={async () => true}
    />,
  );

it('count with Full access only', () => {
  expect(thatCount([FILE, SITE, PAGE], false)).toEqual([SITE]);
  expect(thatCount([FILE, SITE, PAGE], true)).toEqual([FILE, SITE, PAGE]);
  expect(sourceText(PAGE)).toBe('the page “Mail notes”');
});

it.each([
  ['a role', role, 'Chief wrote this role.'],
  ['a task', task, 'Chief wrote this text.'],
])('are named beside %s with Full access only', (_, show, plain) => {
  expect(show([FILE, PAGE], true)).toContain('cv.txt');
  const without = show([FILE, PAGE], false);
  expect(without).not.toContain('cv.txt');
  expect(without).toContain(plain);
  expect(without).toContain('I have read it, keep it');
  expect(show([FILE, SITE], false)).toContain('a.com');
});
