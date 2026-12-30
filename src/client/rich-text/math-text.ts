// Formulas as models write them, in the one form the Markdown reader takes: $$…$$.

/** Code stays as it is; then \[…\], \(…\), and $…$ when it can only be a formula. */
const PARTS =
  /(^[ \t]*(`{3,}|~{3,})[\s\S]*?(?:^[ \t]*\2[ \t]*$|$(?![\s\S]))|`[^`\n]*`|\$\$[\s\S]*?\$\$)|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?=[^\s$])([^$\n]*[\\^_=][^$\n]*)(?<!\s)\$(?!\d)/gm;

export const mathText = (text: string): string =>
  text.replace(
    PARTS,
    (
      all: string,
      kept: string | undefined,
      _fence: string | undefined,
      block: string | undefined,
      inline: string | undefined,
      dollars: string | undefined,
    ) => {
      if (kept !== undefined) return kept;
      if (block !== undefined) return `\n$$\n${block.trim()}\n$$\n`;
      const formula = (inline ?? dollars)?.trim();
      return formula ? `$$${formula}$$` : all;
    },
  );

/** Whether a text can hold a formula: only then is the part that draws them loaded. */
export const hasMath = (text: string): boolean =>
  /\$\$[\s\S]+?\$\$/.test(mathText(text));
