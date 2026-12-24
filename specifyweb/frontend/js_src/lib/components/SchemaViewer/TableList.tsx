import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';

import type { SortConfigs } from '../../utils/cache/definitions';
import type { RA, RR } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { GenericSortedDataViewer } from '../Molecules/GenericSortedDataViewer';
import { SortIndicator, useSortConfig } from '../Molecules/Sorting';
import type { SchemaViewerRow, SchemaViewerValue } from './helpers';

export function SchemaViewerTableList<
  SORT_CONFIG extends
    | 'schemaViewerFields'
    | 'schemaViewerRelationships'
    | 'schemaViewerTables',
  FIELD_NAME extends SortConfigs[SORT_CONFIG],
  DATA extends SchemaViewerRow<RR<FIELD_NAME | 'name', SchemaViewerValue>>,
>({
  sortName,
  headers,
  data: unsortedData,
  selected,
  getLink,
}: {
  readonly sortName: SORT_CONFIG;
  readonly headers: RR<FIELD_NAME, JSX.Element | LocalizedString>;
  readonly data: RA<DATA>;
  readonly getLink: ((row: DATA) => string) | undefined;
  readonly selected?: string;
}): JSX.Element {
  const [sortConfig, handleSort, applySortConfig] = useSortConfig(
    sortName,
    'name'
  );
  const data = React.useMemo(
    () =>
      applySortConfig(unsortedData, (row) => {
        /* eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion */
        const data = row[sortConfig.sortField] as SchemaViewerValue;
        return Array.isArray(data) ? data[0] : data;
      }),
    [sortConfig, unsortedData, applySortConfig]
  );
  const headersWithButtons = React.useMemo(
    () =>
      Object.fromEntries(
        Object.entries(headers).map(([name, label]) => [
          name,
          <Button.LikeLink
            key={name}
            onClick={(): void => handleSort(name as FIELD_NAME)}
          >
            {label}
            <SortIndicator fieldName={name} sortConfig={sortConfig} />
          </Button.LikeLink>,
        ])
      ),
    [headers, handleSort, sortConfig]
  );
  return (
    <div className="min-h-0 overflow-auto print:overflow-visible">
      <GenericSortedDataViewer<DATA>
        cellClassName={(row, column): string => {
          const highlight =
            selected !== undefined &&
            Array.isArray(row.name) &&
            String(row.name[0]).toLowerCase() === selected.toLowerCase();
          const background = highlight
            ? 'bg-[color-mix(in_srgb,var(--accent-color-300)_20%,var(--background))]'
            : 'bg-[color:var(--background)]';
          const width =
            column === 'name'
              ? 'min-w-[12rem] max-w-[16rem] [overflow-wrap:anywhere] sm:sticky sm:left-0 sm:z-10'
              : column === 'description'
                ? 'min-w-[17rem] max-w-sm'
                : 'max-w-xs [overflow-wrap:anywhere]';
          return `border border-gray-300 px-2 py-1.5 dark:border-neutral-600 print:p-1 ${width} ${background}`;
        }}
        className="min-w-full w-fit text-sm [&_[role=cell]>a]:min-w-0"
        data={data}
        getLink={getLink}
        headerClassName="border z-20 sm:first:left-0 sm:first:z-30"
        headers={headersWithButtons}
      />
    </div>
  );
}
