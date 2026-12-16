import React from 'react';

import { commonText } from '../../localization/common';
import { resourcesText } from '../../localization/resources';
import { schemaText } from '../../localization/schema';
import { ajax } from '../../utils/ajax';
import {
  fieldFormatterToParser,
  getValidationAttributes,
} from '../../utils/parser/definitions';
import { parseValue } from '../../utils/parser/parse';
import type { GetSet, RA } from '../../utils/types';
import { ErrorMessage } from '../Atoms';
import { Button } from '../Atoms/Button';
import { className } from '../Atoms/className';
import { Input, Label } from '../Atoms/Form';
import type { AnySchema } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { parseJavaClassName } from '../DataModel/resource';
import type { LiteralField, Relationship } from '../DataModel/specifyField';
import { genericTables } from '../DataModel/tables';
import { softError } from '../Errors/assert';
import { ResourceMapping } from '../Formatters/Components';
import { ResourcePreview } from '../Formatters/Preview';
import { hasTablePermission } from '../Permissions/helpers';
import type { MappingLineData } from '../WbPlanView/navigator';
import type { UiFormatter } from '.';
import { getUiFormatters, resolveFieldFormatter } from '.';
import { FieldFormatterParts } from './Parts';
import type { FieldFormatter } from './spec';

export function FieldFormatterElement({
  item,
}: {
  readonly item: GetSet<FieldFormatter>;
}): JSX.Element {
  const [fieldFormatter] = item;
  const canEditParts =
    fieldFormatter.external === undefined && fieldFormatter.table !== undefined;
  const numericCatalog =
    fieldFormatter.external !== undefined &&
    parseJavaClassName(fieldFormatter.external) ===
      'CatalogNumberUIFieldFormatter';
  return (
    <>
      <FieldPicker fieldFormatter={item} />
      {canEditParts || numericCatalog ? (
        <FieldFormatterParts fieldFormatter={item} />
      ) : (
        <ErrorMessage>{resourcesText.editorNotAvailable()}</ErrorMessage>
      )}
      <FieldFormatterPreview fieldFormatter={fieldFormatter} />
    </>
  );
}

function FieldPicker({
  fieldFormatter: [fieldFormatter, setFieldFormatter],
}: {
  readonly fieldFormatter: GetSet<FieldFormatter>;
}): JSX.Element | null {
  const openIndex = React.useState<number | undefined>(undefined);
  const mapping = React.useMemo(
    () => (fieldFormatter.field === undefined ? [] : [fieldFormatter.field]),
    [fieldFormatter.field]
  );
  return fieldFormatter.table === undefined ? null : (
    <div className={className.label}>
      {schemaText.field()}
      <ResourceMapping
        fieldFilter={excludeNonLiteral}
        isRequired
        mapping={[
          mapping,
          (mapping): void => {
            if (mapping !== undefined && mapping?.length > 1)
              softError('Expected mapping length to be no more than 1');
            const field = mapping?.[0];
            if (field?.isRelationship === true) {
              softError(
                'Did not expect relationship field in field formatter mapping'
              );
            } else {
              setFieldFormatter({ ...fieldFormatter, field });
            }
          },
        ]}
        openIndex={openIndex}
        table={fieldFormatter.table}
      />
    </div>
  );
}

const excludeNonLiteral = (mappingData: MappingLineData): MappingLineData => ({
  ...mappingData,
  fieldsData: Object.fromEntries(
    Object.entries(mappingData.fieldsData).filter(([name, fieldData]) => {
      if (fieldData.tableName !== undefined) return false;
      const field: LiteralField | Relationship | undefined =
        mappingData.tableName === undefined
          ? undefined
          : genericTables[mappingData.tableName].field[name];
      if (field === undefined) return false;
      return (
        !field.isReadOnly && !field.isVirtual && !field.overrides.isReadOnly
      );
    })
  ),
});

// The server previews the saved definition by name, never the editor draft.
function sequenceDefinition(formatter: UiFormatter): string {
  return JSON.stringify(
    formatter.variants.map(({ parts }) =>
      parts.map((part) => [part, part.regex])
    )
  );
}

function FieldFormatterPreview({
  fieldFormatter,
}: {
  readonly fieldFormatter: FieldFormatter;
}): JSX.Element | null {
  const resolvedFormatter = React.useMemo(
    () => resolveFieldFormatter(fieldFormatter, 0),
    [fieldFormatter]
  );
  const saved = getUiFormatters()[fieldFormatter.name];
  const canPreviewSequence =
    saved !== undefined &&
    resolvedFormatter !== undefined &&
    saved.table === fieldFormatter.table &&
    saved.field === fieldFormatter.field &&
    sequenceDefinition(saved) === sequenceDefinition(resolvedFormatter);
  const doFormatting = React.useCallback(
    (resources: RA<SpecifyResource<AnySchema>>) =>
      resources.map((resource) =>
        formatterToPreview(resource, fieldFormatter, resolvedFormatter)
      ),
    [fieldFormatter, resolvedFormatter]
  );
  return typeof fieldFormatter.table === 'object' &&
    hasTablePermission(fieldFormatter.table.name, 'read') ? (
    <>
      {canPreviewSequence &&
        fieldFormatter.field !== undefined &&
        resolvedFormatter?.sequencePlaceholders.map((placeholder, index) => (
          <NextValuePreview
            key={JSON.stringify([
              fieldFormatter.name,
              fieldFormatter.field?.name,
              placeholder,
              index,
            ])}
            formatterName={fieldFormatter.name}
            placeholder={placeholder}
            showPlaceholder={resolvedFormatter.sequencePlaceholders.length > 1}
          />
        ))}
      <FieldFormatterPreviewField
        field={fieldFormatter.field}
        resolvedFormatter={resolvedFormatter}
      />
      <ResourcePreview
        doFormatting={doFormatting}
        table={fieldFormatter.table}
      />
    </>
  ) : null;
}

function NextValuePreview({
  formatterName,
  showPlaceholder,
  placeholder,
}: {
  readonly formatterName: string;
  readonly showPlaceholder: boolean;
  readonly placeholder: string;
}): JSX.Element {
  const [value, setValue] = React.useState<string | null>();
  const [isLoading, setIsLoading] = React.useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button.Small
        disabled={isLoading}
        onClick={(): void => {
          setIsLoading(true);
          const query = new URLSearchParams({
            formatter: formatterName,
            placeholder,
          });
          ajax<{ readonly value: string | null }>(
            `/series/next_autonumber/?${query.toString()}`,
            {
              headers: { Accept: 'application/json' },
              cache: 'no-store',
              errorMode: 'silent',
            }
          )
            .then(({ data }) => setValue(data.value))
            .finally(() => setIsLoading(false))
            .catch(() => setValue(null));
        }}
      >
        {resourcesText.previewNextValue()}{' '}
        {showPlaceholder && <code>{placeholder}</code>}
      </Button.Small>
      <span aria-live="polite">
        {isLoading ? (
          commonText.loading()
        ) : value === null ? (
          resourcesText.nextValueUnavailable()
        ) : value === undefined ? undefined : (
          <code>{value}</code>
        )}
      </span>
    </div>
  );
}

function formatterToPreview(
  resource: SpecifyResource<AnySchema>,
  fieldFormatter: FieldFormatter,
  resolvedFormatter: UiFormatter | undefined
): string {
  if (resolvedFormatter === undefined)
    return resourcesText.formatterPreviewUnavailable();

  const field = fieldFormatter.field;
  if (field === undefined) return '';

  const value = String(resource.get(field.name) ?? '');
  if (value.length === 0) return resolvedFormatter.defaultValue;

  const formatted = resolvedFormatter.format(value);
  return formatted ?? `${value} ${resourcesText.nonConformingInline()}`;
}

export function FieldFormatterPreviewField({
  field,
  resolvedFormatter,
}: {
  readonly field: LiteralField | undefined;
  readonly resolvedFormatter: UiFormatter | undefined;
}): JSX.Element | null {
  const [value, setValue] = React.useState<string>('');
  const parser = React.useMemo(
    () =>
      resolvedFormatter === undefined
        ? { type: 'text' as const }
        : {
            ...fieldFormatterToParser(field ?? {}, resolvedFormatter),
            whiteSpaceSensitive: field?.whiteSpaceSensitive,
          },
    [field, resolvedFormatter]
  );

  const validationAttributes = getValidationAttributes({
    ...parser,
    pattern: undefined,
  });
  return resolvedFormatter === undefined ? null : (
    <div>
      <Label.Block>
        {resourcesText.exampleField()}
        <Input.Generic
          type="text"
          value={value}
          onValueChange={setValue}
          {...validationAttributes}
          required={false}
        />
      </Label.Block>
      <div aria-live="polite">
        {value !== '' && !parseValue(parser, undefined, value).isValid && (
          <ErrorMessage>{resourcesText.nonConformingInline()}</ErrorMessage>
        )}
      </div>
    </div>
  );
}
