import React from 'react';

import { schemaText } from '../../localization/schema';
import { f } from '../../utils/functools';
import { booleanFormatter } from '../../utils/parser/parse';
import type { RA, RR } from '../../utils/types';
import { formatNumber } from '../Atoms/Internationalization';
import { getField } from '../DataModel/helpers';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { tables } from '../DataModel/tables';
import { javaTypeToHuman } from '../SchemaConfig/helpers';
import type { SchemaViewerValue } from './helpers';

export const fieldColumns = f.store(
  () =>
    ({
      name: getField(tables.SpLocaleContainerItem, 'name').label,
      label: schemaText.caption(),
      type: getField(tables.SpLocaleContainerItem, 'type').label,
      length: schemaText.characterLimit(),
      databaseColumn: schemaText.databaseColumn(),
      isRequired: getField(tables.SpLocaleContainerItem, 'isRequired').label,
      isHidden: getField(tables.SpLocaleContainerItem, 'isHidden').label,
      isReadOnly: schemaText.readOnly(),
      description: schemaText.description(),
    }) as const
);

export const getFields = (
  table: SpecifyTable
): RA<
  RR<keyof ReturnType<typeof fieldColumns>, SchemaViewerValue> & {
    readonly name: string;
  }
> =>
  table.literalFields.map(
    (field) =>
      ({
        name: field.name,
        label: field.label,
        description: field.getLocalizedDesc(),
        isHidden: booleanFormatter(field.isHidden),
        isReadOnly: booleanFormatter(field.isReadOnly),
        isRequired: booleanFormatter(field.isRequired),
        type: javaTypeToHuman(field.type, undefined),
        length: [
          field.length,
          <span className="flex w-full justify-end tabular-nums" key="">
            {f.maybe(field.length, formatNumber)}
          </span>,
        ],
        databaseColumn: field.databaseColumn,
      }) as const
  );
