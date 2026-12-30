// Pictures a Dot found on the web: up to three in the chat, all of them in a viewer.
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImageOff,
  X,
} from 'lucide-react';
import type { FoundPicture } from '../../shared/pictures';
import { useImageUrl } from '../attachments/useImageUrl';
import { useModalDialog } from '../useModalDialog';
import './pictures.css';

const SHOWN = 3;

function Picture({ picture }: { picture: FoundPicture }) {
  const { url, failed } = useImageUrl({ path: `/pictures/${picture.id}` });
  if (failed)
    return (
      <span className="chat-picture-missing">
        <ImageOff size={18} aria-hidden="true" />
        Could not be loaded
      </span>
    );
  return url ? (
    <img src={url} alt={picture.title} />
  ) : (
    <span className="chat-picture-loading" />
  );
}

function Viewer({
  pictures,
  start,
  onClose,
}: {
  pictures: FoundPicture[];
  start: number;
  onClose(): void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const modal = useModalDialog(dialog, { onClose, initialFocus: 'first' });
  const [index, setIndex] = useState(start);
  const picture = pictures[index]!;
  const step = (by: number) =>
    setIndex((index + by + pictures.length) % pictures.length);
  return createPortal(
    <div
      ref={dialog}
      className="picture-viewer"
      role="dialog"
      aria-modal="true"
      aria-label="Pictures"
      tabIndex={-1}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') step(1);
        else if (event.key === 'ArrowLeft') step(-1);
        else modal.onKeyDown(event);
      }}
    >
      <div className="picture-viewer-bar">
        <span aria-live="polite">
          {index + 1} / {pictures.length}
        </span>
        <a href={picture.url} target="_blank" rel="noreferrer">
          <span>{picture.title || 'Open its page'}</span>
          <ExternalLink size={14} aria-hidden="true" />
        </a>
        <button type="button" aria-label="Close pictures" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="picture-viewer-stage">
        {pictures.length > 1 && (
          <button
            type="button"
            aria-label="Previous picture"
            onClick={() => step(-1)}
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
        )}
        <div className="picture-viewer-frame" key={picture.id}>
          <Picture picture={picture} />
        </div>
        {pictures.length > 1 && (
          <button
            type="button"
            aria-label="Next picture"
            onClick={() => step(1)}
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function PictureGallery({ pictures }: { pictures?: FoundPicture[] }) {
  const [open, setOpen] = useState<number>();
  // Still searching: the shape of what is coming.
  if (!pictures)
    return (
      <div className="chat-pictures" data-count={SHOWN} aria-hidden="true">
        {Array.from({ length: SHOWN }, (_, index) => (
          <span key={index} className="chat-picture chat-picture-loading" />
        ))}
      </div>
    );
  const more = pictures.length - SHOWN;
  return (
    <>
      <div
        className="chat-pictures"
        data-count={Math.min(pictures.length, SHOWN)}
        role="group"
        aria-label="Pictures from the web"
      >
        {pictures.slice(0, SHOWN).map((picture, index) => (
          <button
            key={picture.id}
            type="button"
            className="chat-picture"
            aria-label={`Open picture ${index + 1} of ${pictures.length}: ${picture.title}`}
            onClick={() => setOpen(index)}
          >
            <Picture picture={picture} />
            {index === SHOWN - 1 && more > 0 && (
              <span className="chat-picture-more" aria-hidden="true">
                +{more}
              </span>
            )}
          </button>
        ))}
      </div>
      {open !== undefined && (
        <Viewer
          pictures={pictures}
          start={open}
          onClose={() => setOpen(undefined)}
        />
      )}
    </>
  );
}
