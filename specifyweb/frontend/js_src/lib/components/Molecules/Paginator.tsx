import React from 'react';

import { useCachedState } from '../../hooks/useCachedState';
import { commonText } from '../../localization/common';
import type { GetSet } from '../../utils/types';
import { Select } from '../Atoms/Form';
import { formatNumber } from '../Atoms/Internationalization';
import { Slider } from '../FormSliders/Slider';

/**
 * Infinity hitting the practical limits
 */
export const infinity = 500;
export const pageSizes = [10, 50, 100, infinity];

export type Paginators =
  | 'queryBuilder'
  | 'recordSets'
  | 'workbenchDataSets'
  | 'attachmentDataSets';

type PaginatorOptions = {
  readonly hideSinglePageNavigation?: boolean;
  readonly capUnlimited?: boolean;
};

export function usePaginator(
  cacheName: Paginators,
  defaultRowsPerPage: (typeof pageSizes)[number] = 10
): {
  readonly paginator: (
    totalCount: number | undefined,
    options?: PaginatorOptions
  ) => JSX.Element;
  readonly currentPage: GetSet<number>;
  readonly limit: number;
  readonly offset: number;
} {
  const getSetPage = React.useState<number>(0);
  const [currentPage, setCurrentPage] = getSetPage;
  const [cachedPageSize, setPageSize] = useCachedState('pageSizes', cacheName);
  const pageSize = cachedPageSize ?? defaultRowsPerPage;
  return {
    paginator(
      totalCount,
      { hideSinglePageNavigation = false, capUnlimited = false } = {}
    ): JSX.Element {
      const pageCount =
        totalCount === undefined ? 0 : Math.ceil(totalCount / pageSize);
      const showPageNavigation =
        (capUnlimited || pageSize !== infinity) &&
        (!hideSinglePageNavigation || pageCount > 1 || currentPage > 0);
      return (
        <div className="flex flex-wrap gap-2">
          <span className="flex-1" />
          {showPageNavigation && (
            <div>
              <Slider
                count={currentPage > 0 ? Math.max(1, pageCount) : pageCount}
                enableKeyboardShortcuts
                value={currentPage}
                onChange={setCurrentPage}
              />
            </div>
          )}
          <div className="flex flex-1 justify-end">
            <Select
              aria-label={commonText.resultsPerPage()}
              className={
                pageSize === infinity && !capUnlimited ? '!w-auto' : '!w-16'
              }
              title={commonText.resultsPerPage()}
              value={pageSize}
              onValueChange={(value): void => {
                const newPageSize = Number(value);
                if (
                  newPageSize === pageSize ||
                  !pageSizes.includes(newPageSize)
                )
                  return;
                setPageSize(newPageSize);
                setCurrentPage(0);
              }}
            >
              {pageSizes.map((size) => (
                <option key={size} value={size}>
                  {size === infinity && !capUnlimited
                    ? commonText.unlimited()
                    : formatNumber(size)}
                </option>
              ))}
            </Select>
          </div>
        </div>
      );
    },
    currentPage: getSetPage,
    limit: pageSize,
    offset: currentPage * pageSize,
  };
}
