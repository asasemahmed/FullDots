import { useEffect, useState } from 'react';
import { authHeaders } from '../api';

const attachmentPath = (id: string) => `/attachments/${id}/content`;

/** A stored file's bytes. */
export const fetchAttachment = (id: string) => fetchFile(attachmentPath(id));

/** The bytes at an API path. The request carries the owner token, which a plain address could not. */
async function fetchFile(path: string, signal?: AbortSignal): Promise<Blob> {
  const response = await fetch(`/api${path}`, {
    headers: authHeaders(),
    signal,
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    throw new Error(body.error ?? 'The file could not be loaded.');
  }
  return response.blob();
}

/** An address for showing an image, from its bytes when the page has them; released afterwards. */
export function useImageUrl({
  id,
  path = id && attachmentPath(id),
  data,
}: {
  id?: string;
  /** An API path, for a picture that is not an attachment. */
  path?: string;
  data?: Uint8Array<ArrayBuffer>;
}): { url?: string; failed: boolean } {
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  // Uploading gives a picked file its id; its picture stays the same.
  const source = data ? undefined : path;
  useEffect(() => {
    const controller = new AbortController();
    let made: string | undefined;
    setFailed(false);
    const open = data
      ? Promise.resolve(new Blob([data]))
      : source
        ? fetchFile(source, controller.signal)
        : undefined;
    open
      ?.then((blob) => {
        if (controller.signal.aborted) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      if (made) URL.revokeObjectURL(made);
      setUrl(undefined);
    };
  }, [source, data]);
  return { url, failed };
}
