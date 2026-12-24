import React from 'react';

import { commonText } from '../../localization/common';
import { schemaText } from '../../localization/schema';
import { f } from '../../utils/functools';
import type { IR, RA } from '../../utils/types';
import { H2 } from '../Atoms';
import { Button } from '../Atoms/Button';
import { genericTables } from '../DataModel/tables';
import { fieldColumns, getFields } from './Fields';
import type { SchemaViewerValue } from './helpers';
import { getRelationships, relationshipColumns } from './Relationships';
import { getSchemaViewerTables, schemaViewerTableColumns } from './Table';

/* Internal jumps leave the #all route intact for browser Find and Print. */
function jumpTo(name: string): void {
  const target = document.getElementById(`schema-all-${name}`);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView?.();
}

// Extract the raw value to avoid rendering thousands of SVG icons and wrappers.
const raw = (cell: SchemaViewerValue): boolean | number | string | undefined =>
  typeof cell === 'object' ? cell[0] : cell;

const tableNames = f.store(() =>
  Object.fromEntries(
    Object.keys(genericTables).map((name) => [name.toLowerCase(), name])
  )
);

function ReferenceTable({
  title,
  headers,
  rows,
}: {
  readonly title: string;
  readonly headers: IR<string>;
  readonly rows: RA<IR<SchemaViewerValue>>;
}): JSX.Element {
  const columns = Object.keys(headers);
  return (
    <table className="mt-3 w-full min-w-[48rem] border-collapse text-left [overflow-wrap:anywhere] print:min-w-0 print:table-fixed">
      <caption className="mb-1 text-left font-semibold">{title}</caption>
      <thead>
        <tr>
          {columns.map((column) => (
            <th
              className="border bg-gray-100 p-1 dark:bg-neutral-800"
              key={column}
              scope="col"
            >
              {headers[column]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            className="break-inside-avoid align-top"
            key={String(raw(row.name))}
          >
            {columns.map((column) => {
              const cell = row[column];
              const value = raw(cell);
              const isLink =
                column === 'relatedTable' ||
                (column === 'name' && typeof cell === 'object');
              return (
                <td className="border p-1" key={column}>
                  {isLink && typeof value === 'string' ? (
                    <Button.LikeLink
                      className="underline print:no-underline"
                      onClick={(): void => jumpTo(value)}
                    >
                      <>{tableNames()[value]}</>
                    </Button.LikeLink>
                  ) : (
                    value
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const FullSchema = React.memo(function FullSchema(): JSX.Element {
  return (
    <article className="space-y-8 text-sm print:text-[8pt]">
      <div id="schema-all-tables" tabIndex={-1}>
        <ReferenceTable
          headers={schemaViewerTableColumns()}
          rows={getSchemaViewerTables()}
          title={schemaText.tables()}
        />
      </div>
      {Object.values(genericTables).map((table) => {
        const scope = table.getScopingRelationship()?.relatedTable.name;
        return (
          <section
            id={`schema-all-${table.name.toLowerCase()}`}
            key={table.name}
            tabIndex={-1}
          >
            <div className="flex flex-wrap items-baseline gap-x-4 break-after-avoid">
              <H2 className="text-lg">{table.name}</H2>
              {table.label !== table.name && <span>{table.label}</span>}
              <span>
                {commonText.colonLine({
                  label: schemaText.tableId(),
                  value: String(table.tableId),
                })}
              </span>
              <span>
                {commonText.colonLine({
                  label: schemaText.idField(),
                  value: table.idField.name,
                })}
              </span>
              {scope !== undefined && (
                <span>
                  {commonText.colonLine({
                    label: schemaText.scope(),
                    value: scope,
                  })}
                </span>
              )}
              <Button.LikeLink
                className="print:hidden"
                onClick={(): void => jumpTo('tables')}
              >
                {schemaText.goToTop()}
              </Button.LikeLink>
            </div>
            <ReferenceTable
              headers={fieldColumns()}
              rows={getFields(table)}
              title={schemaText.fields()}
            />
            <ReferenceTable
              headers={relationshipColumns()}
              rows={getRelationships(table)}
              title={schemaText.relationships()}
            />
          </section>
        );
      })}
    </article>
  );
});
