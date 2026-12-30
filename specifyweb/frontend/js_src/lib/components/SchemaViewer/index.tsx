import React from 'react';

import { schemaText } from '../../localization/schema';
import { welcomeText } from '../../localization/welcome';
import { Container, H2 } from '../Atoms';
import { Button } from '../Atoms/Button';
import { Link } from '../Atoms/Link';
import type { Tables } from '../DataModel/types';
import { softFail } from '../Errors/Crash';
import { getSystemInfo } from '../InitialContext/systemInfo';
import { downloadFile } from '../Molecules/FilePicker';
import { useTopChild } from '../Preferences/useTopChild';
import { SchemaViewerAside } from './Aside';
import { schemaToTsv } from './schemaToTsv';
import {
  getSchemaViewerTables,
  SchemaViewerTable,
  schemaViewerTableColumns,
} from './Table';
import { SchemaViewerTableList } from './TableList';

export const schemaViewerTopId = 'tables';

export function SchemaViewer(): JSX.Element {
  const tables = React.useMemo(getSchemaViewerTables, []);
  const { visibleChild, forwardRefs, scrollContainerRef } = useTopChild();

  // Scroll to hash target after render
  React.useEffect(() => {
    if (window.location.hash) {
      setTimeout(() => {
        const id = window.location.hash.slice(1);
        const target = document.getElementById(id);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth' });
        }
      }, 100);
    }
  }, [tables]);

  return (
    <Container.Full className="h-full pt-0">
      <div className="flex flex-wrap items-center gap-2 pt-4">
        <H2 className="text-2xl">{welcomeText.schemaVersion()}</H2>
        <H2 className="text-xl">{getSystemInfo().version}</H2>
        <span className="-ml-2 flex-1" />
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
              `${schemaText.schemaExportFileName()} - ${
                getSystemInfo().version
              }.tsv`,
              schemaToTsv()
            ).catch(softFail)
          }
        >
          {schemaText.downloadAsTsv()}
        </Button.Info>
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-hidden md:flex-row">
        <SchemaViewerAside activeCategory={visibleChild} />
        <div
          className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-auto"
          ref={scrollContainerRef}
        >
          <div id={schemaViewerTopId}>
            <SchemaViewerTableList
              data={tables}
              getLink={({ name }): string => `#${name[0]}`}
              headers={schemaViewerTableColumns()}
              sortName="schemaViewerTables"
            />
          </div>
          {tables.map(({ name }, index) => (
            <SchemaViewerTable
              forwardRef={forwardRefs?.bind(undefined, index)}
              key={index}
              tableName={name[0] as keyof Tables}
            />
          ))}
        </div>
      </div>
    </Container.Full>
  );
}
