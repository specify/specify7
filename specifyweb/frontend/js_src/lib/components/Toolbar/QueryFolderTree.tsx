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
  'aria-handled bg-gray-100 font-semibold text-gray-900 enabled:hover:text-gray-900 dark:bg-neutral-700 dark:text-white dark:enabled:hover:text-white';

const folderActionClassName =
  'flex shrink-0 items-center justify-center rounded enabled:hover:bg-gray-100 enabled:hover:text-gray-900 dark:enabled:hover:bg-neutral-700 dark:enabled:hover:text-white [&>svg]:h-4 [&>svg]:w-4';

const mutedFolderActionClassName = 'text-gray-600 dark:text-neutral-400';

const relativeLuminance = (color: readonly number[]): number => {
  const [red, green, blue] = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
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

  // Match the navigation surface and the selected row in both themes.
  const background = darkMode
    ? selected
      ? [64, 64, 64]
      : [23, 23, 23]
    : selected
      ? [243, 244, 246]
      : [255, 255, 255];
  if (contrastRatio(channels, background) >= 3) return color;

  const target = darkMode ? 255 : 0;
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < 24; iteration += 1) {
    const amount = (low + high) / 2;
    const adjusted = channels.map((channel) =>
      Math.round(channel + (target - channel) * amount)
    );
    if (contrastRatio(adjusted, background) >= 3) high = amount;
    else low = amount;
  }
  return `#${channels
    .map((channel) =>
      Math.round(channel + (target - channel) * high)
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
  readonly isReceived?: boolean;
  readonly ownerName?: string;
  readonly sharingGroup?: QuerySharingGroup;
  readonly sharingScopeId?: number;
  readonly sharingScopeName?: string;
};

type ScopedSharingGroup = 'collection' | 'discipline' | 'division';

export type FolderSharingPermissions = {
  readonly groups: RA<QuerySharingGroup>;
  readonly scopes: Readonly<Record<ScopedSharingGroup, RA<SharingScopeOption>>>;
};

export function canShareFolderWith(
  permissions: FolderSharingPermissions | undefined,
  group: QuerySharingGroup | undefined,
  scopeId?: number
): boolean {
  if (group === undefined) return false;
  if (group === 'everyone' || group === 'admins')
    return permissions?.groups.includes(group) === true;
  return permissions?.scopes[group].some(({ id }) => id === scopeId) === true;
}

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
  darkMode,
}: {
  readonly folders: RA<QueryFolderNode>;
  readonly selectedFolderId: number | null;
  readonly onSelect: (folderId: number) => void;
  readonly onShare?: (folder: QueryFolder) => void;
  readonly inheritedSharing?: FolderSharing;
  readonly shareDisabled: boolean;
  readonly darkMode: boolean;
}): JSX.Element {
  const [collapsedFolders, setCollapsedFolders] = React.useState<RA<number>>(
    []
  );
  const id = React.useId();
  return folders.length === 0 ? (
    <p className="px-2 py-2 text-sm text-gray-600 dark:text-neutral-400">
      {queryText.noFolders()}
    </p>
  ) : (
    <ul className="flex flex-col gap-0.5">
      {folders.map((folder) => {
        const selected = selectedFolderId === folder.id;
        const sharing = folderSharing(folder) ?? inheritedSharing;
        const sharingOverlap =
          inheritedSharing !== undefined ||
          (folder.sharingGroup === undefined &&
            flattenQueryFolders(folder.children).some(
              ({ folder: child }) => child.sharingGroup !== undefined
            ));
        return (
          <li key={folder.id}>
            <div className="flex items-center gap-0.5 text-sm">
              {folder.children.length > 0 ? (
                <Button.Icon
                  aria-controls={`${id}-${folder.id}`}
                  aria-expanded={!collapsedFolders.includes(folder.id)}
                  aria-label={
                    collapsedFolders.includes(folder.id)
                      ? queryText.expandFolder({ folderName: folder.name })
                      : queryText.collapseFolder({ folderName: folder.name })
                  }
                  className={`${folderActionClassName} ${mutedFolderActionClassName} h-6 w-6`}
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
              ) : (
                <span aria-hidden className="w-6 shrink-0" />
              )}
              <Button.LikeLink
                aria-current={selected ? 'page' : undefined}
                className={`flex min-h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 text-left ${
                  selected
                    ? selectedQueryNavigationClassName
                    : 'enabled:hover:text-gray-900 enabled:hover:underline dark:enabled:hover:text-white'
                }`}
                onClick={(): void => onSelect(folder.id)}
              >
                <FolderNameIcon
                  folder={folder}
                  darkMode={darkMode}
                  selected={selected}
                />
                <span className="min-w-0 truncate" title={folder.name}>
                  {folder.name}
                </span>
              </Button.LikeLink>
              {onShare !== undefined &&
                (!shareDisabled || folder.sharingGroup !== undefined) && (
                  <Button.Icon
                    className={`${folderActionClassName} h-6 w-6 ${
                      folder.sharingGroup !== undefined ||
                      inheritedSharing !== undefined
                        ? 'text-red-600 dark:text-red-400'
                        : mutedFolderActionClassName
                    }`}
                    disabled={sharingOverlap}
                    icon="share"
                    title={
                      inheritedSharing !== undefined
                        ? queryText.folderSharingInherited()
                        : sharingOverlap
                          ? queryText.folderSharingContainsSharedFolder()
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
                className="ml-3 border-l border-gray-200 pl-1 dark:border-neutral-700"
                hidden={collapsedFolders.includes(folder.id)}
                id={`${id}-${folder.id}`}
              >
                <QueryFolderTree
                  darkMode={darkMode}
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

export function FolderNameIcon({
  folder,
  darkMode,
  selected = false,
}: {
  readonly folder: QueryFolder;
  readonly darkMode: boolean;
  readonly selected?: boolean;
}): JSX.Element {
  return (
    <span
      aria-hidden
      className="flex h-5 w-5 shrink-0 items-center justify-center"
    >
      <QueryFolderIcon
        icon={folder.icon}
        color={
          folder.iconColor === undefined
            ? undefined
            : folderIconDisplayColor(folder.iconColor, darkMode, selected)
        }
      />
    </span>
  );
}
