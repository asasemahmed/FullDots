// A Word document as a page: headings, text, lists, tables, links and pictures. Everything becomes
// React elements, so nothing in the file is ever treated as HTML.
import type { CSSProperties, ReactNode } from 'react';
import { toBase64 } from '../space-files-api';
import { attr, kid, kids, readLinks, readXml } from './xml';
import { openZip } from './zip';

const PICTURES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
};
const LIST_INDENT = 24;

const isOn = (properties: Element | undefined, name: string) => {
  const element = kid(properties, name);
  return (
    !!element &&
    !['0', 'false', 'none', 'off'].includes(attr(element, 'val') ?? '')
  );
};

function counterText(count: number, format: string): string {
  if (format === 'lowerLetter' || format === 'upperLetter') {
    const letter = String.fromCharCode(97 + ((count - 1) % 26));
    return format === 'upperLetter' ? letter.toUpperCase() : letter;
  }
  return String(count);
}

export async function readWord(
  bytes: Uint8Array<ArrayBuffer>,
): Promise<ReactNode> {
  const read = openZip(bytes);
  const [root, links, styleRoot, listRoot] = await Promise.all([
    readXml(read, 'word/document.xml'),
    readLinks(read, 'word', 'document.xml'),
    readXml(read, 'word/styles.xml'),
    readXml(read, 'word/numbering.xml'),
  ]);
  const body = kid(root, 'body');
  if (!body) throw new Error('This is not a Word document.');

  // The id of a heading style is translated in other languages; its name is not.
  const headings = new Map<string, number>();
  // A list may be set on the paragraph or, as "List Bullet" does, on its style.
  const styleLists = new Map<string, Element>();
  for (const style of kids(styleRoot, 'style')) {
    const name = attr(kid(style, 'name'), 'val') ?? '';
    const level = /^title$/i.test(name)
      ? 1
      : Number(/^heading ([1-6])$/i.exec(name)?.[1]);
    const id = attr(style, 'styleId') ?? '';
    if (level) headings.set(id, level);
    const list = kid(kid(style, 'pPr'), 'numPr');
    if (list) styleLists.set(id, list);
  }
  const kinds = new Map(
    kids(listRoot, 'abstractNum').map((list) => [
      attr(list, 'abstractNumId'),
      kids(list, 'lvl').map(
        (level) => attr(kid(level, 'numFmt'), 'val') ?? 'bullet',
      ),
    ]),
  );
  const lists = new Map(
    kids(listRoot, 'num').map((list) => [
      attr(list, 'numId'),
      kinds.get(attr(kid(list, 'abstractNumId'), 'val')) ?? [],
    ]),
  );
  const counts = new Map<string, number[]>();
  const marker = (list: string, level: number) => {
    const format = lists.get(list)?.[level] ?? 'bullet';
    const count = counts.get(list) ?? [];
    count.length = level + 1;
    count[level] = (count[level] ?? 0) + 1;
    counts.set(list, count);
    return format === 'bullet' ? '•' : `${counterText(count[level], format)}.`;
  };

  const pictures = new Map<string, string>();
  for (const [id, path] of links) {
    const type = PICTURES[path.split('.').at(-1)!.toLowerCase()];
    const data = type && (await read(path));
    if (data) pictures.set(id, `data:${type};base64,${toBase64(data)}`);
  }

  const run = (element: Element, key: number): ReactNode => {
    const properties = kid(element, 'rPr');
    if (isOn(properties, 'vanish')) return null;
    const content = [...element.children].map((child, index): ReactNode => {
      switch (child.localName) {
        case 't':
          return child.textContent;
        case 'tab':
          return '\t';
        case 'br':
        case 'cr':
          return <br key={index} />;
        case 'noBreakHyphen':
          return '-';
        case 'drawing': {
          const blip = child.getElementsByTagNameNS('*', 'blip')[0];
          const source = pictures.get(attr(blip, 'embed') ?? '');
          const about = child.getElementsByTagNameNS('*', 'docPr')[0];
          return source ? (
            <img key={index} src={source} alt={attr(about, 'descr') ?? ''} />
          ) : null;
        }
        default:
          return null;
      }
    });
    let node: ReactNode = content;
    if (isOn(properties, 'b')) node = <strong>{node}</strong>;
    if (isOn(properties, 'i')) node = <em>{node}</em>;
    if (isOn(properties, 'u')) node = <u>{node}</u>;
    if (isOn(properties, 'strike')) node = <s>{node}</s>;
    const raised = attr(kid(properties, 'vertAlign'), 'val');
    if (raised === 'superscript') node = <sup>{node}</sup>;
    if (raised === 'subscript') node = <sub>{node}</sub>;
    return <span key={key}>{node}</span>;
  };
  const inline = (parent: Element): ReactNode[] =>
    [...parent.children].map((child, index) => {
      switch (child.localName) {
        case 'r':
          return run(child, index);
        case 'hyperlink': {
          const href = links.get(attr(child, 'id') ?? '') ?? '';
          return /^(https?:|mailto:)/i.test(href) ? (
            <a key={index} href={href} target="_blank" rel="noreferrer">
              {inline(child)}
            </a>
          ) : (
            <span key={index}>{inline(child)}</span>
          );
        }
        case 'ins':
        case 'smartTag':
        case 'sdt':
          return (
            <span key={index}>{inline(kid(child, 'sdtContent') ?? child)}</span>
          );
        default:
          return null;
      }
    });
  const paragraph = (element: Element, key: number): ReactNode => {
    const properties = kid(element, 'pPr');
    const align = attr(kid(properties, 'jc'), 'val');
    const style: CSSProperties = {
      ...(align === 'center' || align === 'right' ? { textAlign: align } : {}),
    };
    const styleId = attr(kid(properties, 'pStyle'), 'val') ?? '';
    const level = headings.get(styleId);
    if (level) {
      const Heading = `h${level}` as 'h1';
      return (
        <Heading key={key} style={style}>
          {inline(element)}
        </Heading>
      );
    }
    const numbering = kid(properties, 'numPr') ?? styleLists.get(styleId);
    const list = attr(kid(numbering, 'numId'), 'val');
    if (!list || list === '0')
      return (
        <p key={key} style={style}>
          {inline(element)}
        </p>
      );
    const depth = Number(attr(kid(numbering, 'ilvl'), 'val') ?? 0);
    return (
      <p
        key={key}
        className="word-item"
        style={{ ...style, marginLeft: depth * LIST_INDENT }}
      >
        <span className="word-marker">{marker(list, depth)}</span>
        <span>{inline(element)}</span>
      </p>
    );
  };
  const blocks = (parent: Element): ReactNode[] =>
    [...parent.children].map((child, index) => {
      switch (child.localName) {
        case 'p':
          return paragraph(child, index);
        case 'sdt': {
          const content = kid(child, 'sdtContent');
          return content && <div key={index}>{blocks(content)}</div>;
        }
        case 'tbl':
          return (
            <div key={index} className="word-table">
              <table>
                <tbody>
                  {kids(child, 'tr').map((row, line) => (
                    <tr key={line}>
                      {kids(row, 'tc').map((cell, column) => (
                        <td
                          key={column}
                          colSpan={
                            Number(
                              attr(kid(kid(cell, 'tcPr'), 'gridSpan'), 'val'),
                            ) || undefined
                          }
                        >
                          {blocks(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        default:
          return null;
      }
    });
  return blocks(body);
}
