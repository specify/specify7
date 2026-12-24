import React from 'react';

import { schemaText } from '../../localization/schema';
import { setupToolText } from '../../localization/setupTool';
import { userText } from '../../localization/user';
import { f } from '../../utils/functools';
import { booleanFormatter } from '../../utils/parser/parse';
import type { RA, RR } from '../../utils/types';
import { localized } from '../../utils/types';
import { H2 } from '../Atoms';
import { icons } from '../Atoms/Icons';
import { formatNumber } from '../Atoms/Internationalization';
import { Link } from '../Atoms/Link';
import { getField } from '../DataModel/helpers';
import { unescape } from '../DataModel/schema';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { genericTables, tables } from '../DataModel/tables';
import { TableIcon } from '../Molecules/TableIcon';
import type { SchemaViewerValue } from './helpers';
import type { MemberFilter } from './Members';
import { Members } from './Members';
import { OverviewList } from './OverviewList';

export function SchemaViewerTable({
  table,
  section,
  member,
  filter,
  onFilter,
}: {
  readonly table: SpecifyTable;
  readonly section?: string;
  readonly member?: string;
  readonly filter?: MemberFilter;
  readonly onFilter: (value: MemberFilter) => void;
}): JSX.Element {
  const id = table.name.toLowerCase();
  const scope = table.getScopingRelationship()?.relatedTable;
  const active =
    section === 'relationships' || section === 'fields' ? section : '';
  const tabs = [
    ['', setupToolText.overview()],
    ['fields', schemaText.fields(), table.literalFields.length],
    ['relationships', schemaText.relationships(), table.relationships.length],
  ] as const;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link.Default className="print:hidden" href="#tables">
          {userText.allTables()}
        </Link.Default>
        <span aria-hidden className="text-gray-500 print:hidden">
          {icons.chevronRight}
        </span>
        <H2 className="flex min-w-0 items-center gap-2 text-xl [overflow-wrap:anywhere]">
          <TableIcon label={false} name={table.name} />
          {table.name}
        </H2>
        {table.label !== table.name && <span>{table.label}</span>}
        <span className="ml-auto text-sm tabular-nums">
          {schemaText.tableId()} {table.tableId}
        </span>
      </div>
      <nav
        aria-label={table.name}
        className="flex flex-wrap gap-x-4 border-b border-gray-300 text-sm dark:border-neutral-600"
      >
        {tabs.map(([key, label, count]) => (
          <a
            aria-current={active === key ? 'page' : undefined}
            className={`flex items-center gap-2 border-b-2 px-1 py-2 ${active === key ? 'border-brand-400 font-bold dark:border-brand-200' : 'border-transparent hover:border-gray-400'}`}
            href={key === '' ? `#${id}` : `#${id}/${key}`}
            key={key}
          >
            {label}
            {count !== undefined && (
              <span className="rounded bg-gray-100 px-1.5 text-xs tabular-nums dark:bg-neutral-700">
                {formatNumber(count)}
              </span>
            )}
          </a>
        ))}
      </nav>
      {active === '' ? (
        <div className="flex min-h-0 flex-col gap-4 overflow-auto">
          {table.localization.desc && (
            <p>{unescape(table.localization.desc)}</p>
          )}
          <dl className="flex flex-wrap gap-x-8 gap-y-2 rounded border border-gray-300 bg-[color:var(--form-foreground)] p-3 text-sm dark:border-neutral-600">
            <div>
              <dt className="font-semibold">{schemaText.idField()}</dt>
              <dd>{table.idField.name}</dd>
            </div>
            {scope !== undefined && (
              <div>
                <dt className="font-semibold">{schemaText.scope()}</dt>
                <dd>
                  <Link.Default href={`#${scope.name.toLowerCase()}`}>
                    {localized(scope.name)}
                  </Link.Default>
                </dd>
              </div>
            )}
            <div>
              <dt className="font-semibold">
                {schemaViewerTableColumns().isHidden}
              </dt>
              <dd>{booleanFormatter(table.isHidden)}</dd>
            </div>
            <div>
              <dt className="font-semibold">
                {schemaViewerTableColumns().isSystem}
              </dt>
              <dd>{booleanFormatter(table.isSystem)}</dd>
            </div>
          </dl>
          <div className="flex shrink-0 flex-wrap items-start gap-6">
            <OverviewList section="fields" table={table} />
            <OverviewList section="relationships" table={table} />
          </div>
        </div>
      ) : (
        <Members
          key={active}
          filter={filter}
          member={member}
          section={active}
          table={table}
          onFilter={onFilter}
        />
      )}
    </>
  );
}

export const schemaViewerTableColumns = f.store(
  () =>
    ({
      name: getField(tables.SpLocaleContainer, 'name').label,
      label: schemaText.caption(),
      isSystem: getField(tables.SpLocaleContainer, 'isSystem').label,
      isHidden: getField(tables.SpLocaleContainer, 'isHidden').label,
      tableId: schemaText.tableId(),
      fieldCount: schemaText.fieldCount(),
      relationshipCount: schemaText.relationshipCount(),
    }) as const
);

export const getSchemaViewerTables = (
  source: RA<SpecifyTable> = Object.values(genericTables)
): RA<
  RR<keyof ReturnType<typeof schemaViewerTableColumns>, SchemaViewerValue> & {
    readonly name: readonly [string, JSX.Element];
  }
> =>
  source.map(
    (table) =>
      ({
        name: [
          table.name.toLowerCase(),
          <>
            <TableIcon label={false} name={table.name} />
            {table.name}
          </>,
        ],
        label: table.label,
        isSystem: booleanFormatter(table.isSystem),
        isHidden: booleanFormatter(table.isHidden),
        tableId: [
          table.tableId,
          <span className="flex w-full justify-end tabular-nums" key="">
            {table.tableId}
          </span>,
        ],
        fieldCount: [
          table.literalFields.length,
          <span className="flex w-full justify-end tabular-nums" key="">
            {formatNumber(table.literalFields.length)}
          </span>,
        ],
        relationshipCount: [
          table.relationships.length,
          <span className="flex w-full justify-end tabular-nums" key="">
            {formatNumber(table.relationships.length)}
          </span>,
        ],
      }) as const
  );
