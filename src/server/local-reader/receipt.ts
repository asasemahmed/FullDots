// What left of the files that only a local model reads: a line for each file, with every answer.
import { ASK_SPACE_FILE } from '../../shared/file-reader.js';
import type { ReceiptLine } from '../../shared/receipt.js';
import type { FinishedCall } from '../receipt/lines.js';

export function stayedLines(calls: readonly FinishedCall[]): ReceiptLine[] {
  const files = new Map<string, string[]>();
  for (const { tool, ok, result } of calls) {
    if (tool !== ASK_SPACE_FILE || !ok) continue;
    const { file, answers } = (result ?? {}) as {
      file?: string;
      answers?: string[];
    };
    if (file && answers)
      files.set(file, [...(files.get(file) ?? []), ...answers]);
  }
  return [...files].map(([file, answers]) => ({
    state: 'stayed',
    text: `Only your local model read “${file}”. The model of this Dot got ${
      answers.length
        ? `${answers.length} short ${answers.length === 1 ? 'answer' : 'answers'}`
        : 'no answer from it'
    }`,
    ...(answers.length ? { details: answers } : {}),
  }));
}
