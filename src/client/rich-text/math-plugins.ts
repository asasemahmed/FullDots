// Loaded with the first formula of a chat.
import rehypeKatex from 'rehype-katex';
import remarkMath from 'remark-math';
import type { Options } from 'react-markdown';
import 'katex/dist/katex.min.css';

export const mathRemark: NonNullable<Options['remarkPlugins']> = [
  // A single dollar is mostly a price.
  [remarkMath, { singleDollarTextMath: false }],
];
export const mathRehype: NonNullable<Options['rehypePlugins']> = [
  [rehypeKatex, { errorColor: 'currentColor' }],
];
