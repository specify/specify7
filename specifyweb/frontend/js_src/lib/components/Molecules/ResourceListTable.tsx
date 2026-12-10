import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';

import { commonText } from '../../localization/common';
import type { RA } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { SortIndicator, type SortConfig } from './Sorting';
import { TableIcon } from './TableIcon';

export const resourceListClassNames = {
  cell: 'px-2 py-0.5',
  date: 'truncate px-2 py-0.5 text-gray-600 dark:text-neutral-400',
  nameLink: 'min-h-6 min-w-0 max-w-full rounded-sm py-0.5 hover:underline',
  actions: 'whitespace-nowrap py-0.5 pr-1.5 text-right leading-none',
  action:
    'inline-flex h-6 w-6 items-center justify-center align-middle text-gray-600 focus-visible:-outline-offset-2 dark:text-neutral-400 [&:not(:disabled):hover]:bg-gray-200 [&:not(:disabled):hover]:text-gray-900 dark:[&:not(:disabled):hover]:bg-neutral-700 dark:[&:not(:disabled):hover]:text-white [&>svg]:h-3.5 [&>svg]:w-3.5',
} as const;

export function ResourceListName({
  name,
  tableName,
}: {
  readonly name: string;
  readonly tableName: string;
}): JSX.Element {
  return (
    <>
      <TableIcon label name={tableName} />
      <span className="min-w-0 break-words">{name}</span>
    </>
  );
}

export function ResourceListTable<FIELD extends string>({
  actionsClassName,
  children,
  className = '',
  columns,
  empty = false,
  loading = false,
  onSort,
  sortConfig,
  tableClassName = '',
}: {
  readonly actionsClassName: string;
  readonly children: React.ReactNode;
  readonly className?: string;
  readonly columns: RA<{
    readonly label: LocalizedString;
    readonly field?: FIELD;
    readonly className?: string;
  }>;
  readonly empty?: boolean;
  readonly loading?: boolean;
  readonly onSort: (field: FIELD) => void;
  readonly sortConfig: SortConfig<FIELD>;
  readonly tableClassName?: string;
}): JSX.Element {
  return (
    // Fit the dialog's width and scroll wide columns within the list.
    <div
      aria-busy={loading}
      className={`min-h-0 min-w-0 overflow-auto rounded-md border border-gray-200 [contain:inline-size] dark:border-neutral-700 ${className}`}
    >
      <table
        className={`w-full table-fixed border-separate border-spacing-0 text-sm ${tableClassName}`}
      >
        <thead className="sticky top-0 z-10 bg-gray-50 dark:bg-neutral-800">
          <tr>
            {columns.map(({ className = '', field, label }) => (
              <th
                aria-sort={
                  field === sortConfig.sortField
                    ? sortConfig.ascending
                      ? 'ascending'
                      : 'descending'
                    : undefined
                }
                className={`border-b border-gray-200 px-2 py-1.5 text-left text-sm font-semibold dark:border-neutral-700 ${className}`}
                key={field ?? label}
                scope="col"
              >
                {field === undefined ? (
                  label
                ) : (
                  <Button.LikeLink
                    className="w-full gap-1 [&_svg]:h-4 [&_svg]:w-4"
                    onClick={(): void => onSort(field)}
                  >
                    {label}
                    <SortIndicator fieldName={field} sortConfig={sortConfig} />
                  </Button.LikeLink>
                )}
              </th>
            ))}
            <th
              className={`border-b border-gray-200 dark:border-neutral-700 ${actionsClassName}`}
              scope="col"
            >
              <span className="sr-only">{commonText.actions()}</span>
            </th>
          </tr>
        </thead>
        <tbody className="[&>tr:hover]:bg-gray-50 [&>tr:focus-within]:bg-gray-50 dark:[&>tr:hover]:bg-neutral-800/80 dark:[&>tr:focus-within]:bg-neutral-800/80 [&>tr:not(:last-child)>td]:border-b [&>tr>td]:border-gray-100 dark:[&>tr>td]:border-neutral-800">
          {empty ? (
            <tr>
              <td
                className="px-3 py-8 text-center text-gray-600 dark:text-neutral-400"
                colSpan={columns.length + 1}
              >
                {commonText.noResults()}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}
