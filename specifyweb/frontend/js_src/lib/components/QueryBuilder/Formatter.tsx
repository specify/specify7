import React from 'react';

import { usePromise } from '../../hooks/useAsyncState';
import { useId } from '../../hooks/useId';
import { commonText } from '../../localization/common';
import { queryText } from '../../localization/query';
import { resourcesText } from '../../localization/resources';
import type { RA } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { Select } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import { schema } from '../DataModel/schema';
import type { LiteralField } from '../DataModel/specifyField';
import type { Tables } from '../DataModel/types';
import { getUiFormatters } from '../FieldFormatters';
import { fetchFormatters } from '../Formatters/formatters';
import { customSelectElementBackground } from '../WbPlanView/CustomSelectElement';
import { getTable } from '../DataModel/tables';
import { IsQueryBasicContext } from './Context';
import { getDefaultQueryFormat } from './helpers';

type SimpleFormatter = {
  readonly name: string;
  readonly title: string;
  readonly isDefault: boolean;
};

export function QueryFieldRecordFormatter({
  type,
  tableName,
  formatter,
  formatSelectionRequest,
  usedFormats,
  onChange: handleChange,
}: {
  readonly type: 'aggregator' | 'formatter';
  readonly tableName: keyof Tables;
  readonly formatter: string | undefined;
  readonly formatSelectionRequest?: number;
  readonly usedFormats?: ReadonlySet<string>;
  readonly onChange: ((formatter: string | undefined) => void) | undefined;
}): JSX.Element | null {
  const [formatters] = usePromise(fetchFormatters, false);
  const availableFormatters = React.useMemo<
    RA<SimpleFormatter> | undefined
  >(() => {
    if (formatters === undefined) return undefined;
    const available = [
      ...(type === 'formatter'
        ? formatters.formatters
        : formatters.aggregators),
    ]
      .filter(({ table }) => table?.name === tableName)
      .map(({ name, title = name, isDefault }) => ({ name, title, isDefault }));
    const defaultName = getDefaultQueryFormat(
      available,
      type === 'formatter' ? getTable(tableName)?.getFormat() : undefined,
      type === 'formatter'
    );
    return available.map((formatter) => ({
      ...formatter,
      isDefault: formatter.name === defaultName,
    }));
  }, [type, formatters, tableName]);

  return (
    <FormatSelect
      availableFormatters={availableFormatters}
      currentFormat={formatter}
      formatSelectionRequest={formatSelectionRequest}
      usedFormats={usedFormats}
      onChange={handleChange}
    />
  );
}

export function QueryFieldFormatSelection({
  field,
  formatter,
  variant,
  onChange,
}: {
  readonly field: LiteralField;
  readonly formatter: string | undefined;
  readonly variant: number;
  readonly onChange?: (name: string | undefined, variant: number) => void;
}): JSX.Element | null {
  const definitions = getUiFormatters();
  const defaultName = field.getFormat();
  const choices = React.useMemo(() => {
    const names = new Map<string, string[]>();
    if (defaultName) names.set(defaultName, []);
    if (
      field.table.name === 'CollectionObject' &&
      field.name === 'catalogNumber' &&
      Object.keys(schema.collectionObjectTypeCatalogNumberFormats).length > 0
    ) {
      for (const [uri, override] of Object.entries(
        schema.collectionObjectTypeCatalogNumberFormats
      )) {
        const name = override ?? defaultName;
        if (!name) continue;
        const type = schema.collectionObjectTypeNames[uri];
        const types = names.get(name) ?? [];
        if (type) types.push(type);
        names.set(name, types);
      }
      // Keep previously saved selections even if no type currently uses them.
      if (formatter && definitions[formatter] && !names.has(formatter))
        names.set(formatter, []);
    } else {
      for (const [name, definition] of Object.entries(definitions))
        if (definition.field === field) names.set(name, []);
    }

    return Array.from(names).flatMap(([name, types]) => {
      const definition = definitions[name];
      const typeNames = types.join(', ');
      const labels = definition?.hasAlternatives
        ? definition.variants.map((variant) => variant.formatLabel)
        : [definition?.placeholder || commonText.none()];
      return labels.map((label, index) => ({
        name: index === 0 ? name : `${name}:${index}`,
        title: typeNames ? `${label} (${typeNames})` : label,
        isDefault: name === defaultName && index === 0,
        formatter: name,
        variant: index,
      }));
    });
  }, [field, defaultName, definitions, formatter]);
  const selected = choices.find(
    (choice) =>
      choice.formatter === (formatter ?? defaultName) &&
      choice.variant === variant
  );
  return (
    <FormatSelect
      availableFormatters={choices}
      currentFormat={selected?.name ?? formatter}
      showSingular={
        Boolean(formatter && !selected) ||
        (!defaultName && choices.length === 1)
      }
      onChange={
        onChange &&
        ((key) => {
          const choice = choices.find(({ name }) => name === key);
          onChange(choice?.formatter, choice?.variant ?? 0);
        })
      }
    />
  );
}

function FormatSelect({
  availableFormatters,
  currentFormat,
  formatSelectionRequest,
  usedFormats,
  showSingular = false,
  onChange: handleChange,
}: {
  readonly availableFormatters: RA<SimpleFormatter> | undefined;
  readonly currentFormat: string | undefined;
  readonly formatSelectionRequest?: number;
  readonly usedFormats?: ReadonlySet<string>;
  readonly showSingular?: boolean;
  readonly onChange: ((formatter: string | undefined) => void) | undefined;
}): JSX.Element | null {
  const [formatterSelectIsOpen, setFormatterSelect] = React.useState(false);

  React.useEffect(() => {
    if (
      formatSelectionRequest !== undefined &&
      (availableFormatters?.length ?? 0) > 1
    )
      setFormatterSelect(true);
  }, [availableFormatters, formatSelectionRequest]);

  const id = useId('formatters-selection');
  const isBasic = React.useContext(IsQueryBasicContext);
  const selected = availableFormatters?.find(
    ({ name }) => name === currentFormat
  );

  return availableFormatters === undefined ? (
    typeof currentFormat === 'string' ? (
      <>{commonText.loading()}</>
    ) : null
  ) : showSingular || availableFormatters.length > 1 ? (
    <>
      <Button.Small
        aria-controls={formatterSelectIsOpen ? id('list') : undefined}
        aria-label={queryText.chooseFormatter()}
        className={`${
          selected?.isDefault ||
          currentFormat === undefined ||
          currentFormat === ''
            ? 'bg-white dark:bg-neutral-600'
            : 'bg-yellow-250 dark:bg-yellow-900 '
        }`}
        title={queryText.chooseFormatter()}
        onClick={() => setFormatterSelect(!formatterSelectIsOpen)}
      >
        {icons.cog}
      </Button.Small>
      {formatterSelectIsOpen && (
        <div className={isBasic ? 'min-w-0 max-w-[min(45%,22rem)]' : undefined}>
          <Select
            aria-label={queryText.chooseFormatter()}
            title={selected?.title}
            className={`${customSelectElementBackground} truncate`}
            disabled={handleChange === undefined}
            id={id('list')}
            value={currentFormat ?? ''}
            onValueChange={handleChange}
          >
            <option
              value=""
              disabled={
                usedFormats?.has('') ||
                usedFormats?.has(
                  availableFormatters.find(({ isDefault }) => isDefault)
                    ?.name ?? ''
                )
              }
            />
            {availableFormatters.map((formatter, index) => (
              <option
                key={index}
                value={formatter.name}
                disabled={
                  usedFormats?.has(formatter.name) ||
                  (formatter.isDefault && usedFormats?.has(''))
                }
              >
                {`${formatter.title}${formatter.isDefault ? ` ${resourcesText.defaultInline()}` : ''}`}
              </option>
            ))}
            {currentFormat !== undefined &&
            currentFormat !== '' &&
            !selected ? (
              <option key="invalidFormat" value={currentFormat}>
                {queryText.invalidPicklistValue({ value: currentFormat })}
              </option>
            ) : undefined}
          </Select>
        </div>
      )}
    </>
  ) : null;
}
