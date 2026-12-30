// The full-page loader. The desktop boot screen draws the same markup without React.
import { useState } from 'react';
import { DOT_PALETTES } from '../dot-palettes';
import { DotCharacter } from '../DotCharacter';
import { startScene } from './scenes';
import './loader.css';

export function Loader() {
  const [scene] = useState(() => startScene());
  return (
    <div className="loader" role="status">
      <div
        className="loader-figure"
        data-ring={scene.ring}
        style={
          {
            '--loader-color': DOT_PALETTES[scene.palette].base,
          } as React.CSSProperties
        }
        aria-hidden="true"
      >
        <i />
        <i />
        <i />
        <i />
        <span className="loader-dot">
          <DotCharacter
            palette={scene.palette}
            species={scene.species}
            gear={scene.gear}
            state={scene.state}
            large
          />
        </span>
      </div>
      <div>
        <h1 className="loader-title">{scene.title}</h1>
        <p className="loader-detail">{scene.detail}</p>
      </div>
    </div>
  );
}

/** The small ring beside a line of text: a file uploading, an update downloading. */
export function LoaderRing() {
  return <span className="loader-ring" aria-hidden="true" />;
}
