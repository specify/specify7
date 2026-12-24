import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { schemaText } from '../../localization/schema';
import { icons } from '../Atoms/Icons';
import { genericTables } from '../DataModel/tables';
import { SectionSidebar } from '../Molecules/SectionSidebar';
import { TableIcon } from '../Molecules/TableIcon';
import { locationToState } from '../Router/RouterState';
import { schemaViewerTopId } from './index';

export function SchemaViewerAside({
  activeCategory,
}: {
  readonly activeCategory: number | undefined;
}): JSX.Element {
  const tables = React.useMemo(() => Object.values(genericTables), []);
  const navigate = useNavigate();
  const location = useLocation();
  const isInOverlay =
    typeof locationToState(location, 'BackgroundLocation') === 'object';
  const active =
    activeCategory === undefined
      ? schemaViewerTopId
      : tables[activeCategory]?.name.toLowerCase();
  React.useEffect(() => {
    if (!isInOverlay && activeCategory !== undefined && active !== undefined)
      navigate(`/specify/data-model/#${active}`, { replace: true });
  }, [active, activeCategory, isInOverlay, navigate]);

  const jump = (id: string): void => {
    document.getElementById(id)?.scrollIntoView({ block: 'start' });
    if (!isInOverlay) navigate(`/specify/data-model/#${id}`, { replace: true });
  };
  return (
    <SectionSidebar
      label={schemaText.tables()}
      current={active}
      searchable
      groups={[
        {
          title: schemaText.tables(),
          entries: [
            {
              id: schemaViewerTopId,
              label: schemaText.goToTop(),
              icon: icons.viewList,
              href: '#' + schemaViewerTopId,
              onSelect: (): void => jump(schemaViewerTopId),
            },
            ...tables.map((table) => {
              const id = table.name.toLowerCase();
              return {
                id,
                label: table.name,
                caption: table.label,
                icon: <TableIcon label={false} name={table.name} />,
                href: '#' + id,
                onSelect: (): void => jump(id),
              };
            }),
          ],
        },
      ]}
    />
  );
}
