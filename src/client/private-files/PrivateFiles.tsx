// Who reads the files of a Space: every Dot with its own model, or only a model on the owner's computer.
import { useId, useState } from 'react';
import type { Space } from '../../shared/types';
import { api } from '../api';
import { ModelPicker, type ModelChoice } from '../ModelPicker';
import { SpaceSheet } from '../space-sheet/SpaceSheet';

const DOCS_URL =
  'https://github.com/asasemahmed/FullDots/blob/main/docs/SPACES.md#private-files';

export function PrivateFiles({
  space,
  onChanged,
  onClose,
}: {
  space: Pick<Space, 'id' | 'name' | 'fileReader'>;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<ModelChoice>(
    space.fileReader ?? { providerId: null, model: '' },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field = useId();
  const { providerId, model } = choice;

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await api(`/spaces/${encodeURIComponent(space.id)}/file-reader`, 'PUT', {
        fileReader: providerId ? { providerId, model } : null,
      });
      onChanged();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that.');
      setBusy(false);
    }
  };

  return (
    <SpaceSheet title="Private files" onClose={onClose}>
      <p className="sheet-hint">
        Let a model on your own computer read the files in {space.name}, and no
        other. Your Dots ask it questions. Their model gets short answers and
        never the file, and under each reply you see every answer it got.
      </p>
      <form
        className="private-files-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label htmlFor={field}>Who reads the files here</label>
        <ModelPicker
          id={field}
          value={choice}
          onChange={setChoice}
          localOnly
          none={{
            title: 'Every Dot, with its own model',
            detail: 'The text of a file goes to the provider of that model.',
          }}
        />
        <button className="document-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </form>
      {error && (
        <p className="sheet-error" role="alert">
          {error}
        </p>
      )}
      <p className="sheet-hint">
        Less leaves your computer, not nothing: an answer can hold a private
        detail. Names of files, and pages, still go to the model of a Dot.{' '}
        <a href={DOCS_URL} target="_blank" rel="noreferrer">
          What leaves and what stays
        </a>
      </p>
    </SpaceSheet>
  );
}
