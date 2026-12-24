import React from 'react';

import { commonText } from '../../localization/common';
import { statsText } from '../../localization/stats';
import type { RA } from '../../utils/types';
import { Ul } from '../Atoms';
import { icons } from '../Atoms/Icons';
import { DateElement } from '../Molecules/DateElement';
import { StatsRefreshButton } from './Buttons';
import { areItemsValid, isVisible, ItemOverride } from './Categories';
import { StatItem } from './StatItems';
import type { StatFormatterSpec, StatLayout } from './types';

type Page = { readonly isShared: boolean; readonly pageIndex: number };
type PreviewValues = {
  readonly formatterSpec: StatFormatterSpec;
  readonly onLoad: (
    categoryIndex: number,
    itemIndex: number,
    value: number | string
  ) => void;
  readonly onMissing: (categoryIndex: number, itemIndex: number) => void;
};

export function StatisticsPreview({
  activePage,
  sharedLayout,
  personalLayout,
  onSelect: handleSelect,
  onRefresh: handleRefresh,
  ...values
}: PreviewValues & {
  readonly activePage: Page;
  readonly sharedLayout: RA<StatLayout>;
  readonly personalLayout: RA<StatLayout>;
  readonly onSelect: (page: Page) => void;
  readonly onRefresh: () => void;
}): JSX.Element {
  const { isShared, pageIndex } = activePage;
  const page = (isShared ? sharedLayout : personalLayout)[pageIndex];
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-gray-300 dark:border-neutral-700">
        <nav
          aria-label={statsText.statistics()}
          className="flex min-w-0 flex-wrap gap-x-5"
        >
          {[sharedLayout, personalLayout].map((pages, group) =>
            pages.map(({ label }, index) => {
              const shared = group === 0;
              const selected = shared === isShared && index === pageIndex;
              return (
                <button
                  key={index}
                  aria-current={selected ? 'page' : undefined}
                  className={`flex min-w-0 items-center gap-2 border-b-[3px] px-1 py-3 font-semibold [overflow-wrap:anywhere] [&>svg]:h-5 [&>svg]:w-5 [&>svg]:shrink-0 ${selected ? 'border-brand-400 text-brand-400 dark:border-brand-200 dark:text-brand-200' : 'border-transparent text-gray-600 hover:border-gray-300 dark:text-neutral-400'}`}
                  title={shared ? statsText.shared() : statsText.private()}
                  type="button"
                  onClick={(): void =>
                    handleSelect({ isShared: shared, pageIndex: index })
                  }
                >
                  {shared ? icons.users : icons.userCircle}
                  {label}
                </button>
              );
            })
          )}
        </nav>
        <div className="flex items-center gap-2 py-1 text-sm text-gray-600 dark:text-neutral-400">
          {page?.lastUpdated !== undefined && (
            <span>
              {`${statsText.lastRefreshed()} `}
              <DateElement date={page.lastUpdated} />
            </span>
          )}
          <StatsRefreshButton compact onClick={handleRefresh} />
        </div>
      </div>
      {page?.categories.length > 0 ? (
        <Ul
          className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-5 [&:has([aria-expanded=true])]:items-start"
          key={`${isShared ? 'shared' : 'private'}-${pageIndex}`}
        >
          {page.categories.map((category, categoryIndex) => (
            <PreviewCategory
              {...values}
              category={category}
              categoryIndex={categoryIndex}
              key={categoryIndex}
            />
          ))}
        </Ul>
      ) : (
        <p>{commonText.noResults()}</p>
      )}
    </div>
  );
}

const previewRows = 4;

function PreviewCategory({
  category: { label, items },
  categoryIndex,
  formatterSpec,
  onLoad,
  onMissing: handleMissing,
}: PreviewValues & {
  readonly category: StatLayout['categories'][number];
  readonly categoryIndex: number;
}): JSX.Element {
  const [expanded, setExpanded] = React.useState(false);
  const rows = items.flatMap((item, itemIndex) =>
    isVisible(item) ? [{ item, itemIndex }] : []
  );
  return (
    <li className="flex min-w-0 flex-col rounded-lg border border-gray-200 bg-[color:var(--form-foreground)] shadow-sm dark:border-neutral-700">
      <h3 className="rounded-t-lg bg-[color:color-mix(in_srgb,var(--accent-color-300)_12%,transparent)] px-5 py-3 text-lg font-semibold leading-snug [overflow-wrap:anywhere]">
        {label}
      </h3>
      {areItemsValid(items) ? (
        <>
          <Ul className="flex-1 divide-y divide-gray-100 px-5 py-1 dark:divide-neutral-700">
            {(expanded ? rows : rows.slice(0, previewRows)).map(
              ({ item, itemIndex }) => (
                <StatItem
                  categoryIndex={categoryIndex}
                  formatterSpec={formatterSpec}
                  hasPermission={false}
                  item={item}
                  itemIndex={itemIndex}
                  key={itemIndex}
                  onClick={undefined}
                  onClone={undefined}
                  onEdit={undefined}
                  onLoad={onLoad}
                  onRemove={(): void => handleMissing(categoryIndex, itemIndex)}
                  onRename={undefined}
                />
              )
            )}
          </Ul>
          {rows.length > previewRows && (
            <button
              aria-expanded={expanded}
              className="flex items-center justify-center gap-1 border-t border-gray-100 px-4 py-2 text-sm font-medium text-brand-400 hover:underline dark:border-neutral-700 dark:text-brand-200 [&>svg]:h-4 [&>svg]:w-4"
              type="button"
              onClick={(): void => setExpanded(!expanded)}
            >
              {expanded ? commonText.collapse() : commonText.showMore()}
              {expanded ? icons.chevronUp : icons.chevronDown}
            </button>
          )}
        </>
      ) : (
        <p className="px-5 py-3">
          <ItemOverride item={items[0]} />
        </p>
      )}
    </li>
  );
}
