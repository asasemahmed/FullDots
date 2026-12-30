// Draws a Mermaid diagram, loaded with the first one. The result is shown as a picture, which cannot
// run anything or ask another server for anything.
import mermaid from 'mermaid';

/** What could load something from outside while the diagram is drawn. */
const REACHES_OUT = /\bimg\s*:|<\s*img|url\s*\(|@import|\bicon\s*:/i;

let count = 0;

export async function drawDiagram(
  source: string,
  dark: boolean,
): Promise<string> {
  if (REACHES_OUT.test(source)) throw new Error('This diagram loads pictures.');
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    theme: dark ? 'dark' : 'neutral',
    htmlLabels: false,
    fontFamily: 'sans-serif',
  });
  const { svg } = await mermaid.render(`diagram-${++count}`, source);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
