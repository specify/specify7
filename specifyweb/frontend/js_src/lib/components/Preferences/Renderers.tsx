/**
 * Renderers for a preference item.
 * Most use the default renderes, but there are some exceptions
 */

import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';

import { usePromise } from '../../hooks/useAsyncState';
import { useTriggerState } from '../../hooks/useTriggerState';
import { useValidation } from '../../hooks/useValidation';
import { commonText } from '../../localization/common';
import { headerText } from '../../localization/header';
import { preferencesText } from '../../localization/preferences';
import { statsText } from '../../localization/stats';
import { welcomeText } from '../../localization/welcome';
import { getAvailableFonts } from '../../utils/fonts';
import { f } from '../../utils/functools';
import {
  getValidationAttributes,
  mergeParsers,
  parserFromType,
} from '../../utils/parser/definitions';
import { parseValue } from '../../utils/parser/parse';
import type { RA } from '../../utils/types';
import { Input, Select, Textarea } from '../Atoms/Form';
import { ReadOnlyContext } from '../Core/Contexts';
import type { AnySchema, AnyTree } from '../DataModel/helperTypes';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { tables } from '../DataModel/tables';
import type { Collection } from '../DataModel/types';
import { rawMenuItemsPromise } from '../Header/menuItemDefinitions';
import { useMenuItems, useUserTools } from '../Header/menuItemProcessing';
import {
  getTreeDefinitions,
  treeRanksPromise,
} from '../InitialContext/treeRanks';
import { AttachmentPicker } from '../Molecules/AttachmentPicker';
import { AutoComplete } from '../Molecules/AutoComplete';
import { hasPermission } from '../Permissions/helpers';
import { ListEdit } from '../Toolbar/ListEdit';
import type { PreferenceItem, PreferenceRendererProps } from './types';
import { userPreferences } from './userPreferences';

export function ColorPickerPreferenceItem({
  value,
  onChange: handleChange,
}: PreferenceRendererProps<string>): JSX.Element {
  const isReadOnly = React.useContext(ReadOnlyContext);
  return (
    <div
      className="relative flex items-center gap-2 rounded border border-gray-300
      px-2 py-1 focus-within:ring-2 dark:border-neutral-600"
    >
      <span
        className="h-5 w-5 rounded-sm border border-black/20 dark:border-white/30"
        style={{
          backgroundColor: value,
        }}
      />
      <span aria-hidden className="font-mono text-sm uppercase">
        {value}
      </span>
      <Input.Generic
        className="sr-only !top-[unset] bottom-0 h-auto opacity-0"
        disabled={isReadOnly}
        isReadOnly={isReadOnly}
        maxLength={7}
        minLength={7}
        pattern="^#[0-9a-fA-F]{6}$"
        required
        type="color"
        value={value}
        onValueChange={handleChange}
      />
    </div>
  );
}

export function CollectionSortOrderPreferenceItem({
  value,
  onChange: handleChange,
}: PreferenceRendererProps<
  keyof Collection['fields'] | `-${keyof Collection['fields']}`
>): JSX.Element {
  return (
    <OrderPicker
      order={value}
      table={tables.Collection}
      onChange={handleChange}
    />
  );
}

export type MenuPreferences = {
  readonly visible: RA<string>;
  /**
   * Need to explicitly keep track of hidden items so that when future Specify
   * versions add new items to menu, they are visible by default
   */
  readonly hidden: RA<string>;
};

export function HeaderItemsPreferenceItem({
  value,
  onChange: handleChange,
}: PreferenceRendererProps<MenuPreferences>): JSX.Element {
  const [rawMenuItems] = usePromise(rawMenuItemsPromise(), false);
  const menuItems = useMenuItems();
  const rawUserTools = useUserTools();
  const userTools = React.useMemo(
    () =>
      rawUserTools === undefined || menuItems === undefined
        ? undefined
        : Object.values(rawUserTools)
            .flatMap((entries) => Object.values(entries))
            .flat()
            .filter(
              ({ name }) => !menuItems.some((item) => item.name === name)
            ),
    [rawUserTools, menuItems]
  );

  const defaultItems = rawMenuItems?.map(({ name }) => name) ?? [];
  return menuItems === undefined || userTools === undefined ? (
    <>{commonText.loading()}</>
  ) : (
    <ListEdit
      allItems={[...menuItems, ...userTools].map(({ name, title }) => ({
        name,
        label: title,
      }))}
      availableLabel={headerText.userTools()}
      defaultValues={defaultItems}
      selectedLabel={headerText.menuItems()}
      selectedValues={value.visible.length === 0 ? defaultItems : value.visible}
      onChange={(selectedItems): void =>
        handleChange({
          visible: selectedItems,
          hidden: defaultItems.filter((item) => !selectedItems.includes(item)),
        })
      }
    />
  );
}

export type OrderPickerOrder<
  SCHEMA extends AnySchema,
  EXTRA_FIELD extends string = never,
> =
  | EXTRA_FIELD
  | `-${EXTRA_FIELD}`
  | `-${string & keyof SCHEMA['fields']}`
  | (string & keyof SCHEMA['fields']);

export function OrderPicker<
  SCHEMA extends AnySchema,
  EXTRA_FIELD extends string = never,
>({
  table,
  order,
  onChange: handleChange,
  additionalFields = [],
  includeHiddenFields = false,
  includeVirtualFields = true,
}: {
  readonly table: SpecifyTable<SCHEMA>;
  readonly order: OrderPickerOrder<SCHEMA, EXTRA_FIELD> | undefined;
  readonly onChange: (order: OrderPickerOrder<SCHEMA, EXTRA_FIELD>) => void;
  readonly additionalFields?: RA<{
    readonly name: EXTRA_FIELD;
    readonly label: LocalizedString;
  }>;
  readonly includeHiddenFields?: boolean;
  readonly includeVirtualFields?: boolean;
}): JSX.Element {
  const getFields = (isDescending: boolean) =>
    table.literalFields.filter(
      ({ isHidden, isVirtual, name }) =>
        (includeHiddenFields ||
          !isHidden ||
          (isDescending ? order?.slice(1) : order) === name) &&
        (includeVirtualFields || !isVirtual)
    );
  return (
    <Select
      value={order}
      onValueChange={(newOrder): void =>
        handleChange(newOrder as OrderPickerOrder<SCHEMA, EXTRA_FIELD>)
      }
    >
      <option value="">{commonText.none()}</option>
      <optgroup label={commonText.ascending()}>
        {additionalFields.map(({ name, label }) => (
          <option key={name} value={name}>
            {label}
          </option>
        ))}
        {getFields(false).map(({ name, label }) => (
          <option key={name} value={name}>
            {label}
          </option>
        ))}
      </optgroup>
      <optgroup label={commonText.descending()}>
        {additionalFields.map(({ name, label }) => (
          <option key={name} value={`-${name}`}>
            {label}
          </option>
        ))}
        {getFields(true).map(({ name, label }) => (
          <option key={name} value={`-${name}`}>
            {label}
          </option>
        ))}
      </optgroup>
    </Select>
  );
}

export const defaultFont = 'default';

export function FontFamilyPreferenceItem({
  value,
  onChange: handleChange,
}: PreferenceRendererProps<string>): JSX.Element {
  const items = React.useMemo(
    () => [
      {
        label: (
          <span className="font-sans">{preferencesText.defaultFont()}</span>
        ),
        searchValue: preferencesText.defaultFont(),
        data: defaultFont,
      },
      ...getAvailableFonts().map((item) => ({
        label: <span style={{ fontFamily: item }}>{item}</span>,
        searchValue: item,
        data: item,
      })),
    ],
    []
  );
  const isReadOnly = React.useContext(ReadOnlyContext);
  return isReadOnly ? (
    <Input.Text isReadOnly value={value} />
  ) : (
    <AutoComplete<string>
      aria-label={undefined}
      delay={0}
      filterItems
      minLength={0}
      source={items}
      // OnCleared={}
      value={value === defaultFont ? preferencesText.defaultFont() : value}
      onChange={({ data }): void => handleChange(data)}
      onNewValue={handleChange}
    />
  );
}

export type WelcomePageMode =
  | 'critterless'
  | 'customImage'
  | 'default'
  | 'embeddedWebpage'
  | 'statistics'
  | 'taxonTiles';

export function getDefaultWelcomePageImage(isDarkMode: boolean): string {
  return isDarkMode
    ? '/static/img/splash_screen_dark.svg'
    : '/static/img/splash_screen.svg';
}

const getWelcomePageModes = (
  showStatistics: boolean
): PreferenceItem<WelcomePageMode> => ({
  title: preferencesText.content(),
  requiresReload: false,
  visible: true,
  defaultValue: 'default',
  values: [
    {
      value: 'default',
      title: preferencesText.defaultImage(),
    },
    {
      value: 'critterless',
      title: preferencesText.critterless(),
    },
    {
      value: 'taxonTiles',
      title: welcomeText.taxonTiles(),
    },
    ...(showStatistics
      ? [{ value: 'statistics', title: statsText.statistics() } as const]
      : []),
    {
      value: 'customImage',
      title: preferencesText.customImage(),
    },
    // FEATURE: make documentation more user friendly and reEnable this:
    /*
     *{
     *  value: 'embeddedWebpage',
     *  title: preferencesText.embeddedWebpage(),
     *  description: preferencesText.embeddedWebpageDescription(),
     *},
     */
  ],
});

export function WelcomePageModePreferenceItem({
  value,
  onChange: handleChange,
}: PreferenceRendererProps<WelcomePageMode>): JSX.Element {
  const [url, setUrl] = userPreferences.use('welcomePage', 'general', 'source');
  // Keep a saved choice visible when switching to a collection without access.
  const showStatistics =
    value === 'statistics' || hasPermission('/querybuilder/query', 'execute');

  return (
    <>
      <DefaultPreferenceItemRender
        category="welcomePage"
        definition={getWelcomePageModes(showStatistics)}
        item="mode"
        subcategory="general"
        value={value}
        onChange={handleChange}
      />
      {value === 'customImage' && (
        <AttachmentPicker
          url={url === 'default' ? undefined : url}
          onChange={(url): void =>
            url === undefined ? handleChange('default') : setUrl(url)
          }
        />
      )}
    </>
  );
}

// BUG: either make inputs required, or handle no value case
export function DefaultPreferenceItemRender({
  definition,
  value,
  onChange: handleChange,
}: PreferenceRendererProps<any>): JSX.Element {
  const parser =
    'type' in definition
      ? typeof definition.parser === 'object'
        ? mergeParsers(parserFromType(definition.type), definition.parser)
        : parserFromType(definition.type)
      : undefined;
  const validationAttributes = React.useMemo(
    () => f.maybe(parser, getValidationAttributes),
    [parser]
  );
  const { validationRef, inputRef, setValidation } = useValidation();
  const [internalValue, setInternalValue] = useTriggerState(value);
  const handleChanged =
    definition.setOnBlurOnly === true ? setInternalValue : handleChange;
  const handleBlur =
    definition.setOnBlurOnly === true
      ? (): void => handleChange(internalValue)
      : undefined;

  const isReadOnly = React.useContext(ReadOnlyContext);
  return 'values' in definition ? (
    <>
      <Select
        disabled={isReadOnly}
        value={internalValue}
        onBlur={handleBlur}
        onValueChange={handleChanged}
      >
        {definition.values.map(({ value, title }) => (
          <option key={value} value={value}>
            {title}
          </option>
        ))}
      </Select>
      {f.maybe(
        definition.values.find((item) => item.value === value)?.description,
        (description) => (
          <p className="text-[0.875em] leading-snug text-gray-600 dark:text-neutral-300">
            {description}
          </p>
        )
      )}
    </>
  ) : parser?.type === 'checkbox' ? (
    <Input.Checkbox
      checked={value}
      className="h-5 w-5"
      isReadOnly={isReadOnly}
      onValueChange={handleChange}
    />
  ) : parser?.type === 'text' ? (
    <Textarea
      forwardRef={validationRef}
      {...validationAttributes}
      isReadOnly={isReadOnly}
      value={internalValue ?? ''}
      onBlur={handleBlur}
      onValueChange={(newValue): void => {
        if (typeof parser === 'object' && inputRef.current !== null) {
          const parsed = parseValue(parser, inputRef.current, newValue, false);
          if (parsed.isValid) handleChanged(newValue);
          else setValidation(parsed.reason);
        } else handleChanged(newValue);
      }}
    />
  ) : (
    <Input.Generic
      forwardRef={validationRef}
      {...(validationAttributes ?? { type: 'text' })}
      isReadOnly={isReadOnly}
      value={internalValue ?? ''}
      onBlur={handleBlur}
      onValueChange={(newValue): void => {
        if (typeof parser === 'object' && inputRef.current !== null) {
          const parsed = parseValue(parser, inputRef.current, newValue);
          if (!parsed.isValid) setValidation(parsed.reason);
          /**
           * Set value, even if invalid.
           * Fixes https://github.com/specify/specify7/issues/1566
           */
          if (parsed.isValid || definition.setOnBlurOnly === true)
            handleChanged(newValue);
        } else handleChanged(newValue);
      }}
    />
  );
}

type Rank = { readonly rankId: number; readonly name: string };

/*
 * This grabs the ranks from the API and displays them in a dropdown
 * The ranks are sorted in ascending order by `rankId` so they appear in the correct order for the user
 */
export function ThresholdRank({
  value,
  onChange,
  tableName,
}: PreferenceRendererProps<number> & {
  readonly tableName: AnyTree['tableName'];
}): JSX.Element {
  const [items, setItems] = React.useState<readonly Rank[]>([]);

  React.useEffect(() => {
    let isMounted = true;
    treeRanksPromise
      .then(() => {
        const definitions = getTreeDefinitions(tableName);
        const activeDefinition = definitions[0];
        /**
         * Only expose ranks from the treedef tied to the current discipline.
         * Otherwise ranks from unrelated trees leak into the dropdown.
         */
        const ranks = activeDefinition?.ranks ?? [];
        if (!isMounted) return;
        setItems(
          ranks
            .map<Rank>(({ rankId, name }) => ({
              rankId,
              name,
            }))
            .sort((rankA, rankB) => rankA.rankId - rankB.rankId)
        );
      })
      .catch((error: unknown) => {
        console.error('Error fetching ThresholdRank items:', error);
        if (isMounted) setItems([]);
      });
    return () => {
      isMounted = false;
    };
  }, [tableName]);

  return (
    <select
      value={value ?? ''}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      <option value="">None</option>
      {items.map(({ rankId, name }) => (
        <option key={rankId} value={rankId}>
          {name}
        </option>
      ))}
    </select>
  );
}
