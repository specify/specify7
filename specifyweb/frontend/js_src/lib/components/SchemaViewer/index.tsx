import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { commonText } from '../../localization/common';
import { schemaText } from '../../localization/schema';
import { userText } from '../../localization/user';
import { welcomeText } from '../../localization/welcome';
import type { IR } from '../../utils/types';
import { Container, H2 } from '../Atoms';
import { Button } from '../Atoms/Button';
import { Input, Label } from '../Atoms/Form';
import { Link } from '../Atoms/Link';
import { genericTables } from '../DataModel/tables';
import { softFail } from '../Errors/Crash';
import { getSystemInfo } from '../InitialContext/systemInfo';
import { downloadFile } from '../Molecules/FilePicker';
import { SchemaViewerAside } from './Aside';
import { FullSchema } from './FullSchema';
import type { MemberFilter } from './Members';
import { schemaToTsv } from './schemaToTsv';
import {
  getSchemaViewerTables,
  SchemaViewerTable,
  schemaViewerTableColumns,
} from './Table';
import { SchemaViewerTableList } from './TableList';

const handlePrint = (): void => {
  window.print();
};

export function SchemaViewer(): JSX.Element {
  const location = useLocation();
  const navigate = useNavigate();
  const current = location.hash.slice(1) || 'tables';
  const [name, section, member] = current.split('/');
  const table = Object.values(genericTables).find(
    (item) => item.name.toLowerCase() === name.toLowerCase()
  );
  const [filters, setFilters] = React.useState<IR<MemberFilter>>({});
  const [showSystem, setShowSystem] = React.useState(true);
  const [showHidden, setShowHidden] = React.useState(true);
  // A direct link must reveal its row even if the tab previously filtered it out.
  const filterKey = member === undefined ? current : location.key;

  const jump = React.useCallback(
    (id: string): void => {
      if (current !== id) navigate(`/specify/data-model/#${id}`);
      else if (member !== undefined)
        navigate(`/specify/data-model/#${id}`, { replace: true });
    },
    [current, member, navigate]
  );

  return (
    <Container.Full
      className="h-full min-h-0 pt-0 print:!h-auto"
      onClick={(event): void => {
        // Route hash links through the same history as sidebar selections.
        if (
          event.defaultPrevented ||
          event.metaKey ||
          event.shiftKey ||
          event.ctrlKey ||
          event.altKey
        )
          return;
        const anchor = (event.target as Element).closest('a');
        const href = anchor?.getAttribute('href');
        if (href?.startsWith('#') === true) {
          event.preventDefault();
          jump(href.slice(1));
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-2 pt-4">
        <H2 className="mr-auto text-xl">
          {welcomeText.schemaVersion()} {getSystemInfo().version}
        </H2>
        {current === 'all' && (
          <Button.Info className="print:hidden" onClick={handlePrint}>
            {schemaText.print()}
          </Button.Info>
        )}
        <Link.Secondary
          className="print:hidden"
          href={current === 'all' ? '#tables' : '#all'}
        >
          {current === 'all' ? userText.allTables() : schemaText.fullSchema()}
        </Link.Secondary>
        <Link.Info
          className="print:hidden"
          download
          href="/context/datamodel.json"
        >
          {schemaText.downloadAsJson()}
        </Link.Info>
        <Button.Info
          className="print:hidden"
          onClick={(): void =>
            void downloadFile(
              `${schemaText.schemaExportFileName()} - ${getSystemInfo().version}.tsv`,
              schemaToTsv()
            ).catch(softFail)
          }
        >
          {schemaText.downloadAsTsv()}
        </Button.Info>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row print:block">
        <SchemaViewerAside current={current} onNavigate={jump} />
        <div
          className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-auto print:block print:overflow-visible"
          key={name}
        >
          {current === 'all' ? (
            <FullSchema />
          ) : table === undefined ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <H2 className="mr-auto text-xl">{userText.allTables()}</H2>
                <Label.Inline>
                  <Input.Checkbox
                    checked={showHidden}
                    onValueChange={setShowHidden}
                  />
                  {schemaText.showHidden()}
                </Label.Inline>
                <Label.Inline>
                  <Input.Checkbox
                    checked={showSystem}
                    onValueChange={setShowSystem}
                  />
                  {schemaText.showSystemTables()}
                </Label.Inline>
              </div>
              {current !== 'tables' && (
                <p role="status">
                  {commonText.noResults()} {name}
                </p>
              )}
              <Directory showHidden={showHidden} showSystem={showSystem} />
            </>
          ) : (
            <SchemaViewerTable
              filter={filters[filterKey]}
              member={member}
              section={section}
              table={table}
              onFilter={(filter): void =>
                setFilters((previous) => ({ ...previous, [filterKey]: filter }))
              }
            />
          )}
        </div>
      </div>
    </Container.Full>
  );
}

function Directory({
  showHidden,
  showSystem,
}: {
  readonly showHidden: boolean;
  readonly showSystem: boolean;
}): JSX.Element {
  const data = React.useMemo(
    () =>
      getSchemaViewerTables(
        Object.values(genericTables).filter(
          (table) =>
            (showHidden || !table.isHidden) && (showSystem || !table.isSystem)
        )
      ),
    [showHidden, showSystem]
  );
  return (
    <SchemaViewerTableList
      data={data}
      getLink={({ name }): string => `#${name[0]}`}
      headers={schemaViewerTableColumns()}
      sortName="schemaViewerTables"
    />
  );
}
