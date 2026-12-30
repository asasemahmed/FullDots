// The company logos in src/client/brands/logos. They go into the page as they are, so a file here is
// code: nothing in it may run or load anything.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BrandLogo, LOGOS, logo } from '../src/client/brands/BrandLogo';
import { connectorMark } from '../src/client/connector-logos';
import { modelMaker, modelMark } from '../src/client/model-logos';
import { connectorPresets } from '../src/shared/connector-presets';
import { modelPresets } from '../src/shared/model-presets';

const client = join(__dirname, '..', 'src', 'client');
const read = (path: string) => readFileSync(join(client, path), 'utf8');

/** Contrast of two colours, by WCAG 2. */
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, blue] = [1, 3, 5].map((at) => {
      const value = parseInt(hex.slice(at, at + 2), 16) / 255;
      return value <= 0.03928
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * blue!;
  };
  const [high, low] = [light(a), light(b)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
}

describe('company logos', () => {
  it.each(Object.entries(LOGOS))('%s is a small, plain drawing', (_, svg) => {
    expect(svg).toMatch(
      /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[\d. ]+"/,
    );
    const tags = new Set([...svg.matchAll(/<([a-zA-Z]+)/g)].map((m) => m[1]));
    for (const tag of tags)
      expect([
        'svg',
        'g',
        'path',
        'ellipse',
        'defs',
        'linearGradient',
        'stop',
      ]).toContain(tag);
    expect(svg).not.toMatch(/\son[a-z]+=|href|style=|url\((?!#)/i);
    expect(svg.length).toBeLessThan(4_000);
  });

  it('has a file for every mark, and a use for every file', () => {
    const marks = [
      ...modelPresets.map((preset) => modelMark(preset.id)),
      ...connectorPresets.map((preset) => connectorMark(preset.id)),
      connectorMark(),
    ];
    const used = new Set(
      marks.flatMap((mark) => (mark.kind === 'logo' ? [mark.brand] : [])),
    );
    for (const brand of used) expect(LOGOS).toHaveProperty([brand]);
    // The others stand for the maker of a model, a service without a preset, or a channel.
    const others = Object.keys(LOGOS).filter((brand) => !used.has(brand));
    const makers = [
      'claude',
      'gemma',
      'llama',
      'kimi',
      'glm',
      'qwen',
      'minimax',
      'nemotron',
      'phi-4',
      'command-r',
      'sonar',
    ].map((model) => modelMaker(model));
    for (const brand of others)
      expect([
        ...makers,
        ...[connectorMark(null, brand)].map((m) =>
          m.kind === 'logo' ? m.brand : '',
        ),
        'telegram',
      ]).toContain(brand);
  });

  it.each(['light', 'dark'])(
    'can be seen on its tile in the %s theme',
    (theme) => {
      const [lightTokens, darkTokens] = read('tokens.css').split(
        "\n[data-theme='dark'] {",
      );
      const tokens = theme === 'dark' ? darkTokens! : lightTokens!;
      const token = (name: string) =>
        tokens.match(new RegExp(`${name}: (#[0-9a-f]{6});`))![1]!;
      const tile = token('--logo-tile');
      const rules = [
        ...read('brands/brands.css').matchAll(
          /((?:\[data-theme='dark'\] \[data-brand='[a-z-]+'\],?\s*)+)\{([^}]+)\}/g,
        ),
      ];
      const faint = Object.entries(LOGOS).filter(([brand, svg]) => {
        const own = rules.find(([, names]) =>
          names!.includes(`'${brand}'`),
        )?.[2];
        const colours = [
          ...svg.matchAll(/(?:fill|stroke|stop-color)="([^"]+)"/g),
        ].flatMap(([, colour]) => {
          if (colour === 'currentColor') return [token('--text')];
          const [, name, usual] =
            colour!.match(/^var\((--[a-z-]+),(#[0-9a-f]{6})\)$/i) ?? [];
          if (name)
            return [
              (theme === 'dark' &&
                own?.match(new RegExp(`${name}: (#[0-9a-f]{6})`))?.[1]) ||
                usual!,
            ];
          return /^#[0-9a-f]{6}$/i.test(colour!) ? [colour!] : [];
        });
        // Its strongest colour counts. Some brands are pale on white, and drawn so by their owners.
        return (
          Math.max(...colours.map((colour) => contrast(colour, tile))) <
          (theme === 'dark' ? 3 : 1.7)
        );
      });
      expect(faint.map(([brand]) => brand)).toEqual([]);
    },
  );

  it('gives every copy of a gradient its own id', () => {
    // Hiding one copy would leave the others without their colours.
    const html = renderToStaticMarkup(
      <>
        <BrandLogo mark={logo('gemini')} />
        <BrandLogo mark={logo('gemini')} plain size={18} />
      </>,
    );
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]!);
    expect(ids.length).toBeGreaterThan(2);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(html).toContain(`url(#${id})`);
  });
});
