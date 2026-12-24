import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';

import { commonText } from '../../localization/common';
import { preferencesText } from '../../localization/preferences';
import type { RA } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { Input, Select } from '../Atoms/Form';

type SearchItem = {
  readonly id: string;
  readonly label: string;
  readonly caption?: string;
  readonly icon?: JSX.Element;
  readonly onSelect: () => void;
};

export type SectionEntry = SearchItem & {
  readonly count?: number;
  readonly href?: string;
  readonly action?: JSX.Element;
  readonly getSearchItems?: (
    matches: (label: string) => boolean
  ) => RA<SearchItem>;
};

type VisibleEntry = SectionEntry & { readonly parentLabel?: string };

type Group = {
  readonly title: string;
  readonly action?: JSX.Element;
  readonly entries: RA<SectionEntry>;
};

/** Custom search can supply ranked groups and a notice for truncated results. */
type ControlledSearch = {
  readonly label: LocalizedString;
  readonly query: string;
  readonly onChange: (query: string) => void;
  readonly notice?: LocalizedString;
};

const sidebarStyle = {
  nav: 'flex min-h-0 min-w-0 shrink-0 flex-col gap-2 md:w-56 lg:w-64 md:rounded-md md:border md:border-gray-300 md:bg-[color:var(--form-foreground)] md:p-2 dark:md:border-neutral-700 print:hidden',
  search: 'relative flex items-center',
  results: '',
};
const tabStyle = {
  nav: 'flex min-w-0 flex-auto flex-wrap items-center gap-x-5 print:hidden',
  search: 'relative my-2 ml-auto flex w-full items-center sm:w-64',
  results: 'max-h-60 w-full pb-2',
};

export function SectionSidebar({
  label,
  groups,
  current,
  searchable = false,
  editing = false,
  tabs = false,
}: {
  readonly label: LocalizedString;
  readonly groups: RA<Group>;
  readonly current?: string;
  readonly searchable?: ControlledSearch | boolean;
  readonly editing?: boolean;
  readonly tabs?: boolean;
}): JSX.Element {
  const [localQuery, setLocalQuery] = React.useState('');
  const search = typeof searchable === 'object' ? searchable : undefined;
  const query = search?.query ?? localQuery;
  const setQuery = search?.onChange ?? setLocalQuery;
  const searchLabel =
    search?.label ?? commonText.searchFor({ resource: label });
  const input = React.useRef<HTMLInputElement>(null);
  const list = React.useRef<HTMLUListElement>(null);
  const terms = query.trim().toLowerCase().split(/\s+/u);
  const matches = (text: string): boolean => {
    const normalized = text.toLowerCase();
    return terms.every((term) => normalized.includes(term));
  };
  const visible =
    search !== undefined || query.trim() === ''
      ? groups
      : groups
          .map((group) => ({
            ...group,
            entries: group.entries.flatMap((entry): RA<VisibleEntry> => {
              const items = entry.getSearchItems?.(matches) ?? [];
              if (
                items.length === 0 &&
                !matches(`${entry.label} ${entry.caption ?? ''}`)
              )
                return [];
              return [
                entry,
                ...items.map((item) => ({
                  ...item,
                  id: `${entry.id}:${item.id}`,
                  parentLabel: entry.label,
                })),
              ];
            }),
          }))
          .filter((group) => group.entries.length > 0);
  const entries = visible.flatMap((group) => group.entries);
  const selected = entries.find((entry) => entry.id === current);
  const showFirst = search !== undefined && query.trim() !== '';
  const showTabs = tabs && query.trim() === '' && visible.length > 0;
  const style = tabs ? tabStyle : sidebarStyle;
  React.useEffect(() => {
    // Keep the first ranked match in view while typing, even after a long scroll.
    if (showFirst && document.activeElement === input.current && list.current) {
      list.current.scrollTop = 0;
      return;
    }
    list.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [current, query, showFirst]);
  const clear = (): void => {
    setQuery('');
    input.current?.focus();
  };
  return (
    <nav aria-label={label} className={style.nav}>
      {showTabs && <SectionTabs current={current} groups={groups} />}
      {searchable !== false && (
        <div className={style.search}>
          <Input.Generic
            type="search"
            forwardRef={input}
            className="min-w-0 pr-8 [&::-webkit-search-cancel-button]:hidden"
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={query}
            onValueChange={setQuery}
            onKeyDown={(event): void => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                if (showFirst) entries[0]?.onSelect();
              }
              if (event.key === 'Escape' && query !== '') {
                event.preventDefault();
                event.stopPropagation();
                clear();
              }
            }}
          />
          {query !== '' && (
            <Button.Icon
              className="absolute right-1"
              icon="x"
              title={preferencesText.clearSearch()}
              onClick={clear}
            />
          )}
        </div>
      )}
      {search?.notice !== undefined && (
        <p className="px-2 text-xs" role="status">
          {search.notice}
        </p>
      )}
      {visible.length === 0 && (
        <p className="w-full p-2 text-sm" role="status">
          {commonText.noResults()}
        </p>
      )}
      {!showTabs && visible.length > 0 && (
        <>
          {!editing && (
            <Select
              className="md:hidden"
              aria-label={label}
              value={selected?.id ?? ''}
              onValueChange={(id): void =>
                entries.find((entry) => entry.id === id)?.onSelect()
              }
            >
              {selected === undefined && (
                <option disabled value="">
                  {label}
                </option>
              )}
              {visible.map((group) => (
                <optgroup key={group.title} label={group.title}>
                  {group.entries.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {getOptionLabel(entry)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          )}
          <ul
            ref={list}
            className={`min-h-0 flex-col gap-3 overflow-y-auto md:flex ${editing ? 'flex max-h-60 md:max-h-none' : 'hidden'} ${style.results}`}
          >
            {visible.map((group) => (
              <li key={group.title}>
                <div className="flex items-center justify-between px-3 py-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-neutral-400">
                    {group.title}
                  </h3>
                  {group.action}
                </div>
                <ul className="flex flex-col gap-0.5">
                  {group.entries.map((entry) => (
                    <li className="flex items-center" key={entry.id}>
                      <SidebarItem
                        active={entry.id === current}
                        entry={entry}
                      />
                      {entry.action}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
    </nav>
  );
}

function SectionTabs({
  groups,
  current,
}: {
  readonly groups: RA<Group>;
  readonly current?: string;
}): JSX.Element {
  return (
    <ul className="flex min-w-0 flex-wrap gap-x-4">
      {groups.map(({ title, entries, action }) => (
        <li className="flex min-w-0 flex-wrap items-center gap-x-1" key={title}>
          <h3 className="sr-only">{title}</h3>
          <ul className="flex min-w-0 flex-wrap gap-x-3">
            {entries.map(
              ({
                id,
                label,
                icon,
                action: pageAction,
                onSelect: handleSelect,
              }) => (
                <li className="flex min-w-0 items-center" key={id}>
                  <button
                    aria-current={id === current ? 'page' : undefined}
                    className={`flex min-w-0 max-w-xs items-center gap-1.5 overflow-x-auto whitespace-nowrap border-b-2 px-1 py-2 font-semibold [&>svg]:h-5 [&>svg]:w-5 [&>svg]:shrink-0 ${id === current ? 'border-brand-400 text-brand-400 dark:border-brand-200 dark:text-brand-200' : 'border-transparent text-gray-600 hover:border-gray-400 dark:text-neutral-400'}`}
                    title={title}
                    type="button"
                    onClick={handleSelect}
                  >
                    {icon}
                    {label}
                  </button>
                  {pageAction}
                </li>
              )
            )}
          </ul>
          {action}
        </li>
      ))}
    </ul>
  );
}

function hasCaption(
  entry: SectionEntry
): entry is SectionEntry & { readonly caption: string } {
  const { caption, label } = entry;
  return caption !== undefined && caption !== '' && caption !== label;
}

function getOptionLabel(entry: VisibleEntry): string {
  if (entry.parentLabel !== undefined)
    return [entry.parentLabel, entry.caption, entry.label]
      .filter(Boolean)
      .join(' › ');
  return hasCaption(entry) ? `${entry.label} (${entry.caption})` : entry.label;
}

function EntryLabel({
  active,
  entry,
}: {
  readonly active: boolean;
  readonly entry: SectionEntry;
}): JSX.Element {
  return (
    <>
      {entry.icon && (
        <span
          className={`shrink-0 [&>svg]:h-5 [&>svg]:w-5 ${active ? 'text-brand-400 dark:text-brand-200' : 'text-gray-500 dark:text-neutral-400'}`}
        >
          {entry.icon}
        </span>
      )}
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {entry.label}
        {hasCaption(entry) && (
          <span className="block text-xs font-normal text-gray-600 dark:text-neutral-300">
            {entry.caption}
          </span>
        )}
      </span>
      {entry.count !== undefined && (
        <span
          aria-hidden
          className="text-xs tabular-nums text-gray-600 dark:text-neutral-300"
        >
          {entry.count}
        </span>
      )}
    </>
  );
}

function SidebarItem({
  active,
  entry,
}: {
  readonly active: boolean;
  readonly entry: VisibleEntry;
}): JSX.Element {
  const style = `flex min-w-0 flex-1 items-center gap-2.5 rounded border-l-4 px-2 py-2 text-left text-sm
                  ${active ? 'border-brand-400 bg-[color-mix(in_srgb,var(--accent-color-300)_18%,transparent)] font-semibold dark:border-brand-200' : 'border-transparent hover:bg-gray-100 dark:hover:bg-neutral-700'}`;
  const { href, label, onSelect: handleSelect, parentLabel } = entry;
  if (parentLabel !== undefined)
    return (
      <button className={`ml-2 ${style}`} type="button" onClick={handleSelect}>
        <EntryLabel active={active} entry={entry} />
      </button>
    );
  return href === undefined ? (
    <Button.Small
      className={`min-w-0 max-w-xs flex-1 !justify-start overflow-x-auto normal-case !dark:bg-[color:var(--secondary-light-button-color)] ${active ? '!bg-brand-400 !text-white !ring-brand-300' : ''}`}
      aria-current={active ? 'page' : undefined}
      onClick={handleSelect}
    >
      {label}
    </Button.Small>
  ) : (
    <a
      className={style}
      aria-current={active ? 'location' : undefined}
      href={href}
      onClick={(event): void => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        event.preventDefault();
        handleSelect();
      }}
    >
      <EntryLabel active={active} entry={entry} />
    </a>
  );
}
