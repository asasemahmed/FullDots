import { useEffect, useState } from 'react';
import { authHeaders } from '../api';

/** A stored file's bytes. The request carries the owner token, which a plain address could not. */
export async function fetchAttachment(
  id: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const response = await fetch(`/api/attachments/${id}/content`, {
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
  data,
}: {
  id?: string;
  data?: Uint8Array<ArrayBuffer>;
}): { url?: string; failed: boolean } {
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  // Uploading gives a picked file its id; its picture stays the same.
  const source = data ? undefined : id;
  useEffect(() => {
    const controller = new AbortController();
    let made: string | undefined;
    setFailed(false);
    const open = data
      ? Promise.resolve(new Blob([data]))
      : source
        ? fetchAttachment(source, controller.signal)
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
