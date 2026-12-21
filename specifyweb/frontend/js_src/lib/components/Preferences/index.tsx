/**
 * Edit user preferences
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
import { Form } from '../Atoms/Form';
import { Link } from '../Atoms/Link';
import { Submit } from '../Atoms/Submit';
import { LoadingContext, ReadOnlyContext } from '../Core/Contexts';
import { ErrorBoundary } from '../Errors/ErrorBoundary';
import { ShortcutConflictProvider } from '../KeyboardShortcuts/Conflicts';
import { hasPermission } from '../Permissions/helpers';
import {
  ProtectedAction,
  ProtectedTool,
} from '../Permissions/PermissionDenied';
import { PreferencesAside } from './Aside';
import type { BasePreferences } from './BasePreferences';
import { collectionPreferenceDefinitions } from './CollectionDefinitions';
import { collectionPreferences } from './collectionPreferences';
import { globalPreferenceDefinitions } from './GlobalDefinitions';
import { globalPreferences } from './globalPreferences';
import { useDarkMode } from './Hooks';
import { DefaultPreferenceItemRender } from './Renderers';
import type { GenericPreferences, PreferenceItem } from './types';
import { userPreferenceDefinitions } from './UserDefinitions';
import { userPreferences } from './userPreferences';
import { useTopChild } from './useTopChild';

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

type VisiblePreferenceSubcategory = readonly [
  string,
  {
    readonly title: GenericPreferences[string]['subCategories'][string]['title'];
    readonly description?: GenericPreferences[string]['subCategories'][string]['description'];
    readonly items: RA<readonly [string, PreferenceItem<any>]>;
  },
];

type VisiblePreferenceCategory = readonly [
  string,
  {
    readonly title: GenericPreferences[string]['title'];
    readonly description?: GenericPreferences[string]['description'];
    readonly subCategories: RA<VisiblePreferenceSubcategory>;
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
  const definitions = usePrefDefinitions(prefType);
  const heading =
    prefType === 'collection'
      ? preferencesText.collectionPreferences()
      : prefType === 'global'
        ? resourcesText.globalPreferences()
        : preferencesText.preferences();

  React.useEffect(
    () =>
      basePreferences.events.on('update', (payload) => {
        if (payload?.definition?.requiresReload === true) handleRestartNeeded();
        handleChangesMade();
      }),
    [basePreferences, handleChangesMade, handleRestartNeeded]
  );

  const {
    visibleChild,
    forwardRefs,
    scrollContainerRef,
    setVisibleChild,
    references,
  } = useTopChild();

  return (
    <Container.FullGray>
      <H2 className="text-2xl">{heading}</H2>
      <Form
        className="contents"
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
        <div
          className="relative flex flex-col gap-6 overflow-y-auto md:flex-row"
          ref={scrollContainerRef}
        >
          <PreferencesAside
            activeCategory={visibleChild}
            definitions={definitions}
            prefType={prefType}
            references={references}
            setActiveCategory={setVisibleChild}
          />
          <PreferencesContent
            definitions={definitions}
            forwardRefs={forwardRefs}
            prefType={prefType}
          />
        </div>
        <div className="flex justify-end">
          {changesMade ? (
            <Submit.Save>{commonText.save()}</Submit.Save>
          ) : (
            <Link.Secondary href="/specify/">
              {commonText.close()}
            </Link.Secondary>
          )}
        </div>
      </Form>
    </Container.FullGray>
  );
}

/** Hide invisible preferences. Remote empty categories and subCategories */
export function usePrefDefinitions(prefType: PreferenceType = 'user') {
  const isDarkMode = useDarkMode();
  const isRedirecting = React.useContext(userPreferences.Context) !== undefined;
  const [allowUsage] = globalPreferences.use('general', 'telemetry', 'usage');
  const [shareUsage] = userPreferences.use('general', 'telemetry', 'usage');
  const [allowOrganization] = globalPreferences.use(
    'general',
    'telemetry',
    'organization'
  );
  const preferencesVisibilityContext = React.useMemo(
    () => ({
      isDarkMode,
      isRedirecting,
      allowUsage,
      allowOrganization: allowUsage && shareUsage && allowOrganization,
    }),
    [isDarkMode, isRedirecting, allowUsage, shareUsage, allowOrganization]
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

export function PreferencesContent({
  forwardRefs,
  prefType = 'user',
  definitions: passedDefinitions,
}: {
  readonly forwardRefs?: (index: number, element: HTMLElement | null) => void;
  readonly prefType?: PreferenceType;
  readonly definitions?: ReturnType<typeof usePrefDefinitions>;
}): JSX.Element {
  const isReadOnly = React.useContext(ReadOnlyContext);

  const hookDefinitions = usePrefDefinitions(prefType);
  const definitions = passedDefinitions ?? hookDefinitions;

  const basePreferences = preferenceInstances[prefType];
  const sectionRefs = React.useMemo(
    () => definitions.map((_, index) => forwardRefs?.bind(undefined, index)),
    [definitions, forwardRefs]
  );

  const renderSubCategory = React.useCallback(
    (
      categoryKey: string,
      subcategoryKey: string,
      {
        title,
        description = undefined,
        items,
      }: {
        readonly title: LocalizedString | (() => LocalizedString);
        readonly description?: LocalizedString | (() => LocalizedString);
        readonly items: readonly (readonly [string, PreferenceItem<any>])[];
      }
    ): JSX.Element => {
      const renderedSubcategoryKey = subcategoryKey;
      if (categoryKey === 'keyboardShortcuts')
        [categoryKey, subcategoryKey] = subcategoryKey.split('.');
      const subcategoryDocument =
        SUBCATEGORY_DOCS_MAP[categoryKey]?.[subcategoryKey];

      return (
        <section
          className="flex flex-col items-start gap-4 md:items-stretch"
          key={`${categoryKey}-${renderedSubcategoryKey}`}
        >
          <div className="flex items-center gap-2">
            <h4 className={`${className.headerGray} text-xl md:text-center`}>
              {typeof title === 'function' ? title() : title}
            </h4>
            <div className="flex flex-1 justify-end">
              <Button.Small
                onClick={(): void =>
                  items.forEach(([name]) => {
                    const definition = basePreferences.definition(
                      categoryKey as never,
                      subcategoryKey as never,
                      name as never
                    );
                    basePreferences.set(
                      categoryKey as never,
                      subcategoryKey as never,
                      name as never,
                      definition.defaultValue as never
                    );
                  })
                }
              >
                {commonText.reset()}
              </Button.Small>
            </div>
          </div>
          {subcategoryDocument !== undefined && (
            <p className="text-gray-500">
              <Link.NewTab href={subcategoryDocument.href}>
                <FormatString
                  text={
                    typeof subcategoryDocument.label === 'function'
                      ? subcategoryDocument.label()
                      : subcategoryDocument.label
                  }
                />
              </Link.NewTab>
            </p>
          )}
          {description !== undefined && (
            <p>
              {typeof description === 'function' ? description() : description}
            </p>
          )}
          {items.map(([name, item]) => {
            const isUrlShortcutEditor =
              'renderer' in item && item.renderer.name === 'UrlShortcutsEditor';
            const canEdit =
              !isReadOnly &&
              (item.visible !== 'protected' ||
                hasPermission('/preferences/user', 'edit_protected'));
            const props = {
              className: `
                flex items-start gap-2 md:flex-row flex-col
                ${isUrlShortcutEditor ? 'w-full' : ''}
                ${canEdit ? '' : '!cursor-not-allowed'}
              `,
              key: name,
              title: canEdit
                ? undefined
                : preferencesText.adminsOnlyPreference(),
            };
            const children = (
              <>
                {!isUrlShortcutEditor && (
                  <div className="flex flex-col items-start gap-2 md:flex-1 md:items-stretch">
                    <p
                      className={`
                    flex min-h-[theme(spacing.8)] flex-1 items-center
                    justify-end md:text-right
                  `}
                    >
                      <FormatString
                        text={
                          typeof item.title === 'function'
                            ? item.title()
                            : item.title
                        }
                      />
                    </p>
                    {item.description !== undefined && (
                      <p className="flex flex-1 text-gray-500 md:text-right justify-end">
                        {item.description !== undefined && (
                          <FormatString
                            text={
                              typeof item.description === 'function'
                                ? item.description()
                                : item.description
                            }
                          />
                        )}
                      </p>
                    )}
                  </div>
                )}
                <div
                  className={`
                  flex min-h-[theme(spacing.8)] flex-1 flex-col justify-center
                  gap-2 ${isUrlShortcutEditor ? 'w-full min-w-0' : ''}
                `}
                >
                  <ReadOnlyContext.Provider value={!canEdit}>
                    {prefType === 'user' ? (
                      // Needed with UserPrefItem and CollectionPrefItem to avoid calling preferences.use() conditionally
                      <UserPrefItem
                        category={categoryKey}
                        item={item}
                        name={name}
                        subcategory={subcategoryKey}
                      />
                    ) : prefType === 'collection' ? (
                      <CollectionPrefItem
                        category={categoryKey}
                        item={item}
                        name={name}
                        subcategory={subcategoryKey}
                      />
                    ) : (
                      <GlobalPrefItem
                        category={categoryKey}
                        item={item}
                        name={name}
                        subcategory={subcategoryKey}
                      />
                    )}
                  </ReadOnlyContext.Provider>
                </div>
              </>
            );
            return 'container' in item && item.container === 'div' ? (
              <div {...props}>{children}</div>
            ) : (
              <label {...props}>{children}</label>
            );
          })}
        </section>
      );
    },
    [isReadOnly, prefType, basePreferences]
  );

  return (
    <ShortcutConflictProvider
      preferences={basePreferences}
      definitions={preferenceDefinitions[prefType]}
    >
      <div className="flex h-fit min-w-0 flex-1 flex-col gap-6">
        {definitions.map(
          (
            [category, { title, description = undefined, subCategories }],
            index
          ) => (
            <ErrorBoundary dismissible key={category}>
              <Container.Center
                className="gap-8 overflow-y-visible"
                forwardRef={sectionRefs[index]}
                id={category}
              >
                <h3 className="text-2xl">
                  {typeof title === 'function' ? title() : title}
                </h3>
                {description !== undefined && (
                  <p>
                    {typeof description === 'function'
                      ? description()
                      : description}
                  </p>
                )}
                {subCategories.map(([subcategory, data]) =>
                  renderSubCategory(category, subcategory, data)
                )}
              </Container.Center>
            </ErrorBoundary>
          )
        )}
      </div>
    </ShortcutConflictProvider>
  );
}

function FormatString({
  text,
}: {
  readonly text: JSX.Element | LocalizedString;
}): JSX.Element {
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
