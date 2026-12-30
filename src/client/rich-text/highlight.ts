// Colours for code, loaded with the first code block. It uses the engine without WebAssembly: the
// security rules of the page do not allow that.
import { createHighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import { bundledLanguages, bundledLanguagesAlias } from 'shiki/langs';

const highlighter = createHighlighterCore({
  themes: [
    import('shiki/themes/github-light-default.mjs'),
    import('shiki/themes/github-dark-default.mjs'),
  ],
  langs: [],
  engine: createJavaScriptRegexEngine({ forgiving: true }),
});

export interface Token {
  text: string;
  /** `--shiki-light` and `--shiki-dark`; the stylesheet picks one. */
  style: Record<string, string>;
}

/** The lines of the code with their colours; undefined for a language it does not know. */
export async function highlight(
  code: string,
  language: string,
): Promise<Token[][] | undefined> {
  const load =
    bundledLanguages[language as keyof typeof bundledLanguages] ??
    bundledLanguagesAlias[language as keyof typeof bundledLanguagesAlias];
  if (!load) return undefined;
  const shiki = await highlighter;
  await shiki.loadLanguage(load);
  return shiki
    .codeToTokens(code, {
      lang: language,
      themes: { light: 'github-light-default', dark: 'github-dark-default' },
      defaultColor: false,
    })
    .tokens.map((line) =>
      line.map(({ content, htmlStyle }) => ({
        text: content,
        style: htmlStyle ?? {},
      })),
    );
}
