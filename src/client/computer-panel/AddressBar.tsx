import { useState } from 'react';
import { ArrowRight, Globe } from 'lucide-react';
import { displayUrl, normalizeUrl } from './model';
import type { PagePosition } from './ScreenStage';

/** The top of the screen's frame: where the browser is, and a field to send it elsewhere. */
export function AddressBar({
  disabled,
  placeholder,
  page,
  onOpen,
}: {
  disabled: boolean;
  placeholder: string;
  /** The page on the screen, shown until something is typed. */
  page?: PagePosition;
  /** Resolves true once the page was opened, so the field can be cleared. */
  onOpen: (url: string) => Promise<boolean>;
}) {
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      className="cp-address"
      onSubmit={(event) => {
        event.preventDefault();
        const url = normalizeUrl(value);
        try {
          const parsed = new URL(url);
          if (!/^https?:$/.test(parsed.protocol)) throw new Error('scheme');
        } catch {
          setInvalid(true);
          return;
        }
        setInvalid(false);
        void onOpen(url).then((opened) => {
          if (opened) setValue('');
        });
      }}
    >
      <Globe size={14} aria-hidden="true" />
      <input
        type="text"
        inputMode="url"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label="Open a web address"
        aria-invalid={invalid}
        placeholder={page?.url ? displayUrl(page.url) : placeholder}
        title={page?.url || undefined}
        data-at={page?.url ? 'page' : undefined}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          setValue(event.target.value);
          setInvalid(false);
        }}
      />
      {page?.title && !value && (
        <span className="cp-address-title">{page.title}</span>
      )}
      <button
        type="submit"
        className="cp-icon-btn"
        aria-label="Open page"
        disabled={disabled || !value.trim()}
      >
        <ArrowRight size={15} aria-hidden="true" />
      </button>
      {invalid && (
        <span className="cp-address-error" role="alert">
          Enter a web address like example.com
        </span>
      )}
    </form>
  );
}
