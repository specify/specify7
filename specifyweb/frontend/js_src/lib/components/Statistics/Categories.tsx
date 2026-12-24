import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';

import { commonText } from '../../localization/common';
import { statsText } from '../../localization/stats';
import { userText } from '../../localization/user';
import type { RA } from '../../utils/types';
import { filterArray } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { className } from '../Atoms/className';
import { Input } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import type { Tables } from '../DataModel/types';
import { getNoAccessTables } from '../QueryBuilder/helpers';
import type { MoveDirection } from './Buttons';
import { MoveButtons } from './Buttons';
import type { CategoryMode } from './CategoryRows';
import { CategoryRows } from './CategoryRows';
import { DeleteStatsCategory } from './DeleteCategory';
import { generateStatUrl, makeSerializedFieldsFromPaths } from './hooks';
import { StatItem } from './StatItems';
import { backEndStatsSpec, dynamicStatsSpec, statsSpec } from './StatsSpec';
import type {
  CustomStat,
  DefaultStat,
  QuerySpec,
  StatFormatterSpec,
  StatLayout,
} from './types';

/**
 * Used for overriding backend and dynamic items (dynamic categories).
 * If user doesn't have permission for dynamic category, then shows
 * no permission text otherwise show loading. Also needs to handle
 * cases where they don't have permission for any table that comes
 * up when doing dynamic categories.
 *
 */
function ItemOverride({
  item,
}: {
  readonly item: CustomStat | DefaultStat;
}): JSX.Element {
  const urlToFetch =
    item.type === 'DefaultStat'
      ? generateStatUrl(
          statsSpec[item.pageName].urlPrefix,
          item.categoryName,
          item.itemName
        )
      : undefined;

  const backEndSpecResolve = backEndStatsSpec.find(
    ({ responseKey }) => responseKey === urlToFetch
  );
  const dynamicSpecResolve = dynamicStatsSpec.find(
    ({ responseKey }) => responseKey === urlToFetch
  );
  const noAccessTables: RA<keyof Tables> = React.useMemo(
    () =>
      filterArray([
        /*
         * Dummy value to get the tables involved in the backend queries. Need this
         * to show no permission when backend query fails due to permission denied
         * The backend tables could be stored separately to avoid this
         */
        backEndSpecResolve?.querySpec?.(backEndSpecResolve.responseKey),
        dynamicSpecResolve?.dynamicQuerySpec,
      ])
        .map((querySpec) =>
          makeSerializedFieldsFromPaths(querySpec.tableName, querySpec.fields)
        )
        .flatMap(getNoAccessTables),
    [urlToFetch]
  );

  return (
    <>
      {noAccessTables.length > 0
        ? userText.noPermission()
        : commonText.loading()}
    </>
  );
}

function areItemsValid(items: RA<CustomStat | DefaultStat>): boolean {
  const itemNameToSearch = new Set(['phantomItem', 'dynamicPhantomItem']);
  return !items.some(
    (item) =>
      item.type === 'DefaultStat' &&
      itemNameToSearch.has(item.itemName) &&
      item.pathToValue === undefined
  );
}

const isVisible = (item: CustomStat | DefaultStat): boolean =>
  item.type === 'CustomStat' || item.isVisible === undefined;

export type StatTarget = {
  readonly categoryIndex: number;
  readonly itemIndex?: number;
};

export function getCategorySearchItems(
  categories: StatLayout['categories'],
  matches: (label: string) => boolean,
  onSelect: (target: StatTarget) => void
) {
  return categories.flatMap(({ label, items }, categoryIndex) => {
    const category = {
      id: String(categoryIndex),
      label,
      icon: icons.folder,
      onSelect: (): void => onSelect({ categoryIndex }),
    };
    // Unresolved dynamic categories display a loading or permission message.
    const stats = areItemsValid(items)
      ? items.flatMap((item, itemIndex) =>
          isVisible(item) && matches(item.label)
            ? [
                {
                  id: `${categoryIndex}-${itemIndex}`,
                  label: item.label,
                  caption: label,
                  icon: icons.chartBar,
                  onSelect: (): void => onSelect({ categoryIndex, itemIndex }),
                },
              ]
            : []
        )
      : [];
    return matches(label) ? [category, ...stats] : stats;
  });
}

export function Categories({
  mode,
  pageLayout,
  target,
  formatterSpec,
  hasPermission,
  onAdd: handleAdd,
  onClick: handleClick,
  onMove: handleMove,
  onRemove: handleRemove,
  onCategoryRename: handleCategoryRename,
  onRename: handleRename,
  onEdit: handleEdit,
  onLoad,
}: {
  readonly mode: CategoryMode;
  readonly pageLayout: StatLayout | undefined;
  readonly target?: StatTarget;
  readonly formatterSpec: StatFormatterSpec;
  readonly hasPermission: boolean;
  readonly onAdd: ((categoryIndex: number | undefined) => void) | undefined;
  readonly onClick?: (
    item: CustomStat | DefaultStat,
    categoryIndex?: number,
    itemIndex?: number
  ) => void;
  readonly onMove?: (
    direction: MoveDirection,
    categoryIndex: number,
    itemIndex?: number
  ) => void;
  readonly onRemove:
    | ((categoryIndex: number, itemIndex: number | undefined) => void)
    | undefined;
  readonly onCategoryRename:
    | ((newName: LocalizedString, categoryIndex: number) => void)
    | undefined;
  readonly onEdit:
    | ((categoryIndex: number, itemIndex: number, querySpec: QuerySpec) => void)
    | undefined;
  readonly onLoad:
    | ((
        categoryIndex: number,
        itemIndex: number,
        value: number | string
      ) => void)
    | undefined;
  readonly onRename:
    | ((categoryIndex: number, itemIndex: number, newLabel: string) => void)
    | undefined;
}): JSX.Element | null {
  const checkEmptyItems = mode === 'picker';
  const targetRef = React.useRef<HTMLElement | null>(null);
  const registerTarget = (element: HTMLElement | null): void => {
    targetRef.current = element;
  };
  React.useLayoutEffect(() => {
    targetRef.current?.focus({ preventScroll: true });
    targetRef.current?.scrollIntoView?.({ block: 'center' });
  }, [target]);

  /**
   * If checkEmptyItems is false, show category. Else, check if category contains custom stats
   * or if it contains default stats which aren't isVisible as false
   */
  const shouldShowCategory = (
    items: RA<CustomStat | DefaultStat> | undefined
  ): boolean => !checkEmptyItems || (items ?? []).some(isVisible);

  return pageLayout === undefined ? null : (
    <>
      {pageLayout.categories.map(
        ({ label, items }, categoryIndex) =>
          shouldShowCategory(items) && (
            <li
              ref={
                target?.categoryIndex === categoryIndex &&
                target.itemIndex === undefined
                  ? registerTarget
                  : undefined
              }
              tabIndex={checkEmptyItems ? undefined : -1}
              className={
                checkEmptyItems
                  ? ''
                  : `flex min-w-0 flex-col rounded-lg border border-gray-200 bg-[color:var(--form-foreground)] shadow-sm focus:ring-2 focus:ring-brand-400 dark:border-neutral-700
                     ${handleAdd === undefined ? '' : 'gap-2 p-4'}`
              }
              key={categoryIndex}
            >
              {handleCategoryRename === undefined ? (
                checkEmptyItems ? (
                  <h5 className="font-semibold">{label}</h5>
                ) : (
                  <h3 className="rounded-t-lg bg-[color:color-mix(in_srgb,var(--accent-color-300)_12%,transparent)] px-5 py-3 text-lg font-semibold leading-snug [overflow-wrap:anywhere]">
                    {label}
                  </h3>
                )
              ) : (
                <div className="flex items-center gap-2">
                  <Input.Text
                    required
                    className="min-w-0 flex-1"
                    value={label.trim() === '' ? '' : label}
                    onValueChange={(newname): void =>
                      handleCategoryRename(newname, categoryIndex)
                    }
                  />
                  {handleMove && (
                    <MoveButtons
                      count={pageLayout.categories.length}
                      index={categoryIndex}
                      label={label}
                      onMove={(direction): void =>
                        handleMove(direction, categoryIndex)
                      }
                    />
                  )}
                </div>
              )}
              <CategoryRows
                mode={mode === 'edit' && !hasPermission ? 'locked' : mode}
                target={
                  target?.categoryIndex === categoryIndex ? target : undefined
                }
              >
                {areItemsValid(items) ? (
                  items.map((item, itemIndex) =>
                    isVisible(item) ? (
                      <StatItem
                        categoryIndex={categoryIndex}
                        formatterSpec={formatterSpec}
                        hasPermission={hasPermission}
                        item={item}
                        itemIndex={itemIndex}
                        key={itemIndex}
                        moveButtons={
                          handleMove && (
                            <MoveButtons
                              count={items.length}
                              index={itemIndex}
                              label={item.label}
                              onMove={(direction): void =>
                                handleMove(direction, categoryIndex, itemIndex)
                              }
                            />
                          )
                        }
                        targetRef={
                          target?.categoryIndex === categoryIndex &&
                          target.itemIndex === itemIndex
                            ? registerTarget
                            : undefined
                        }
                        onClick={
                          item.type === 'DefaultStat' &&
                          checkEmptyItems &&
                          handleClick !== undefined
                            ? (): void =>
                                handleClick({
                                  type: 'DefaultStat',
                                  pageName: item.pageName,
                                  categoryName: item.categoryName,
                                  itemName: item.itemName,
                                  label: item.label,
                                  itemValue: item.itemValue,
                                  itemType: item.itemType,
                                  pathToValue:
                                    item.itemType === 'BackEndStat' &&
                                    item.itemName === 'phantomItem'
                                      ? item.label
                                      : item.pathToValue,
                                })
                            : undefined
                        }
                        onClone={
                          handleClick &&
                          ((): void => handleClick(item, categoryIndex))
                        }
                        onEdit={
                          // REFACTOR: Use if/else conditions
                          checkEmptyItems ||
                          handleEdit === undefined ||
                          handleClick === undefined
                            ? undefined
                            : item.type === 'DefaultStat'
                              ? (querySpec, itemName): void =>
                                  handleClick(
                                    {
                                      type: 'CustomStat',
                                      label: itemName,
                                      querySpec: {
                                        tableName: querySpec.tableName,
                                        fields: querySpec.fields,
                                        isDistinct: querySpec.isDistinct,
                                      },
                                    },
                                    categoryIndex,
                                    itemIndex
                                  )
                              : (querySpec): void =>
                                  handleEdit?.(
                                    categoryIndex,
                                    itemIndex,
                                    querySpec
                                  )
                        }
                        onLoad={onLoad}
                        onRemove={
                          typeof handleRemove === 'function'
                            ? (): void => handleRemove(categoryIndex, itemIndex)
                            : undefined
                        }
                        onRename={
                          typeof handleRename === 'function'
                            ? (newLabel): void => {
                                handleRename(
                                  categoryIndex,
                                  itemIndex,
                                  newLabel
                                );
                              }
                            : undefined
                        }
                      />
                    ) : undefined
                  )
                ) : (
                  <ItemOverride item={items[0]} />
                )}
              </CategoryRows>
              {typeof handleCategoryRename === 'function' ? (
                <span className="-mt-2 flex-1" />
              ) : null}
              {typeof handleAdd === 'function' ? (
                <div className="flex gap-2">
                  {typeof handleRemove === 'function' ? (
                    <DeleteStatsCategory
                      categoryLabel={label}
                      onDelete={() => handleRemove(categoryIndex, undefined)}
                    />
                  ) : null}
                  <span className="-ml-2 flex-1" />
                  <Button.Small
                    variant={className.infoButton}
                    onClick={(): void => handleAdd(categoryIndex)}
                  >
                    {commonText.add()}
                  </Button.Small>
                </div>
              ) : null}
            </li>
          )
      )}

      {handleAdd !== undefined && (
        <Button.Secondary
          className="!p-4 font-bold outline outline-1 outline-neutral-300 dark:outline-neutral-800"
          onClick={(): void => handleAdd(undefined)}
        >
          {statsText.addACategory()}
        </Button.Secondary>
      )}
    </>
  );
}
