import React from 'react';

import { commonText } from '../../localization/common';
import { schemaText } from '../../localization/schema';
import { sortFunction } from '../../utils/utils';
import { H3, Ul } from '../Atoms';
import { Input } from '../Atoms/Form';
import { Link } from '../Atoms/Link';
import type { LiteralField, Relationship } from '../DataModel/specifyField';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { TableIcon } from '../Molecules/TableIcon';
import {
  javaTypeToHuman,
  localizedRelationshipTypes,
} from '../SchemaConfig/helpers';

const searchThreshold = 8;

const relationshipMarkers = {
  'one-to-many': {
    symbol: '1 → ∞',
    color: 'bg-sky-100 text-sky-900 dark:bg-sky-900 dark:text-sky-100',
  },
  'many-to-one': {
    symbol: '∞ → 1',
    color:
      'bg-violet-100 text-violet-900 dark:bg-violet-900 dark:text-violet-100',
  },
  'one-to-one': {
    symbol: '1 → 1',
    color: 'bg-teal-100 text-teal-900 dark:bg-teal-900 dark:text-teal-100',
  },
  'many-to-many': {
    symbol: '∞ → ∞',
    color: 'bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100',
  },
  'zero-to-one': {
    symbol: '1 → 0..1',
    color: 'bg-slate-100 text-slate-900 dark:bg-slate-700 dark:text-slate-100',
  },
} as const;

export function OverviewList({
  table,
  section,
}: {
  readonly table: SpecifyTable;
  readonly section: 'fields' | 'relationships';
}): JSX.Element | null {
  const [query, setQuery] = React.useState('');
  const isMap = section === 'relationships';
  const fields = isMap ? table.relationships : table.literalFields;
  if (fields.length === 0 && isMap) return null;

  const title = isMap ? schemaText.relationships() : schemaText.fields();
  const search = commonText.searchFor({ resource: title });
  const prefix = `#${table.name.toLowerCase()}/${section}/`;
  const terms = query.trim().toLowerCase().split(/\s+/u);
  const visible = fields
    .map((field) => ({
      field,
      type: field.isRelationship
        ? (localizedRelationshipTypes[field.type] ?? field.type)
        : javaTypeToHuman(field.type),
    }))
    .filter(({ field, type }) => {
      if (query === '') return true;
      const relatedTable = field.isRelationship
        ? field.relatedTable
        : undefined;
      const text = [
        field.name,
        field.label,
        field.databaseColumn,
        type,
        relatedTable?.name,
        relatedTable?.label,
      ]
        .join(' ')
        .toLowerCase();
      return terms.every((term) => text.includes(term));
    })
    .sort(sortFunction(({ field }) => field.name));

  return (
    <section
      aria-label={title}
      className={`min-w-0 max-w-4xl text-sm [overflow-wrap:anywhere] ${isMap ? 'flex-[3_1_26rem]' : 'flex-[2_1_20rem]'}`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <H3 className="text-base font-semibold">{title}</H3>
        {fields.length > searchThreshold && (
          <Input.Generic
            aria-label={search}
            className="min-w-0 max-w-full flex-1 sm:max-w-64"
            placeholder={search}
            type="search"
            value={query}
            onValueChange={setQuery}
          />
        )}
      </div>
      {isMap && (
        <div className="flex w-fit items-center gap-2 rounded border border-brand-300 bg-[color:var(--form-foreground)] px-3 py-2 font-semibold">
          <TableIcon label={false} name={table.name} />
          {table.name}
        </div>
      )}
      {visible.length === 0 ? (
        <p className="py-3" role="status">
          {commonText.noResults()}
        </p>
      ) : (
        <Ul
          className={
            isMap
              ? 'ml-5 [container-type:inline-size]'
              : 'divide-y divide-gray-200 dark:divide-neutral-700'
          }
        >
          {visible.map(({ field, type }) => (
            <OverviewRow
              field={field}
              href={prefix + field.name}
              key={field.name}
              type={type}
            />
          ))}
        </Ul>
      )}
    </section>
  );
}

function OverviewRow({
  field,
  href,
  type,
}: {
  readonly field: LiteralField | Relationship;
  readonly href: string;
  readonly type: string;
}): JSX.Element {
  const { name, label, isRelationship } = field;
  if (!isRelationship)
    return (
      <li>
        <Link.Default
          className="w-full justify-between rounded px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-neutral-700"
          href={href}
        >
          <span className="min-w-0">
            {name}
            {label !== name && (
              <span className="block text-xs text-gray-600 dark:text-neutral-300">
                {label}
              </span>
            )}
          </span>
          <span className="text-right text-xs text-gray-600 dark:text-neutral-300">
            {type}
          </span>
        </Link.Default>
      </li>
    );

  const { relatedTable } = field;
  const marker = relationshipMarkers[field.type];
  return (
    <li
      className="relative grid grid-cols-2 items-center gap-2 py-1.5 pl-5
        [@container(min-width:26rem)]:grid-cols-[1fr_minmax(6rem,25%)_1.2fr]
        before:absolute before:inset-y-0 before:left-0 before:border-l
        before:border-gray-400 last:before:bottom-1/2
        after:absolute after:left-0 after:top-1/2 after:w-4 after:border-t
        after:border-gray-400 dark:before:border-neutral-500 dark:after:border-neutral-500"
    >
      <div className="min-w-0 [@container(min-width:26rem)]:contents">
        <Link.Default
          className="min-w-0 max-w-full justify-self-start hover:underline"
          href={href}
          title={label}
        >
          <span className="min-w-0">{name}</span>
        </Link.Default>
        <div className="flex flex-col gap-0.5 text-center text-xs font-semibold">
          <div className="flex items-center gap-1 before:flex-1 before:border-t before:border-gray-400 after:flex-1 after:border-t after:border-gray-400 dark:before:border-neutral-500 dark:after:border-neutral-500">
            <span
              aria-hidden
              className={`whitespace-nowrap rounded px-2 text-sm font-bold ${marker.color}`}
              dir="ltr"
            >
              {marker.symbol}
            </span>
          </div>
          <span>{type}</span>
        </div>
      </div>
      <Link.Default
        className="min-w-0 rounded border border-gray-300 bg-[color:var(--form-foreground)] p-2 hover:border-brand-300 dark:border-neutral-600"
        href={`#${relatedTable.name.toLowerCase()}`}
      >
        <TableIcon label={false} name={relatedTable.name} />
        <span>
          {relatedTable.name}
          {relatedTable.name !== relatedTable.label && (
            <span className="block text-xs text-gray-600 dark:text-neutral-300">
              {relatedTable.label}
            </span>
          )}
        </span>
      </Link.Default>
    </li>
  );
}
