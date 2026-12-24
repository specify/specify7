import React from 'react';

import { schemaText } from '../../localization/schema';
import { f } from '../../utils/functools';
import { booleanFormatter } from '../../utils/parser/parse';
import type { RA, RR } from '../../utils/types';
import { getField } from '../DataModel/helpers';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { tables } from '../DataModel/tables';
import { TableIcon } from '../Molecules/TableIcon';
import { localizedRelationshipTypes } from '../SchemaConfig/helpers';
import type { SchemaViewerValue } from './helpers';

export const relationshipColumns = f.store(
  () =>
    ({
      name: getField(tables.SpLocaleContainerItem, 'name').label,
      relatedTable: schemaText.relatedTable(),
      type: getField(tables.SpLocaleContainerItem, 'type').label,
      label: schemaText.caption(),
      otherSideName: schemaText.otherSideName(),
      isDependent: schemaText.dependent(),
      isRequired: getField(tables.SpLocaleContainerItem, 'isRequired').label,
      isHidden: getField(tables.SpLocaleContainerItem, 'isHidden').label,
      isReadOnly: schemaText.readOnly(),
      databaseColumn: schemaText.databaseColumn(),
      description: schemaText.description(),
    }) as const
);

export const getRelationships = (
  table: SpecifyTable
): RA<
  RR<keyof ReturnType<typeof relationshipColumns>, SchemaViewerValue> & {
    readonly name: string;
    readonly relatedTable: readonly [string, JSX.Element];
  }
> =>
  table.relationships.map(
    (field) =>
      ({
        name: field.name,
        label: field.label,
        description: field.getLocalizedDesc(),
        isHidden: booleanFormatter(field.isHidden),
        isReadOnly: booleanFormatter(field.isReadOnly),
        isRequired: booleanFormatter(field.isRequired),
        type: localizedRelationshipTypes[field.type] ?? field.type,
        databaseColumn: field.databaseColumn,
        relatedTable: [
          field.relatedTable.name.toLowerCase(),
          <>
            <TableIcon label={false} name={field.relatedTable.name} />
            {field.relatedTable.name}
          </>,
        ],
        otherSideName: field.otherSideName,
        isDependent: booleanFormatter(field.isDependent()),
      }) as const
  );
