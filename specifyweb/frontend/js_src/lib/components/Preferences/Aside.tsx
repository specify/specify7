import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { preferencesText } from '../../localization/preferences';
import type { IR, RA, WritableArray } from '../../utils/types';
import { icons } from '../Atoms/Icons';
import { SectionSidebar } from '../Molecules/SectionSidebar';
import { pathIsOverlay } from '../Router/UnloadProtect';
import type { VisiblePreferenceCategory } from './index';
import type { GenericPreferences } from './types';

const categoryIcons: IR<JSX.Element> = {
  general: icons.adjustments,
  welcomePage: icons.template,
  header: icons.viewList,
  interactions: icons.chat,
  form: icons.pencilAt,
  chooseCollection: icons.collection,
  attachments: icons.photos,
  treeEditor: icons.tree,
  treeManagement: icons.tree,
  queryBuilder: icons.documentSearch,
  dataViews: icons.eye,
  recordMerging: icons.merge,
  reports: icons.documentReport,
  workBench: icons.table,
  appResources: icons.folder,
  leaflet: icons.globe,
  batchEdit: icons.batchEdit,
  keyboardShortcuts: icons.key,
  statistics: icons.chartBar,
  auditing: icons.history,
  formatting: icons.calendar,
};

type Section = {
  readonly id: string;
  readonly title: GenericPreferences[string]['title'];
  readonly icon?: JSX.Element;
  readonly count: number;
};

export function preferenceSections(
  definitions: RA<VisiblePreferenceCategory>,
  bySubcategory: boolean
): RA<Section> {
  return definitions.flatMap(([id, { title, subCategories }]) =>
    bySubcategory
      ? subCategories.map(([key, group]) => ({
          id: `${id}.${key}`,
          icon: categoryIcons[key],
          title: group.title,
          count: group.items.length,
        }))
      : [
          {
            id,
            icon: categoryIcons[id],
            title,
            count: subCategories.reduce(
              (total, [, group]) => total + group.items.length,
              0
            ),
          },
        ]
  );
}

const headingOffset = 48;

export function usePreferenceNavigation(
  sections: RA<Section>,
  query: string,
  embedded: boolean
): {
  readonly active: number;
  readonly registerSection: (
    index: number,
    element: HTMLElement | null
  ) => void;
  readonly scroller: React.RefObject<HTMLDivElement>;
  readonly handleScroll: React.UIEventHandler<HTMLDivElement>;
  readonly jumpTo: (index: number) => void;
} {
  const location = useLocation();
  const navigate = useNavigate();
  const scroller = React.useRef<HTMLDivElement>(null);
  const references = React.useRef<WritableArray<HTMLElement | null>>([]);
  const registerSection = React.useCallback(
    (index: number, element: HTMLElement | null) => {
      references.current[index] = element;
    },
    []
  );
  const hash = location.hash.slice(1).toLowerCase();
  const savedIndex = React.useRef(
    embedded
      ? 0
      : Math.max(
          0,
          sections.findIndex(({ id }) => id.toLowerCase() === hash)
        )
  );
  const [active, setActive] = React.useState(savedIndex.current);

  // Search results always start at the top. Leaving search restores the full list.
  const { align, anchor } = useSectionAnchor(
    scroller,
    references,
    sections.length > 0
  );
  React.useLayoutEffect(() => {
    const index = query === '' ? savedIndex.current : 0;
    setActive(index);
    align(index);
  }, [query, align]);

  const select = (index: number): void => {
    setActive(index);
    if (query !== '') return;
    savedIndex.current = index;
    const id = sections[index]?.id;
    if (
      !embedded &&
      !pathIsOverlay(location.pathname) &&
      id !== undefined &&
      location.hash !== `#${id}`
    )
      navigate({ hash: id, search: location.search }, { replace: true });
  };

  const handleScroll = ({
    currentTarget,
  }: React.UIEvent<HTMLDivElement>): void => {
    if (currentTarget.scrollTop === anchor.current?.top) return;
    anchor.current = undefined;
    const index = visibleSection(
      currentTarget,
      references.current,
      sections.length
    );
    if (active !== index) select(index);
  };

  return {
    active,
    registerSection,
    scroller,
    handleScroll,
    jumpTo(index): void {
      select(index);
      align(index);
    },
  };
}

type ScrollAnchor = { readonly index: number; readonly top: number };

function useSectionAnchor(
  scroller: React.RefObject<HTMLDivElement>,
  references: React.MutableRefObject<WritableArray<HTMLElement | null>>,
  hasResults: boolean
): {
  readonly align: (index: number) => void;
  readonly anchor: React.MutableRefObject<ScrollAnchor | undefined>;
} {
  /*
   * Keep the section aligned while asynchronous controls above it finish
   * loading. A manual scroll releases the section immediately.
   */
  const anchor = React.useRef<ScrollAnchor>();
  const align = React.useCallback(
    (index: number): void => {
      const container = scroller.current;
      const section = references.current[index];
      if (container === null || section === null || section === undefined)
        return;
      container.scrollTop = index === 0 ? 0 : section.offsetTop;
      anchor.current = { index, top: container.scrollTop };
    },
    [scroller, references]
  );

  React.useLayoutEffect(() => {
    const content = scroller.current?.firstElementChild;
    if (!hasResults || content === null || content === undefined)
      return undefined;
    const observer = new ResizeObserver(() => {
      if (
        anchor.current !== undefined &&
        anchor.current.top === scroller.current?.scrollTop
      )
        align(anchor.current.index);
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [hasResults, align, scroller]);

  return { align, anchor };
}

function visibleSection(
  currentTarget: HTMLDivElement,
  references: RA<HTMLElement | null>,
  sectionCount: number
): number {
  const { scrollTop, clientHeight, scrollHeight } = currentTarget;
  // The last section can be too short to reach the top.
  const atEnd = scrollTop > 0 && scrollTop + clientHeight >= scrollHeight - 1;
  const next = references.findIndex(
    (element) =>
      element !== null && element.offsetTop > scrollTop + headingOffset
  );
  return atEnd || next === -1 ? sectionCount - 1 : Math.max(0, next - 1);
}

export function PreferencesAside({
  sections,
  active,
  onSelect: handleSelect,
}: {
  readonly sections: RA<Section>;
  readonly active: number;
  readonly onSelect: (index: number) => void;
}): JSX.Element {
  return (
    <SectionSidebar
      label={preferencesText.categories()}
      current={sections[active]?.id}
      groups={[
        {
          title: preferencesText.categories(),
          entries: sections.map(({ id, title, count, icon }, index) => ({
            id,
            label: typeof title === 'function' ? title() : title,
            icon: icon ?? icons.hashtag,
            count,
            href: '#' + id,
            onSelect: (): void => handleSelect(index),
          })),
        },
      ]}
    />
  );
}
