import React from 'react';

import { commonText } from '../../localization/common';
import { schemaText } from '../../localization/schema';
import { localized } from '../../utils/types';
import { Input, Label, Select } from '../Atoms/Form';
import { Link } from '../Atoms/Link';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { fieldColumns, getFields } from './Fields';
import { getRelationships, relationshipColumns } from './Relationships';
import { SchemaViewerTableList } from './TableList';

export type MemberFilter = {
  readonly query: string;
  readonly showHidden: boolean;
  readonly dependency: string;
};

const defaults = { query: '', showHidden: true, dependency: '' };

export function Members({
  table,
  section,
  member,
  filter = defaults,
  onFilter,
}: {
  readonly table: SpecifyTable;
  readonly section: 'fields' | 'relationships';
  readonly member?: string;
  readonly filter?: MemberFilter;
  readonly onFilter: (value: MemberFilter) => void;
}): JSX.Element {
  const relationships = section === 'relationships';
  const target = React.useRef<HTMLAnchorElement>(null);
  const prefix = `#${table.name.toLowerCase()}/${section}/`;
  const title = relationships
    ? schemaText.relationships()
    : schemaText.fields();
  const matches = (name: string): boolean =>
    name.toLowerCase() === member?.toLowerCase();
  const unknownMember =
    member !== undefined &&
    !table.fields.some(
      (field) => field.isRelationship === relationships && matches(field.name)
    );
  const terms = filter.query.trim().toLowerCase().split(/\s+/u);
  const visible = new Set(
    table.fields
      .filter((field) => {
        if (field.isRelationship !== relationships) return false;
        if (!filter.showHidden && field.isHidden) return false;
        if (
          filter.dependency !== '' &&
          field.isDependent() !== (filter.dependency === 'dependent')
        )
          return false;
        const text = [
          field.name,
          field.label,
          field.databaseColumn,
          field.getLocalizedDesc(),
          ...(field.isRelationship
            ? [
                field.relatedTable.name,
                field.relatedTable.label,
                field.otherSideName,
              ]
            : []),
        ]
          .join(' ')
          .toLowerCase();
        return terms.every((term) => text.includes(term));
      })
      .map(({ name }) => name)
  );
  const fieldName = (name: string) =>
    [
      name,
      <Link.Default
        aria-current={matches(name) ? 'location' : undefined}
        className="scroll-mt-16"
        forwardRef={matches(name) ? target : undefined}
        href={prefix + name}
        key={name}
      >
        {localized(name)}
      </Link.Default>,
    ] as const;
  React.useLayoutEffect(() => {
    target.current?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  }, [member]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Input.Generic
          aria-label={commonText.searchFor({ resource: title })}
          className="min-w-0 sm:max-w-xs"
          placeholder={commonText.searchFor({ resource: title })}
          type="search"
          value={filter.query}
          onValueChange={(query): void => onFilter({ ...filter, query })}
        />
        <Label.Inline>
          <Input.Checkbox
            checked={filter.showHidden}
            onValueChange={(showHidden): void =>
              onFilter({ ...filter, showHidden })
            }
          />
          {schemaText.showHidden()}
        </Label.Inline>
        {relationships && (
          <Select
            aria-label={schemaText.dependent()}
            className="w-auto"
            value={filter.dependency}
            onValueChange={(dependency): void =>
              onFilter({ ...filter, dependency })
            }
          >
            <option value="">{schemaText.relationships()}</option>
            <option value="dependent">{schemaText.dependent()}</option>
            <option value="independent">{schemaText.independent()}</option>
          </Select>
        )}
      </div>
      {unknownMember && (
        <p role="status">
          {commonText.noResults()} {member}
        </p>
      )}
      {visible.size === 0 ? (
        <p role="status">{commonText.noResults()}</p>
      ) : relationships ? (
        <SchemaViewerTableList
          data={getRelationships(table)
            .filter(({ name }) => visible.has(name))
            .map((row) => ({
              ...row,
              name: fieldName(row.name),
              relatedTable: [
                row.relatedTable[0],
                <Link.Default href={`#${row.relatedTable[0]}`} key="">
                  {row.relatedTable[1]}
                </Link.Default>,
              ] as const,
            }))}
          getLink={undefined}
          headers={relationshipColumns()}
          selected={member}
          sortName="schemaViewerRelationships"
        />
      ) : (
        <SchemaViewerTableList
          data={getFields(table)
            .filter(({ name }) => visible.has(name))
            .map((row) => ({ ...row, name: fieldName(row.name) }))}
          getLink={undefined}
          headers={fieldColumns()}
          selected={member}
          sortName="schemaViewerFields"
        />
      )}
    </>
  );
}
