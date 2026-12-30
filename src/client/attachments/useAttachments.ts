// The files waiting in a message box: checked as they are picked, kept in the page, and uploaded to
// the conversation when the message is sent (a new chat has no conversation before that).
import { useRef, useState } from 'react';
import {
  MAX_ATTACHED_IMAGE_BYTES,
  MAX_ATTACHMENTS,
  MAX_MESSAGE_TEXT_BYTES,
  AttachmentError,
  checkAttachment,
  type AttachmentKind,
  type AttachmentMarker,
  type ChatAttachment,
} from '../../shared/attachments';
import { api } from '../api';
import { toBase64 } from '../space-files-api';

export interface ComposerFile {
  key: string;
  name: string;
  kind: AttachmentKind;
  size?: number;
  /** The bytes of a file picked in this page. */
  data?: Uint8Array<ArrayBuffer>;
  /** Set once the server stores the file with the conversation. */
  id?: string;
}

/** Files a stored message already has, back in a message box (edit and resend, a failed turn). */
export function storedFiles(
  files: readonly AttachmentMarker[],
): ComposerFile[] {
  return files.map(({ id, name, kind }) => ({ key: id, id, name, kind }));
}

export interface ComposerAttachments {
  files: readonly ComposerFile[];
  error: string;
  uploading: boolean;
  add(picked: readonly File[]): Promise<void>;
  remove(key: string): void;
  set(files: readonly ComposerFile[]): void;
  /** Stores the files with a conversation; undefined when one was refused (`error` says why). */
  upload(threadId: string): Promise<{ id: string; name: string }[] | undefined>;
}

export function useAttachments({
  dotId,
  initial = [],
  onChange,
}: {
  /** The Dot that answers: whether it can see images decides if one may be attached. */
  dotId: string | undefined;
  initial?: readonly ComposerFile[];
  onChange?(files: readonly ComposerFile[]): void;
}): ComposerAttachments {
  const [files, show] = useState(initial);
  // Reading files takes time, and more can be added or removed meanwhile.
  const current = useRef(files);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const set = (next: readonly ComposerFile[]) => {
    current.current = next;
    show(next);
    onChange?.(next);
  };

  const read = async (file: File): Promise<ComposerFile> => {
    let data: Uint8Array<ArrayBuffer>;
    try {
      // One byte more than allowed is enough to refuse a huge file without loading it.
      data = new Uint8Array(
        await file.slice(0, MAX_ATTACHED_IMAGE_BYTES + 1).arrayBuffer(),
      );
    } catch {
      throw new AttachmentError(`${file.name} could not be read.`);
    }
    const { name, kind } = checkAttachment(file.name, data);
    if (kind === 'image' && dotId) {
      const support = await api<{ images: boolean; reason?: string }>(
        `/dots/${dotId}/image-input`,
      ).catch(() => undefined);
      // Without an answer the upload decides.
      if (support && !support.images)
        throw new AttachmentError(
          support.reason ?? 'This Dot cannot see images.',
        );
    }
    return { key: crypto.randomUUID(), name, kind, size: data.length, data };
  };

  const add = async (picked: readonly File[]) => {
    setError('');
    const problems = new Set<string>();
    for (const item of picked) {
      try {
        const full = () => {
          if (current.current.length >= MAX_ATTACHMENTS)
            throw new AttachmentError(
              `A message can have at most ${MAX_ATTACHMENTS} files.`,
            );
        };
        full();
        const file = await read(item);
        full();
        const text = [...current.current, file].reduce(
          (total, { kind, size = 0 }) => total + (kind === 'text' ? size : 0),
          0,
        );
        if (file.kind === 'text' && text > MAX_MESSAGE_TEXT_BYTES)
          throw new AttachmentError(
            `${file.name} was not added. The text files of one message can be at most ${MAX_MESSAGE_TEXT_BYTES / 1024} KB together.`,
          );
        set([...current.current, file]);
      } catch (e) {
        problems.add(
          e instanceof AttachmentError
            ? e.message
            : `${item.name} could not be attached.`,
        );
      }
    }
    setError([...problems].join('\n'));
  };

  const upload = async (threadId: string) => {
    setError('');
    setUploading(true);
    try {
      const stored: { id: string; name: string }[] = [];
      for (const file of current.current) {
        if (file.id) {
          stored.push({ id: file.id, name: file.name });
          continue;
        }
        const saved = await api<ChatAttachment>(
          `/conversations/${threadId}/attachments`,
          'POST',
          { name: file.name, contentBase64: toBase64(file.data!) },
        );
        stored.push(saved);
        // Kept as stored, so sending again after a failure does not upload it twice.
        set(
          current.current.map((item) =>
            item.key === file.key
              ? { ...item, id: saved.id, name: saved.name }
              : item,
          ),
        );
      }
      return stored;
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'The files could not be uploaded.',
      );
      return undefined;
    } finally {
      setUploading(false);
    }
  };

  return {
    files,
    error,
    uploading,
    add,
    remove(key) {
      setError('');
      set(current.current.filter((file) => file.key !== key));
    },
    set(next) {
      setError('');
      set(next);
    },
    upload,
  };
}
