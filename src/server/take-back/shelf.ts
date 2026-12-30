// How a page or a file is copied and put back. Pages and SpaceFiles each know how for their own table.

/** A page or a file as it was at one moment. */
export interface Snapshot {
  name: string;
  parentId: string | null;
  /** What else its row holds, for the case that it has to be made again. */
  rest: Record<string, string | number | null>;
  data: Uint8Array;
}

export interface Shelf {
  snapshot(spaceId: string, id: string): Snapshot | undefined;
  /** The same for the same name, place and content; empty when there is no such thing. */
  stamp(spaceId: string, id: string): string;
  /** Makes it as it was, or removes it. The caller has a transaction open. */
  putBack(spaceId: string, id: string, to: Snapshot | null): void;
}
