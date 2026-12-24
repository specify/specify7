/**
 * Shared editor for user, collection and global preferences
 */

import React from 'react';
import { useNavigate } from 'react-router-dom';
import type { LocalizedString } from 'typesafe-i18n';

import { usePromise } from '../../hooks/useAsyncState';
import { useBooleanState } from '../../hooks/useBooleanState';
import { commonText } from '../../localization/common';
import { formsText } from '../../localization/forms';
import { headerText } from '../../localization/header';
import { preferencesText } from '../../localization/preferences';
import { queryText } from '../../localization/query';
import { resourcesText } from '../../localization/resources';
import { StringToJsx } from '../../localization/utils';
import { f } from '../../utils/functools';
import type { IR, RA } from '../../utils/types';
import { Container, H2, Key } from '../Atoms';
import { Button } from '../Atoms/Button';
import { className } from '../Atoms/className';
import { Form, Input } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import { Link } from '../Atoms/Link';
import { Submit } from '../Atoms/Submit';
import { LoadingContext, ReadOnlyContext } from '../Core/Contexts';
import { ErrorBoundary } from '../Errors/ErrorBoundary';
import { ShortcutConflictProvider } from '../KeyboardShortcuts/Conflicts';
import { UrlShortcutsEditor } from '../KeyboardShortcuts/UrlShortcuts';
import { hasPermission } from '../Permissions/helpers';
import {
  ProtectedAction,
  ProtectedTool,
} from '../Permissions/PermissionDenied';
import {
  PreferencesAside,
  preferenceSections,
  usePreferenceNavigation,
} from './Aside';
import type { BasePreferences } from './BasePreferences';
import { collectionPreferenceDefinitions } from './CollectionDefinitions';
import { collectionPreferences } from './collectionPreferences';
import { globalPreferenceDefinitions } from './GlobalDefinitions';
import { globalPreferences } from './globalPreferences';
import { useDarkMode } from './Hooks';
import {
  ColorPickerPreferenceItem,
  DefaultPreferenceItemRender,
  HeaderItemsPreferenceItem,
} from './Renderers';
import { filterPreferences } from './search';
import type { GenericPreferences, PreferenceItem } from './types';
import { userPreferenceDefinitions } from './UserDefinitions';
import { userPreferences } from './userPreferences';

export type PreferenceType = keyof typeof preferenceInstances;

const preferenceInstances: IR<BasePreferences<any>> = {
  user: userPreferences,
  collection: collectionPreferences,
  global: globalPreferences,
};

const preferenceDefinitions: IR<GenericPreferences> = {
  user: userPreferenceDefinitions,
  collection: collectionPreferenceDefinitions,
  global: globalPreferenceDefinitions,
};

type SubcategoryDocumentation = {
  readonly href: string;
  readonly label: LocalizedString | (() => LocalizedString);
};

type VisiblePreferenceGroup = {
  readonly title: GenericPreferences[string]['subCategories'][string]['title'];
  readonly description?: GenericPreferences[string]['subCategories'][string]['description'];
  readonly items: RA<readonly [string, PreferenceItem<any>]>;
};

export type VisiblePreferenceCategory = readonly [
  string,
  {
    readonly title: GenericPreferences[string]['title'];
    readonly description?: GenericPreferences[string]['description'];
    readonly subCategories: RA<readonly [string, VisiblePreferenceGroup]>;
  },
];

const SUBCATEGORY_DOCS_MAP: Record<
  string,
  Record<string, SubcategoryDocumentation>
> = {
  treeManagement: {
    synonymized: {
      href: 'https://speciforum.org/t/enable-creating-children-for-synonymized-nodes/987',
      label: headerText.documentation(),
    },
  },
  statistics: {
    appearance: {
      href: 'https://speciforum.org/t/statistics-page/1135',
      label: headerText.documentation(),
    },
  },
};

/**
 * Fetch app resource that stores current user preferences
 *
 * If app resource data with user preferences does not exist,
 * check if SpAppResourceDir and SpAppResource exist and create them if needed,
 * then, create the app resource data itself
 */
const preferencesPromise = Promise.all([
  userPreferences.fetch(),
  collectionPreferences.fetch(),
]).then(f.true);
const globalPreferencesPromise = globalPreferences.fetch().then(f.true);

function Preferences({
  prefType = 'user',
}: {
  readonly prefType?: PreferenceType;
}): JSX.Element {
  const [changesMade, handleChangesMade] = useBooleanState();
  const [needsRestart, handleRestartNeeded] = useBooleanState();

  const loading = React.useContext(LoadingContext);
  const navigate = useNavigate();

  const basePreferences = preferenceInstances[prefType];

  React.useEffect(
    () =>
      basePreferences.events.on('update', (payload) => {
        if (payload?.definition?.requiresReload === true) handleRestartNeeded();
        handleChangesMade();
      }),
    [basePreferences, handleChangesMade, handleRestartNeeded]
  );

  return (
    <Container.FullGray className="h-full">
      <Form
        className="min-h-0 flex-1"
        onSubmit={(): void =>
          loading(
            basePreferences
              .awaitSynced()
              .then(() =>
                needsRestart
                  ? globalThis.location.assign('/specify/')
                  : navigate('/specify/')
              )
          )
        }
      >
        <PreferencesPanel
          action={
            changesMade ? (
              <Submit.Save>{commonText.save()}</Submit.Save>
            ) : (
              <Link.Secondary href="/specify/">
                {commonText.close()}
              </Link.Secondary>
            )
          }
          prefType={prefType}
        />
      </Form>
    </Container.FullGray>
  );
}

/** App Resources supplies its own title and actions and owns the page URL. */
export function PreferencesPanel({
  action,
  prefType = 'user',
}: {
  readonly action?: JSX.Element;
  readonly prefType?: PreferenceType;
}): JSX.Element {
  const heading =
    prefType === 'collection'
      ? preferencesText.collectionPreferences()
      : prefType === 'global'
        ? resourcesText.globalPreferences()
        : preferencesText.userPreferences();
  const searchLabel = commonText.searchFor({ resource: heading });
  const definitions = usePrefDefinitions(prefType);
  const [search, setSearch] = React.useState('');
  const query = search.trim();
  const searchRef = React.useRef<HTMLInputElement>(null);
  const clearSearch = (): void => {
    setSearch('');
    searchRef.current?.focus();
  };
  const matches = React.useMemo(
    () => filterPreferences(definitions, query),
    [definitions, query]
  );
  // Global preferences currently have a single category. Link to its groups.
  const bySubcategory = definitions.length === 1;
  const sections = React.useMemo(
    () => preferenceSections(matches, bySubcategory),
    [matches, bySubcategory]
  );
  const { active, registerSection, scroller, handleScroll, jumpTo } =
    usePreferenceNavigation(sections, query, action === undefined);
  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-screen-2xl flex-col gap-3 md:gap-4">
      <div className="flex flex-wrap items-center gap-3 md:gap-4">
        {action !== undefined && (
          <H2 className="mr-auto text-2xl">{heading}</H2>
        )}
        <span
          className={
            query === '' || sections.length === 0
              ? 'sr-only'
              : 'text-sm tabular-nums'
          }
          role="status"
        >
          {query !== '' &&
            (sections.length === 0
              ? commonText.noResults()
              : `${commonText.results()} (${sections.reduce((sum, { count }) => sum + count, 0)})`)}
        </span>
        <div
          className={`relative order-last flex w-full items-center sm:order-none sm:max-w-md sm:flex-1 ${className.hasAltBackground}`}
        >
          <span className="pointer-events-none absolute left-3 text-gray-500 dark:text-neutral-400 [&>svg]:h-5 [&>svg]:w-5">
            {icons.search}
          </span>
          <Input.Generic
            aria-label={searchLabel}
            className="h-10 px-10 placeholder:text-gray-500 dark:placeholder:text-neutral-400 [&::-webkit-search-cancel-button]:hidden"
            forwardRef={searchRef}
            placeholder={searchLabel}
            type="search"
            value={search}
            onKeyDown={(event): void => {
              if (event.key === 'Enter') event.preventDefault();
              if (event.key === 'Escape' && search !== '') {
                event.preventDefault();
                event.stopPropagation();
                clearSearch();
              }
            }}
            onValueChange={setSearch}
          />
          {search !== '' && (
            <Button.Icon
              className="absolute right-2"
              icon="x"
              title={preferencesText.clearSearch()}
              onClick={clearSearch}
            />
          )}
        </div>
        {action}
      </div>
      {sections.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-md bg-[color:var(--form-foreground)]">
          <h3 className="text-lg font-semibold">{commonText.noResults()}</h3>
          <Button.Secondary onClick={clearSearch}>
            {preferencesText.clearSearch()}
          </Button.Secondary>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row md:gap-4">
          <PreferencesAside
            active={active}
            sections={sections}
            onSelect={jumpTo}
          />
          <div
            className="relative min-h-0 min-w-0 flex-1 overflow-y-auto [overflow-anchor:none]"
            ref={scroller}
            onScroll={handleScroll}
          >
            <PreferencesContent
              bySubcategory={bySubcategory}
              definitions={matches}
              forwardRefs={registerSection}
              prefType={prefType}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/** Hide invisible preferences and remove empty groups. */
export function usePrefDefinitions(
  prefType: PreferenceType = 'user'
): RA<VisiblePreferenceCategory> {
  const isDarkMode = useDarkMode();
  const isRedirecting = React.useContext(userPreferences.Context) !== undefined;
  const preferencesVisibilityContext = React.useMemo(
    () => ({
      isDarkMode,
      isRedirecting,
    }),
    [isDarkMode, isRedirecting]
  );

  const definitions = preferenceDefinitions[prefType];

  return React.useMemo<RA<VisiblePreferenceCategory>>(() => {
    const visibleDefinitions: RA<VisiblePreferenceCategory> = Object.entries(
      definitions
    )
      .map(([category, { subCategories, ...categoryData }]) => {
        const visibleSubCategories = Object.entries(subCategories)
          .map(([subCategory, { items, ...subCategoryData }]) => {
            const visibleItems = Object.entries(items).filter(
              ([_name, item]) =>
                typeof item.visible === 'function'
                  ? item.visible(preferencesVisibilityContext)
                  : item.visible !== false
            );
            return [
              subCategory,
              { ...subCategoryData, items: visibleItems },
            ] as const;
          })
          .filter(([_name, { items }]) => items.length > 0);
        return [
          category,
          { ...categoryData, subCategories: visibleSubCategories },
        ] as const;
      })
      .filter(
        ([_name, { subCategories }]) => subCategories.length > 0
      ) as unknown as RA<VisiblePreferenceCategory>;

    if (prefType !== 'user') return visibleDefinitions;

    const shortcutSubCategories = visibleDefinitions.flatMap(
      ([category, { subCategories }]) =>
        subCategories.flatMap(([subCategory, subCategoryData]) => {
          const shortcutItems = subCategoryData.items.filter(
            ([_name, item]) =>
              'renderer' in item &&
              item.renderer.name === 'KeyboardShortcutPreferenceItem'
          );
          return shortcutItems.length === 0
            ? []
            : [
                [
                  `${category}.${subCategory}`,
                  {
                    ...subCategoryData,
                    ...(category === 'form' && subCategory === 'actions'
                      ? {
                          title: `${formsText.forms()} ${commonText.actions()}`,
                          description: preferencesText.formActionsDescription(),
                        }
                      : category === 'form' && subCategory === 'dialogs'
                        ? {
                            title: `${preferencesText.dialogs()} ${commonText.actions()}`,
                            description:
                              preferencesText.dialogActionsDescription(),
                          }
                        : category === 'treeEditor' && subCategory === 'actions'
                          ? {
                              title: `${preferencesText.treeEditor()} ${commonText.actions()}`,
                              description:
                                preferencesText.treeActionsDescription(),
                            }
                          : category === 'queryBuilder' &&
                              subCategory === 'actions'
                            ? {
                                title: `${queryText.queryBuilder()} ${commonText.actions()}`,
                                description:
                                  preferencesText.queryBuilderActionsDescription(),
                              }
                            : {}),
                    items: shortcutItems,
                  },
                ] as const,
              ];
        })
    );

    const urlShortcutSubCategories = visibleDefinitions.flatMap(
      ([category, { subCategories }]) =>
        subCategories.flatMap(([subCategory, subCategoryData]) => {
          const urlShortcutItems = subCategoryData.items.filter(
            ([_name, item]) =>
              'renderer' in item && item.renderer.name === 'UrlShortcutsEditor'
          );
          return urlShortcutItems.length === 0
            ? []
            : [
                [
                  `${category}.${subCategory}`,
                  {
                    ...subCategoryData,
                    title: preferencesText.navigationAndTools(),
                    items: urlShortcutItems,
                  },
                ] as const,
              ];
        })
    );

    const shortcutToggleSubCategory = visibleDefinitions.flatMap(
      ([category, { subCategories }]) =>
        subCategories.flatMap(([subCategory, subCategoryData]) => {
          const shortcutToggle = subCategoryData.items.find(
            ([name]) =>
              category === 'header' &&
              subCategory === 'actions' &&
              name === 'shortcutsEnabled'
          );
          return shortcutToggle === undefined
            ? []
            : [
                [
                  `${category}.${subCategory}.shortcutsEnabled`,
                  {
                    title: preferencesText.keyboardShortcuts(),
                    items: [shortcutToggle],
                  },
                ] as const,
              ];
        })
    );

    const regularDefinitions = visibleDefinitions.map(
      ([category, categoryData]) =>
        [
          category,
          {
            ...categoryData,
            subCategories: categoryData.subCategories
              .map(
                ([subCategory, subCategoryData]) =>
                  [
                    subCategory,
                    {
                      ...subCategoryData,
                      items: subCategoryData.items.filter(([_name, item]) => {
                        const isShortcutToggle =
                          category === 'header' &&
                          subCategory === 'actions' &&
                          _name === 'shortcutsEnabled';
                        return (
                          !isShortcutToggle &&
                          (!('renderer' in item) ||
                            (item.renderer.name !==
                              'KeyboardShortcutPreferenceItem' &&
                              item.renderer.name !== 'UrlShortcutsEditor'))
                        );
                      }),
                    },
                  ] as const
              )
              .filter(([_subCategory, { items }]) => items.length > 0),
          },
        ] as const
    );

    return [
      ...regularDefinitions,
      [
        'keyboardShortcuts',
        {
          title: preferencesText.keyboardShortcuts(),
          subCategories: [
            ...shortcutToggleSubCategory,
            ...shortcutSubCategories,
            ...urlShortcutSubCategories,
          ],
        },
      ] as const,
    ].filter(
      ([_name, { subCategories }]) => subCategories.length > 0
    ) as unknown as RA<VisiblePreferenceCategory>;
  }, [definitions, preferencesVisibilityContext, prefType]);
}

export const PreferencesContent = React.memo(function PreferencesContent({
  bySubcategory = false,
  forwardRefs,
  prefType = 'user',
  definitions,
}: {
  readonly bySubcategory?: boolean;
  readonly forwardRefs?: (index: number, element: HTMLElement | null) => void;
  readonly prefType?: PreferenceType;
  readonly definitions: RA<VisiblePreferenceCategory>;
}): JSX.Element {
  const sectionReferences = React.useMemo(
    () =>
      (bySubcategory ? definitions[0][1].subCategories : definitions).map(
        (_, index) => forwardRefs?.bind(undefined, index)
      ),
    [bySubcategory, definitions, forwardRefs]
  );

  const content = (
    <div className="flex min-w-0 flex-col gap-4">
      {definitions.map(
        ([category, { title, description, subCategories }], index) => (
          <ErrorBoundary dismissible key={category}>
            <section
              className={`${className.formStyles} mx-auto w-full max-w-[var(--form-max-width)]
                  rounded-md border border-gray-300 bg-[color:var(--form-foreground)]
                  dark:border-neutral-700`}
              id={category}
              ref={bySubcategory ? undefined : sectionReferences[index]}
            >
              <div className="px-4 py-4 lg:px-6">
                <h3 className="text-xl font-semibold">
                  {typeof title === 'function' ? title() : title}
                </h3>
                {description !== undefined && (
                  <p className="mt-1">
                    {typeof description === 'function'
                      ? description()
                      : description}
                  </p>
                )}
              </div>
              {subCategories.map(([key, group], groupIndex) => (
                <PreferenceGroup
                  category={category}
                  forwardRef={
                    bySubcategory ? sectionReferences[groupIndex] : undefined
                  }
                  group={group}
                  key={key}
                  prefType={prefType}
                  subcategory={key}
                />
              ))}
            </section>
          </ErrorBoundary>
        )
      )}
    </div>
  );
  return prefType === 'user' ? (
    <ShortcutConflictProvider
      preferences={preferenceInstances[prefType]}
      definitions={preferenceDefinitions[prefType]}
    >
      {content}
    </ShortcutConflictProvider>
  ) : (
    content
  );
});

function PreferenceGroup({
  category,
  subcategory,
  group: { title, description, items },
  prefType,
  forwardRef,
}: {
  readonly category: string;
  readonly subcategory: string;
  readonly group: VisiblePreferenceGroup;
  readonly prefType: PreferenceType;
  readonly forwardRef?: React.RefCallback<HTMLElement>;
}): JSX.Element {
  // Shortcut groups are displayed together but retain their original storage keys.
  const [categoryKey, subcategoryKey] =
    category === 'keyboardShortcuts'
      ? subcategory.split('.')
      : [category, subcategory];
  const documentation = SUBCATEGORY_DOCS_MAP[categoryKey]?.[subcategoryKey];
  const label = typeof title === 'function' ? title() : title;
  const base = preferenceInstances[prefType];
  const preferences = React.useContext(base.Context) ?? base;
  const isReadOnly = React.useContext(ReadOnlyContext);
  const canEdit = (item: PreferenceItem<unknown>): boolean =>
    !isReadOnly &&
    (item.visible !== 'protected' ||
      hasPermission('/preferences/user', 'edit_protected'));
  const editable = items.filter(([, item]) => canEdit(item));
  const PrefItem =
    prefType === 'user'
      ? UserPrefItem
      : prefType === 'collection'
        ? CollectionPrefItem
        : GlobalPrefItem;

  return (
    <section id={`${category}.${subcategory}`} ref={forwardRef}>
      <div
        className="flex flex-wrap items-center gap-x-3 border-y border-gray-200
        bg-gray-50 px-4 py-2 dark:border-neutral-700 dark:bg-neutral-800 lg:px-6"
      >
        <h4 className="mr-auto font-semibold">{label}</h4>
        {documentation !== undefined && (
          <Link.NewTab className="text-sm" href={documentation.href}>
            <FormatString text={documentation.label} />
          </Link.NewTab>
        )}
        {editable.length > 0 && (
          <Button.LikeLink
            className="gap-1 rounded px-1 py-1 text-sm text-gray-600 hover:underline dark:text-neutral-300 [&>svg]:h-4 [&>svg]:w-4"
            onClick={(): void =>
              editable.forEach(([name]) => {
                const { defaultValue } = preferences.definition(
                  categoryKey,
                  subcategoryKey,
                  name
                ) as PreferenceItem<unknown>;
                preferences.set(
                  categoryKey,
                  subcategoryKey,
                  name,
                  defaultValue
                );
              })
            }
          >
            {icons.restore}
            {commonText.reset()}
            <span className="sr-only">{label}</span>
          </Button.LikeLink>
        )}
      </div>
      {description !== undefined && (
        <p className="px-4 pt-3 text-sm text-gray-600 dark:text-neutral-300 lg:px-6">
          {typeof description === 'function' ? description() : description}
        </p>
      )}
      <div className="divide-y divide-gray-200 px-4 dark:divide-neutral-700 lg:px-6">
        {items.map(([name, item]) => {
          const Row =
            'container' in item && item.container === 'div' ? 'div' : 'label';
          const allowed = canEdit(item);
          const renderer = 'renderer' in item ? item.renderer : undefined;
          const layout = preferenceLayout(item);
          return (
            <Row
              className={`flex gap-x-6 gap-y-2 py-3 ${layout.row} ${allowed ? '' : '!cursor-not-allowed'}`}
              key={name}
              title={
                !allowed && item.visible === 'protected'
                  ? preferencesText.adminsOnlyPreference()
                  : undefined
              }
            >
              {renderer !== UrlShortcutsEditor && (
                <span
                  className={`flex min-h-8 min-w-0 flex-col justify-center gap-1 break-words ${layout.label}`}
                >
                  <span className="font-medium">
                    <FormatString text={item.title} />
                  </span>
                  {item.description !== undefined && (
                    <span className="text-[0.875em] leading-snug text-gray-600 dark:text-neutral-300">
                      <FormatString text={item.description} />
                    </span>
                  )}
                </span>
              )}
              <div
                className={`flex min-h-8 min-w-0 flex-col justify-center gap-1 ${layout.control}`}
              >
                <ReadOnlyContext.Provider value={!allowed}>
                  <PrefItem
                    category={categoryKey}
                    item={item}
                    name={name}
                    subcategory={subcategoryKey}
                  />
                </ReadOnlyContext.Provider>
              </div>
            </Row>
          );
        })}
      </div>
    </section>
  );
}

function preferenceLayout(item: PreferenceItem<any>): {
  readonly row: string;
  readonly label: string;
  readonly control: string;
} {
  const renderer = 'renderer' in item ? item.renderer : undefined;
  if (renderer === UrlShortcutsEditor || renderer === HeaderItemsPreferenceItem)
    return { row: 'flex-col', label: '', control: 'w-full' };
  if (
    renderer === ColorPickerPreferenceItem ||
    ('type' in item && item.type === 'java.lang.Boolean')
  )
    return {
      row: 'items-center justify-between',
      label: '',
      control: 'shrink-0',
    };
  // Let the controls wrap below their label in narrow resource editor panes.
  return {
    row: 'flex-wrap items-start',
    label: 'flex-[3_1_16rem]',
    control: 'flex-[2_1_13rem]',
  };
}

function FormatString({
  text: source,
}: {
  readonly text: PreferenceItem<unknown>['title'];
}): JSX.Element {
  const text = typeof source === 'function' ? source() : source;
  return typeof text === 'object' ? (
    text
  ) : text.includes('<key>') ? (
    <span>
      <StringToJsx
        components={{
          key: (key) => <Key>{key}</Key>,
        }}
        string={text}
      />
    </span>
  ) : (
    <>{text}</>
  );
}

function ItemBase({
  item,
  category,
  subcategory,
  name,
  value,
  setValue,
}: {
  readonly item: PreferenceItem<any>;
  readonly category: string;
  readonly subcategory: string;
  readonly name: string;
  readonly value: any;
  readonly setValue: (value: any) => void;
}) {
  const Renderer =
    'renderer' in item ? item.renderer : DefaultPreferenceItemRender;

  const children = (
    <Renderer
      category={category}
      definition={item}
      item={name}
      subcategory={subcategory}
      value={value}
      onChange={setValue}
    />
  );

  return 'renderer' in item ? (
    <ErrorBoundary dismissible>{children}</ErrorBoundary>
  ) : (
    children
  );
}

// Needed with UserPrefItem and CollectionPrefItem to avoid calling preferences.use() conditionally
type PreferenceItemProps<T> = {
  readonly item: PreferenceItem<T>;
  readonly category: string;
  readonly subcategory: string;
  readonly name: string;
};

function UserPrefItem<T>(props: PreferenceItemProps<T>) {
  const [value, setValue] = userPreferences.use(
    props.category as any,
    props.subcategory as any,
    props.name as any
  );
  return <ItemBase {...props} setValue={setValue} value={value} />;
}

function CollectionPrefItem<T>(props: PreferenceItemProps<T>) {
  const [value, setValue] = collectionPreferences.use(
    props.category as any,
    props.subcategory as any,
    props.name as any
  );
  return <ItemBase {...props} setValue={setValue} value={value} />;
}

function GlobalPrefItem<T>(props: PreferenceItemProps<T>) {
  const [value, setValue] = globalPreferences.use(
    props.category as any,
    props.subcategory as any,
    props.name as any
  );
  return <ItemBase {...props} setValue={setValue} value={value} />;
}

function CollectionPreferences(): JSX.Element {
  return (
    <ProtectedAction
      action="edit_collection"
      resource="/preferences/collection"
    >
      <ProtectedTool action="update" tool="resources">
        <Preferences prefType="collection" />
      </ProtectedTool>
    </ProtectedAction>
  );
}

function createPreferencesWrapper(
  Component: React.ComponentType,
  promise: Promise<boolean>
) {
  return function Wrapper(): JSX.Element | null {
    const [hasFetched] = usePromise(promise, true);
    return hasFetched ? <Component /> : null;
  };
}

export const PreferencesWrapper = createPreferencesWrapper(
  Preferences,
  preferencesPromise
);
export const UserPreferencesWrapper = createPreferencesWrapper(
  Preferences,
  preferencesPromise
);
export const CollectionPreferencesWrapper = createPreferencesWrapper(
  CollectionPreferences,
  preferencesPromise
);

function GlobalPreferences(): JSX.Element {
  return (
    <ProtectedAction action="update" resource="/preferences/global">
      <ProtectedTool action="update" tool="resources">
        <Preferences prefType="global" />
      </ProtectedTool>
    </ProtectedAction>
  );
}

export const GlobalPreferencesWrapper = createPreferencesWrapper(
  GlobalPreferences,
  globalPreferencesPromise
);
