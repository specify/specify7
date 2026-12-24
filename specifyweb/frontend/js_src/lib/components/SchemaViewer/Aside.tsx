import React from 'react';

import { schemaText } from '../../localization/schema';
import { userText } from '../../localization/user';
import { icons } from '../Atoms/Icons';
import { genericTables } from '../DataModel/tables';
import { type SectionEntry, SectionSidebar } from '../Molecules/SectionSidebar';
import { TableIcon } from '../Molecules/TableIcon';
import { type SchemaMatch, createSchemaSearch } from './search';

export const SchemaViewerAside = React.memo(function SchemaViewerAside({
  current,
  onNavigate: handleNavigate,
}: {
  readonly current: string;
  readonly onNavigate: (id: string) => void;
}): JSX.Element {
  const [query, setQuery] = React.useState('');
  const search = React.useMemo(
    () => createSchemaSearch(Object.values(genericTables)),
    []
  );
  const results = React.useMemo(() => search(query), [search, query]);
  const entry = ({ id, label, caption, table }: SchemaMatch): SectionEntry => ({
    id,
    label,
    caption,
    icon: <TableIcon label={false} name={table.name} />,
    href: `#${id}`,
    onSelect: (): void => handleNavigate(id),
  });
  const groups = [
    {
      title: schemaText.tables(),
      entries: [
        ...(query.trim() === ''
          ? [
              {
                id: 'tables',
                label: userText.allTables(),
                icon: icons.viewList,
                href: '#tables',
                onSelect: (): void => handleNavigate('tables'),
              },
            ]
          : []),
        ...results.tables.map(entry),
      ],
    },
    { title: schemaText.fields(), entries: results.fields.map(entry) },
    {
      title: schemaText.relationships(),
      entries: results.relationships.map(entry),
    },
  ].filter(({ entries }) => entries.length > 0);
  const active = current.toLowerCase();
  const selected = [...results.fields, ...results.relationships].find(
    ({ id }) => id.toLowerCase() === active
  );
  return (
    <SectionSidebar
      current={selected?.id ?? active.split('/')[0]}
      groups={groups}
      label={schemaText.tables()}
      searchable={{
        label: schemaText.searchSchema(),
        query,
        onChange: setQuery,
        notice: results.truncated ? schemaText.refineSearch() : undefined,
      }}
    />
  );
});
