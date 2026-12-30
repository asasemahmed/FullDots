import type { ReadPiece } from './zip';

export async function readXml(
  read: ReadPiece,
  name: string,
): Promise<Element | undefined> {
  const bytes = await read(name);
  return (
    bytes &&
    new DOMParser().parseFromString(
      new TextDecoder().decode(bytes),
      'application/xml',
    ).documentElement
  );
}

/** Children by name, whatever prefix the program that wrote the file gave its namespace. */
export const kids = (element: Element | undefined, name: string) =>
  [...(element?.children ?? [])].filter((child) => child.localName === name);

export const kid = (element: Element | undefined, name: string) =>
  kids(element, name)[0];

export const attr = (element: Element | undefined, name: string) =>
  [...(element?.attributes ?? [])].find((item) => item.localName === name)
    ?.value;

/** The files and links a piece points at, by id. Paths are made absolute inside the archive. */
export async function readLinks(
  read: ReadPiece,
  folder: string,
  name: string,
): Promise<Map<string, string>> {
  const root = await readXml(read, `${folder}/_rels/${name}.rels`);
  return new Map(
    kids(root, 'Relationship').map((link) => {
      const target = attr(link, 'Target') ?? '';
      return [
        attr(link, 'Id') ?? '',
        attr(link, 'TargetMode') === 'External'
          ? target
          : target.startsWith('/')
            ? target.slice(1)
            : `${folder}/${target}`,
      ];
    }),
  );
}
