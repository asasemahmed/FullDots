import { act, create } from 'react-test-renderer';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Markdown } from '../src/client/Markdown';
import { drawDiagram } from '../src/client/rich-text/diagram';
import { highlight } from '../src/client/rich-text/highlight';
import { hasMath, mathText } from '../src/client/rich-text/math-text';

afterEach(() => vi.unstubAllGlobals());
const html = (content: string) =>
  renderToStaticMarkup(<Markdown content={content} />);

describe('formulas', () => {
  it('knows the ways models write them', () => {
    expect(mathText('So \\(a^2\\) is')).toBe('So $$a^2$$ is');
    expect(mathText('So $a^2$ is')).toBe('So $$a^2$$ is');
    expect(mathText('\\[ x = 1 \\]')).toBe('\n$$\nx = 1\n$$\n');
    expect(mathText('$$\ny\n$$')).toBe('$$\ny\n$$');
  });

  it.each([
    'It costs $5 or $10.',
    'Set $HOME and $PATH_X first.',
    '`\\(a\\)` stays',
    '```sh\necho $A_B$\n\\[ -f x \\]\n```',
    '```\nstill written \\(a\\)',
  ])('leaves %j alone', (text) => {
    expect(mathText(text)).toBe(text);
    expect(hasMath(text)).toBe(false);
  });

  it('are drawn once their part is loaded', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    let view!: ReturnType<typeof create>;
    await act(async () => {
      view = create(<Markdown content="So \(a^2\) is" />);
    });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(JSON.stringify(view.toJSON())).toContain('katex');
    }, 20_000);
    view.unmount();
  });
});

describe('the text of a Dot', () => {
  it('runs in the direction of its own letters, and code from the left', () => {
    const page = html('مرحبا\n\n- واحد\n\n```js\nlet a\n```');
    expect(page).toContain('<p dir="auto">مرحبا</p>');
    expect(page).toContain('<ul dir="rtl">');
    expect(html('> 1. مرحبا\n\n- one')).toMatch(
      /<blockquote dir="rtl">[\s\S]*<ul dir="ltr">/,
    );
    expect(page).toContain('class="code-block" dir="ltr"');
  });

  it('shows code with its language and a copy button, and never as HTML', () => {
    const page = html('```html\n<script>a</script>\n```');
    expect(page).toContain('<span>html</span>');
    expect(page).toContain('Copy');
    expect(page).toContain('&lt;script&gt;a&lt;/script&gt;');
  });

  it('links to a picture without a description and does not load it', () => {
    const page = html('![](https://example.com/a.png)');
    expect(page).toContain('href="https://example.com/a.png"');
    expect(page).not.toContain('<img');
  });

  it('does not link a footnote to a page that is not there', () => {
    expect(html('A[^1]\n\n[^1]: Note')).not.toContain('href="#');
  });
});

it('colours code it knows and leaves the rest', async () => {
  const lines = await highlight('const a = 1;\nlet b', 'ts');
  expect(lines).toHaveLength(2);
  expect(lines![0]!.map(({ text }) => text).join('')).toBe('const a = 1;');
  expect(lines![0]![0]!.style).toHaveProperty('--shiki-dark');
  expect(await highlight('x', 'no-such-language')).toBeUndefined();
});

it.each([
  'flowchart TD\nA@{ img: "https://example.com/a.png" }',
  "%%{init: {'themeCSS': '@import \"https://example.com\"'}}%%\nflowchart TD\nA",
  'flowchart TD\nstyle A fill:url(https://example.com)',
  'flowchart TD\nA["<img src=https://example.com/a>"]',
])('does not draw a diagram that asks another server', async (source) => {
  await expect(drawDiagram(source, true)).rejects.toThrow('loads pictures');
});
