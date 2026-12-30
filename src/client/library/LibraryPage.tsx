// Everything in every Space on one shelf, with the Spaces above it as folders.
import { useCallback, useState } from 'react';
import { CircleAlert, FolderOpen, Library, Plus } from 'lucide-react';
import type { Page } from '../../server/pages';
import type { SpaceFile } from '../../shared/space-files';
import type { WorkspaceState } from '../../shared/types';
import { api } from '../api';
import { useLiveRefresh } from '../live-refresh';
import { SideColumn, SideItem } from '../pages/Page';
import { SpaceLibrary, libraryItems } from '../SpaceLibrary';
import { SpaceNav } from '../SpaceNav';
import './library.css';

interface Shelf {
  pages: Page[];
  files: SpaceFile[];
}

/** The library's column: everything, or one Space with its pages. */
export function LibraryColumn({
  workspace,
  spaceId,
  pageId,
  fileId,
  onAll,
  onOpenPage,
  onOpenFile,
  onNewSpace,
}: {
  workspace: WorkspaceState;
  /** The Space that is open; nothing in the library of everything. */
  spaceId?: string;
  pageId?: string;
  fileId?: string;
  onAll: () => void;
  onOpenPage: (spaceId: string, pageId?: string) => void;
  onOpenFile: (spaceId: string, fileId: string) => void;
  onNewSpace: () => void;
}) {
  return (
    <SideColumn title="Library">
      <SideItem
        icon={<Library size={16} aria-hidden />}
        label="Everything"
        active={!spaceId}
        onClick={onAll}
      />
      <div className="sb-label-row">
        <h3 className="side-heading">Spaces</h3>
        <button
          type="button"
          className="sb-icon"
          aria-label="Create Space"
          title="Create Space"
          onClick={onNewSpace}
        >
          <Plus size={14} aria-hidden />
        </button>
      </div>
      <nav aria-label="Spaces" className="sb-list sb-spaces">
        {workspace.spaces.map((space) => (
          <SpaceNav
            key={space.id}
            space={space}
            active={spaceId === space.id}
            pageId={pageId}
            fileId={fileId}
            onOpen={(id) => onOpenPage(space.id, id)}
            onOpenFile={(id) => onOpenFile(space.id, id)}
          />
        ))}
      </nav>
    </SideColumn>
  );
}

export function LibraryPage({
  workspace,
  onOpenPage,
  onOpenFile,
  onNewSpace,
}: {
  workspace: WorkspaceState;
  onOpenPage: (spaceId: string, pageId?: string) => void;
  onOpenFile: (spaceId: string, fileId: string) => void;
  onNewSpace: () => void;
}) {
  const [shelf, setShelf] = useState<Shelf>();
  const [error, setError] = useState('');
  const load = useCallback(
    () =>
      api<Shelf>('/library')
        .then((next) => {
          setShelf(next);
          setError('');
        })
        .catch((e) => setError(e.message)),
    [],
  );
  useLiveRefresh(load, ['workspace.changed', 'turn.finished']);
  const { pages, files } = shelf ?? { pages: [], files: [] };
  const spaceOf = (list: { id: string; spaceId: string }[], id: string) =>
    list.find((item) => item.id === id)!.spaceId;
  return (
    <main className="spaces-surface library">
      {error && (
        <p className="automations-error" role="alert">
          <CircleAlert size={15} aria-hidden /> {error}
        </p>
      )}
      {shelf && (
        <SpaceLibrary
          pages={pages}
          files={files}
          dots={workspace.dots}
          conversations={workspace.conversations}
          onPage={(id) => onOpenPage(spaceOf(pages, id), id)}
          onFile={(id) => onOpenFile(spaceOf(files, id), id)}
        >
          <ul className="lib-spaces" aria-label="Spaces">
            {workspace.spaces.map((space) => {
              const items = libraryItems(
                pages.filter((page) => page.spaceId === space.id),
                files.filter((file) => file.spaceId === space.id),
              );
              return (
                <li key={space.id}>
                  <button
                    type="button"
                    className="lib-space"
                    onClick={() => onOpenPage(space.id)}
                  >
                    <FolderOpen size={18} aria-hidden />
                    <span>
                      <strong>{space.name}</strong>
                      <small>
                        {items.length === 1
                          ? '1 item'
                          : `${items.length} items`}
                      </small>
                    </span>
                    {/* One mark for each of the first items, in the colour of its kind. */}
                    <span className="lib-space-marks" aria-hidden>
                      {items.slice(0, 5).map((item) => (
                        <span
                          key={item.key}
                          className={`lib-item is-${item.category}`}
                        />
                      ))}
                    </span>
                  </button>
                </li>
              );
            })}
            <li>
              <button
                type="button"
                className="lib-space is-new"
                onClick={onNewSpace}
              >
                <Plus size={18} aria-hidden /> New Space
              </button>
            </li>
          </ul>
        </SpaceLibrary>
      )}
    </main>
  );
}
