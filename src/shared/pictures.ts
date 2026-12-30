/** The tool that finds pictures on the web. */
export const SEARCH_IMAGES = 'search_images';

/** A picture a search found. Its small version is served by FullDots, at /api/pictures/<id>. */
export interface FoundPicture {
  id: string;
  title: string;
  /** The web page the picture is on. */
  url: string;
}

/** The only ids FullDots loads a picture for: names on one fixed host, never an address. */
export const PICTURE_ID = /^OIP\.[\w.-]{10,80}$/;
