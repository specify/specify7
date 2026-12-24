import React from 'react';

import { schemaText } from '../../localization/schema';
import { userText } from '../../localization/user';
import { icons } from '../Atoms/Icons';
import { genericTables } from '../DataModel/tables';
import { SectionSidebar } from '../Molecules/SectionSidebar';
import { TableIcon } from '../Molecules/TableIcon';

export const SchemaViewerAside = React.memo(function SchemaViewerAside({
  current,
  onNavigate: handleNavigate,
}: {
  readonly current: string;
  readonly onNavigate: (id: string) => void;
}): JSX.Element {
  const tables = React.useMemo(() => Object.values(genericTables), []);
  return (
    <SectionSidebar
      label={schemaText.tables()}
      current={current.toLowerCase().split('/')[0]}
      searchable
      groups={[
        {
          title: schemaText.tables(),
          entries: [
            {
              id: 'tables',
              label: userText.allTables(),
              icon: icons.viewList,
              href: '#tables',
              onSelect: (): void => handleNavigate('tables'),
            },
            ...tables.map((table) => {
              const id = table.name.toLowerCase();
              return {
                id,
                label: table.name,
                caption: table.label,
                icon: <TableIcon label={false} name={table.name} />,
                href: '#' + id,
                onSelect: (): void => handleNavigate(id),
              };
            }),
          ],
        },
      ]}
    />
  );
});
