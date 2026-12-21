import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';

import { commonText } from '../../localization/common';
import type { RA } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { Input } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import { useDialogSizeFloor } from './Dialog';
import { loadingGif } from './index';
import { SortIndicator, type SortConfig } from './Sorting';
import { TableIcon } from './TableIcon';

export const resourceListClassNames = {
  cell: 'px-2 py-0.5',
  date: 'truncate px-2 py-0.5 text-gray-600 dark:text-neutral-400',
  nameLink: 'min-h-6 min-w-0 max-w-full rounded-sm py-0.5 hover:underline',
  actions: 'whitespace-nowrap py-0.5 pr-1.5 text-right leading-none',
  action:
    'inline-flex h-6 w-6 items-center justify-center align-middle text-gray-600 focus-visible:-outline-offset-2 dark:text-neutral-400 [&:not(:disabled):hover]:bg-gray-200 [&:not(:disabled):hover]:text-gray-900 dark:[&:not(:disabled):hover]:bg-neutral-700 dark:[&:not(:disabled):hover]:text-white [&>svg]:h-4 [&>svg]:w-4',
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
  footer,
  loading = false,
  onSort,
  search,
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
  readonly footer?: React.ReactNode;
  readonly loading?: boolean;
  readonly onSort: (field: FIELD) => void;
  readonly search?: {
    readonly label: LocalizedString;
    readonly value: string;
    readonly onChange: (value: string) => void;
  };
  readonly sortConfig: SortConfig<FIELD>;
  readonly tableClassName?: string;
}): JSX.Element {
  useDialogSizeFloor(search !== undefined);
  return (
    // Fill the available space and keep scrolling inside the table body.
    <div
      className={`flex min-h-0 min-w-0 grow flex-col overflow-hidden rounded-md border border-gray-200 [contain:inline-size] dark:border-neutral-700 ${className}`}
    >
      {search !== undefined && (
        <div className="relative m-1 shrink-0">
          <Input.Text
            aria-label={search.label}
            className="min-h-9 rounded bg-transparent pl-8 pr-3 shadow-none ring-0 focus:ring-2 focus:ring-inset focus:ring-brand-300 dark:focus:ring-2 dark:focus:ring-brand-400"
            placeholder={search.label}
            value={search.value}
            onValueChange={search.onChange}
          />
          <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-gray-600 dark:text-neutral-400 [&>svg]:h-4 [&>svg]:w-4">
            {icons.search}
          </span>
        </div>
      )}
      <div
        aria-busy={loading}
        className={`min-h-0 grow overflow-auto ${search === undefined ? '' : 'border-t border-gray-200 dark:border-neutral-700'}`}
      >
        <table
          className={`w-full table-fixed border-separate border-spacing-0 ${tableClassName}`}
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
                  className={`border-b border-gray-200 px-2 py-1.5 text-left font-semibold dark:border-neutral-700 ${className}`}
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
                      <SortIndicator
                        fieldName={field}
                        sortConfig={sortConfig}
                      />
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
            {loading ? (
              <tr>
                <td colSpan={columns.length + 1}>
                  <div className="flex justify-center py-8">{loadingGif}</div>
                </td>
              </tr>
            ) : empty ? (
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
      {footer !== undefined && footer !== null && (
        <div className="flex shrink-0 justify-end overflow-x-auto border-t border-gray-200 bg-gray-50 p-2 dark:border-neutral-700 dark:bg-neutral-800 [&>*]:min-w-0">
          {footer}
        </div>
      )}
    </div>
  );
}
