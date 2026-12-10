import React from 'react';

import { commonText } from '../../localization/common';
import { queryText } from '../../localization/query';
import type { RA } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { QueryFolderIcon } from './QueryFolderIcon';

type QuerySection = 'personal' | 'shared' | 'sharing';

export type QuerySharingGroup =
  | 'admins'
  | 'collection'
  | 'discipline'
  | 'division'
  | 'everyone';

export const selectedQueryNavigationClassName =
  'aria-handled bg-gray-800 font-semibold text-white enabled:hover:text-white dark:bg-gray-200 dark:text-gray-900 dark:enabled:hover:text-gray-900';

const relativeLuminance = (color: readonly number[]): number => {
  const [red, green, blue] = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

const contrastRatio = (
  first: readonly number[],
  second: readonly number[]
): number => {
  const luminance = [relativeLuminance(first), relativeLuminance(second)].sort(
    (left, right) => right - left
  );
  return (luminance[0] + 0.05) / (luminance[1] + 0.05);
};

/** Adjust a folder's custom tint to retain 3:1 contrast with its row. */
export function folderIconDisplayColor(
  color: string,
  darkMode: boolean,
  selected: boolean
): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  const channels = color
    .slice(1)
    .match(/.{2}/g)
    ?.map((channel) => Number.parseInt(channel, 16));
  if (channels === undefined || channels.length !== 3) return color;

  const background = darkMode
    ? selected
      ? [229, 231, 235]
      : [23, 23, 23]
    : selected
      ? [31, 41, 55]
      : [255, 255, 255];
  if (contrastRatio(channels, background) >= 3) return color;

  const target = darkMode === selected ? [0, 0, 0] : [255, 255, 255];
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < 24; iteration += 1) {
    const amount = (low + high) / 2;
    const adjusted = channels.map((channel, index) =>
      Math.round(channel + (target[index] - channel) * amount)
    );
    if (contrastRatio(adjusted, background) >= 3) high = amount;
    else low = amount;
  }
  return `#${channels
    .map((channel, index) =>
      Math.round(channel + (target[index] - channel) * high)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}

export type QueryFolder = {
  readonly id: number;
  readonly name: string;
  readonly parentId: number | null;
  readonly section: QuerySection;
  readonly icon?: string;
  readonly iconColor?: string;
  readonly sharingGroup?: QuerySharingGroup;
  readonly sharingScopeId?: number;
  readonly sharingScopeName?: string;
};

type FolderSharing = {
  readonly group: QuerySharingGroup;
  readonly scopeName?: string;
};

export type SharingScopeOption = {
  readonly id: number;
  readonly name: string;
};

export const folderSharing = (
  folder: QueryFolder
): FolderSharing | undefined =>
  folder.sharingGroup === undefined
    ? undefined
    : { group: folder.sharingGroup, scopeName: folder.sharingScopeName };

export function sharingAncestor(
  folders: RA<QueryFolder>,
  folderId: number | null
): QueryFolder | undefined {
  let folder = folders.find(({ id }) => id === folderId);
  while (folder !== undefined) {
    if (folder.sharingGroup !== undefined) return folder;
    folder = folders.find(({ id }) => id === folder?.parentId);
  }
  return undefined;
}

export const sharingTitle = ({ group, scopeName }: FolderSharing): string =>
  group === 'everyone'
    ? queryText.sharedWithEveryone()
    : group === 'admins'
      ? queryText.sharedWithAdmins()
      : queryText.sharedWithScope({ scopeName: scopeName ?? '' });

export const sharingBadge = ({ group, scopeName }: FolderSharing): string =>
  group === 'everyone'
    ? commonText.all()
    : group === 'admins'
      ? queryText.sharingBadgeAdmins()
      : (scopeName ?? '');

type QueryFolderNode = QueryFolder & {
  readonly children: RA<QueryFolderNode>;
};

export type QueryFolderOption = {
  readonly folder: QueryFolder;
  readonly depth: number;
};

export function organizeQueryFolders(
  folders: RA<QueryFolder>,
  parentId: number | null = null
): RA<QueryFolderNode> {
  return folders
    .filter((folder) => folder.parentId === parentId)
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((folder) => ({
      ...folder,
      children: organizeQueryFolders(folders, folder.id),
    }));
}

export function flattenQueryFolders(
  folders: RA<QueryFolderNode>,
  depth = 0
): RA<QueryFolderOption> {
  return folders.flatMap((folder) => [
    { folder, depth },
    ...flattenQueryFolders(folder.children, depth + 1),
  ]);
}

export function QueryFolderTree({
  folders,
  selectedFolderId,
  onSelect,
  onShare,
  inheritedSharing,
  shareDisabled,
}: {
  readonly folders: RA<QueryFolderNode>;
  readonly selectedFolderId: number | null;
  readonly onSelect: (folderId: number) => void;
  readonly onShare?: (folder: QueryFolder) => void;
  readonly inheritedSharing?: FolderSharing;
  readonly shareDisabled: boolean;
}): JSX.Element {
  const [collapsedFolders, setCollapsedFolders] = React.useState<RA<number>>(
    []
  );
  const id = React.useId();
  const darkMode =
    typeof document !== 'undefined' && document.body.classList.contains('dark');

  return folders.length === 0 ? (
    <p className="py-2 text-sm text-gray-500">{queryText.noFolders()}</p>
  ) : (
    <ul className="mt-1 flex flex-col gap-1">
      {folders.map((folder) => {
        const sharing = folderSharing(folder) ?? inheritedSharing;
        const sharingOverlap =
          inheritedSharing !== undefined ||
          (folder.sharingGroup === undefined &&
            flattenQueryFolders(folder.children).some(
              ({ folder: child }) => child.sharingGroup !== undefined
            ));
        return (
          <li key={folder.id}>
            <div className="flex items-center gap-1 py-1 text-sm">
              {folder.children.length > 0 && (
                <Button.Icon
                  aria-controls={`${id}-${folder.id}`}
                  aria-expanded={!collapsedFolders.includes(folder.id)}
                  aria-label={
                    collapsedFolders.includes(folder.id)
                      ? queryText.expandFolder({ folderName: folder.name })
                      : queryText.collapseFolder({ folderName: folder.name })
                  }
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded p-0.5"
                  icon={
                    collapsedFolders.includes(folder.id)
                      ? 'chevronRight'
                      : 'chevronDown'
                  }
                  title={
                    collapsedFolders.includes(folder.id)
                      ? commonText.expand()
                      : commonText.collapse()
                  }
                  onClick={(): void =>
                    setCollapsedFolders((current) =>
                      current.includes(folder.id)
                        ? current.filter((folderId) => folderId !== folder.id)
                        : [...current, folder.id]
                    )
                  }
                />
              )}
              <Button.LikeLink
                aria-current={
                  selectedFolderId === folder.id ? 'page' : undefined
                }
                className={`flex min-w-0 flex-1 items-center gap-1 pl-1 rounded text-left ${
                  selectedFolderId === folder.id
                    ? selectedQueryNavigationClassName
                    : ''
                }`}
                onClick={(): void => onSelect(folder.id)}
              >
                <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                  <QueryFolderIcon
                    icon={folder.icon}
                    color={
                      folder.iconColor !== undefined
                        ? folderIconDisplayColor(
                            folder.iconColor,
                            darkMode,
                            selectedFolderId === folder.id
                          )
                        : folder.icon?.startsWith('image:')
                          ? 'currentColor'
                          : undefined
                    }
                  />
                </span>
                <span className="min-w-0 truncate" title={folder.name}>
                  {folder.name}
                </span>
              </Button.LikeLink>
              {onShare !== undefined && (
                <Button.Icon
                  className={
                    folder.sharingGroup !== undefined ||
                    inheritedSharing !== undefined
                      ? 'text-red-600 dark:text-red-400'
                      : ''
                  }
                  disabled={shareDisabled || sharingOverlap}
                  icon="share"
                  title={
                    sharingOverlap
                      ? queryText.folderSharingOverlap()
                      : folder.sharingGroup === undefined
                        ? queryText.shareFolder()
                        : queryText.manageFolderSharing()
                  }
                  onClick={(): void => onShare(folder)}
                />
              )}
            </div>
            {folder.children.length > 0 && (
              <div
                className="ml-3 border-l border-gray-200 pl-2 dark:border-neutral-700"
                hidden={collapsedFolders.includes(folder.id)}
                id={`${id}-${folder.id}`}
              >
                <QueryFolderTree
                  folders={folder.children}
                  selectedFolderId={selectedFolderId}
                  onShare={onShare}
                  inheritedSharing={sharing}
                  shareDisabled={shareDisabled}
                  onSelect={onSelect}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
