import type { FileFolder, FileFoldersView } from '@books/shared';

import { FOLDER_ICONS, isStoreFolder } from '../../entities/company-file/index.js';
import { useFilesTranslation } from '../../shared/i18n/index.js';

export interface FolderGridProps {
  folders: FileFoldersView['folders'];
  selected: FileFolder | undefined;
  onSelect: (folder: FileFolder | null) => void;
}

/** Folders as tiles in two groups: papers people file here, and files that arrive from the rest of the app. Pressing the open one closes it. */
export function FolderGrid({ folders, selected, onSelect }: FolderGridProps) {
  const { t } = useFilesTranslation();
  const groups = [
    { id: 'yours', folders: folders.filter((f) => isStoreFolder(f.folder)) },
    { id: 'auto', folders: folders.filter((f) => !isStoreFolder(f.folder)) },
  ] as const;
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) =>
        group.folders.length === 0 ? null : (
          <section key={group.id} aria-labelledby={`files-group-${group.id}`} className="flex flex-col gap-2">
            <h2 id={`files-group-${group.id}`} className="text-sm font-medium text-text-muted">
              {t(`files:group.${group.id}`)}
            </h2>
            <ul className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
              {group.folders.map(({ folder, count }) => {
                const Icon = FOLDER_ICONS[folder];
                const active = folder === selected;
                return (
                  <li key={folder}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelect(active ? null : folder)}
                      className={`flex h-full w-full items-start gap-2.5 rounded-lg border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        active ? 'border-primary bg-primary-subtle' : 'border-border bg-surface hover:bg-surface-muted'
                      }`}
                    >
                      <Icon aria-hidden="true" className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-primary' : 'text-text-muted'}`} />
                      <span className="flex min-w-0 flex-col">
                        <span className="text-sm font-medium text-text">{t(`files:folder.${folder}`)}</span>
                        <span className="text-xs tabular-nums text-text-muted">{t('files:count', { count })}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ),
      )}
    </div>
  );
}
