// The files of a message in the transcript: pictures shown as pictures, text files as a download.
import { useState } from 'react';
import { FileText, ImageOff } from 'lucide-react';
import type { AttachmentMarker } from '../../shared/attachments';
import { saveBlob } from '../space-files-api';
import { fetchAttachment, useImageUrl } from './useImageUrl';
import './attachments.css';

function AttachedImage({ file }: { file: AttachmentMarker }) {
  const { url, failed } = useImageUrl(file);
  const [large, setLarge] = useState(false);
  if (failed)
    return (
      <span className="fd-attached-file is-missing">
        <ImageOff size={15} aria-hidden />
        <span>{file.name} could not be loaded</span>
      </span>
    );
  return (
    <button
      type="button"
      className={`fd-attached-image ${large ? 'is-large' : ''}`}
      aria-label={`${large ? 'Shrink' : 'Enlarge'} ${file.name}`}
      aria-expanded={large}
      onClick={() => setLarge(!large)}
    >
      {url && <img src={url} alt={file.name} />}
    </button>
  );
}

function AttachedText({ file }: { file: AttachmentMarker }) {
  const [error, setError] = useState('');
  return (
    <>
      <button
        type="button"
        className="fd-attached-file"
        aria-label={`Download ${file.name}`}
        onClick={() => {
          setError('');
          fetchAttachment(file.id)
            .then((blob) => saveBlob(blob, file.name))
            .catch((e: unknown) =>
              setError(
                e instanceof Error
                  ? e.message
                  : 'The file could not be loaded.',
              ),
            );
        }}
      >
        <FileText size={15} aria-hidden />
        <span>{file.name}</span>
      </button>
      {error && <small role="alert">{error}</small>}
    </>
  );
}

export function MessageAttachments({
  files,
}: {
  files: readonly AttachmentMarker[];
}) {
  return (
    <ul className="fd-message-files" aria-label="Attached files">
      {files.map((file) => (
        <li key={file.id}>
          {file.kind === 'image' ? (
            <AttachedImage file={file} />
          ) : (
            <AttachedText file={file} />
          )}
        </li>
      ))}
    </ul>
  );
}
