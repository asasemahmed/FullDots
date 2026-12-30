// Company logos, drawn in one place. The files in ./logos are the companies' own marks (where they
// come from: docs/NOTICE.md). They go into the page as SVG, not as images: the app's CSP allows no
// remote images, and a black mark drawn in `currentColor` turns white in the dark theme.
import { useId } from 'react';
import type { LucideIcon } from 'lucide-react';
import './brands.css';

const files = import.meta.glob<string>('./logos/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** The SVG of each logo, by its file name without the ending. */
export const LOGOS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(files).map(([path, svg]) => [
    path.slice(path.lastIndexOf('/') + 1, -'.svg'.length),
    svg.trim(),
  ]),
);

export type BrandMark =
  /** A company's logo: a file in ./logos. */
  | { kind: 'logo'; brand: string }
  /** No company behind it, or none with a logo we may use. */
  | { kind: 'glyph'; icon: LucideIcon };

export const logo = (brand: string): BrandMark => ({ kind: 'logo', brand });
export const glyph = (icon: LucideIcon): BrandMark => ({ kind: 'glyph', icon });

/**
 * A logo on a square tile, the same quiet tile for every company so that the logo is what you see.
 * `size` is the edge of the tile in pixels. `plain` leaves the tile out, for a line of text.
 */
export function BrandLogo({
  mark,
  size = 40,
  plain = false,
  className,
  preset,
}: {
  mark: BrandMark;
  size?: number;
  plain?: boolean;
  className?: string;
  preset?: string;
}) {
  // Two copies of a gradient on one page must not share an id: hiding one would blank the other.
  const id = useId().replace(/\W/g, '');
  const inner = plain ? size : Math.round(size * 0.56);
  return (
    <span
      className={['company-logo', plain && 'company-logo-plain', className]
        .filter(Boolean)
        .join(' ')}
      data-brand={mark.kind === 'logo' ? mark.brand : undefined}
      data-preset={preset}
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: plain ? undefined : Math.round(size * 0.25),
      }}
    >
      {mark.kind === 'logo' ? (
        <span
          className="company-mark"
          style={{ width: inner, height: inner }}
          dangerouslySetInnerHTML={{
            __html: LOGOS[mark.brand]!.replace(/(\bid="|url\(#)/g, `$1${id}-`),
          }}
        />
      ) : (
        <mark.icon
          size={plain ? inner : Math.round(size * 0.48)}
          strokeWidth={1.5}
        />
      )}
    </span>
  );
}
