import { afterEach, expect, it, vi } from 'vitest';
import { skillFileUrl, skillFromLink } from '../src/server/skills/from-link';

afterEach(() => vi.unstubAllGlobals());
const raw = 'https://raw.githubusercontent.com';

it('knows where the file of a link is', () => {
  const at = (link: string) => skillFileUrl(link).replace(raw, '');
  expect(at('https://github.com/a/b/blob/main/x/notes.md')).toBe(
    '/a/b/main/x/notes.md',
  );
  expect(at('https://github.com/a/b/tree/main/skills/notes/')).toBe(
    '/a/b/main/skills/notes/SKILL.md',
  );
  expect(at(' https://www.github.com/a/b.git ')).toBe('/a/b/HEAD/SKILL.md');
  expect(at(`${raw}/a/b/v1/SKILL.md?x=1`)).toBe('/a/b/v1/SKILL.md');
});

it.each([
  'notes',
  'http://github.com/a/b',
  'https://github.com/a',
  'https://github.com/a/b/issues/1',
  'https://github.com/a/b/blob/main/run.sh',
  'https://github.com.example.com/a/b',
  'https://github.com:8443/a/b',
  'http://127.0.0.1/a/b/blob/main/x.md',
])('does not get %s', async (link) => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  await expect(skillFromLink(link)).rejects.toThrow('on github.com');
  expect(fetch).not.toHaveBeenCalled();
});

it('gives the skill to read, without hidden signs, and says what is wrong', async () => {
  const answer = (body: string, status = 200) =>
    vi.stubGlobal('fetch', async () => new Response(body, { status }));
  const link = 'https://github.com/a/b';
  answer('---\nname: notes\ndescription: When asked.\n---\nWri\u{E0041}te.');
  expect(await skillFromLink(link)).toEqual({
    name: 'notes',
    description: 'When asked.',
    text: 'Write.',
  });
  answer('', 404);
  await expect(skillFromLink(link)).rejects.toThrow('no such file');
  answer('x'.repeat(20_001));
  await expect(skillFromLink(link)).rejects.toThrow('at most 20,000');
});
