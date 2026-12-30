// Attaching files in the message box: the button, the picked files, and files dropped on the page.
import { useEffect, useRef, useState } from 'react';
import { FileText, Paperclip, X } from 'lucide-react';
import { LoaderRing } from '../loader/Loader';
import { formatBytes } from '../../shared/space-files';
import { useShown } from '../pages/shown';
import type { ComposerAttachments, ComposerFile } from './useAttachments';
import { useImageUrl } from './useImageUrl';
import './attachments.css';

export function AttachButton({
  attachments,
  disabled,
}: {
  attachments: ComposerAttachments;
  disabled: boolean;
}) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className="icon-button fd-attach-button"
        aria-label="Attach files"
        title="Attach images or text files"
        disabled={disabled || attachments.uploading}
        onClick={() => picker.current?.click()}
      >
        <Paperclip size={18} />
      </button>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        aria-label="Choose files to attach"
        onChange={(event) => {
          const picked = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (picked.length) void attachments.add(picked);
        }}
      />
    </>
  );
}

function Thumbnail({ file }: { file: ComposerFile }) {
  const { url } = useImageUrl(file);
  return url ? <img src={url} alt="" /> : <FileText size={16} aria-hidden />;
}

export function ComposerFileList({
  attachments,
  onRemoved,
}: {
  attachments: ComposerAttachments;
  /** The removed file's button is gone, so the focus needs a new place. */
  onRemoved(): void;
}) {
  const { files, error, uploading } = attachments;
  return (
    <>
      {files.length > 0 && (
        <ul className="fd-composer-files" aria-label="Files to send">
          {files.map((file) => (
            <li key={file.key}>
              {file.kind === 'image' ? (
                <Thumbnail file={file} />
              ) : (
                <FileText size={16} aria-hidden />
              )}
              <span className="fd-composer-file-name" title={file.name}>
                {file.name}
              </span>
              {file.size !== undefined && (
                <small>{formatBytes(file.size)}</small>
              )}
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove ${file.name}`}
                disabled={uploading}
                onClick={() => {
                  attachments.remove(file.key);
                  onRemoved();
                }}
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {uploading && (
        <p className="fd-composer-files-note" role="status">
          <LoaderRing /> Uploading…
        </p>
      )}
      {error && (
        <p className="fd-composer-files-note is-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/**
 * Takes files dropped anywhere on the page while a message box shows: a browser would otherwise
 * leave FullDots to open the file. Behind another page the box takes nothing, but the browser still
 * may not leave. Returns whether files are being dragged over the page.
 */
export function useFileDrop(
  attachments: ComposerAttachments | undefined,
  disabled: boolean,
): boolean {
  const [dragging, setDragging] = useState(false);
  const off = !useShown() || disabled;
  const target = useRef({ attachments, off });
  target.current = { attachments, off };
  const enabled = !!attachments;
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !window.addEventListener)
      return;
    const ours = (event: DragEvent) =>
      !event.defaultPrevented &&
      !!event.dataTransfer?.types.includes('Files') &&
      // A dialog and a file field take their own drops.
      !(event.target as Element | null)?.closest?.(
        'dialog, [role="dialog"], input[type="file"]',
      );
    const over = (event: DragEvent) => {
      if (!ours(event)) return;
      event.preventDefault();
      // The pointer says that nothing here takes the file.
      if (target.current.off) event.dataTransfer!.dropEffect = 'none';
      setDragging(!target.current.off);
    };
    const leave = (event: DragEvent) => {
      // Only when the pointer leaves the window, not on every element it crosses.
      if (!event.relatedTarget) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      setDragging(false);
      if (!ours(event)) return;
      event.preventDefault();
      const { attachments: to, off } = target.current;
      const files = Array.from(event.dataTransfer?.files ?? []);
      if (to && !off && !to.uploading && files.length) void to.add(files);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [enabled]);
  return dragging;
}
