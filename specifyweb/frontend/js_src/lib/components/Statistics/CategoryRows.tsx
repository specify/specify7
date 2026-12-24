import React from 'react';

import { commonText } from '../../localization/common';
import type { RA } from '../../utils/types';
import { Ul } from '../Atoms';
import { icons } from '../Atoms/Icons';
import type { StatTarget } from './Categories';

export type CategoryMode = 'edit' | 'picker' | 'preview' | 'view';

const previewRows = 4;

export function CategoryRows({
  children,
  mode,
  target,
}: {
  readonly children: JSX.Element | RA<JSX.Element | undefined>;
  readonly mode: CategoryMode | 'locked';
  readonly target?: StatTarget;
}): JSX.Element {
  if (mode === 'picker')
    return <Ul className="p-0 [&_button]:py-0.5">{children}</Ul>;
  if (mode === 'edit')
    return (
      <Ul className="grid max-h-96 grid-cols-[auto_minmax(5rem,1fr)_max-content_auto] items-center gap-2 overflow-auto p-2">
        {children}
      </Ul>
    );
  const rows = React.Children.toArray(children);
  const hasMore = mode !== 'locked' && rows.length > previewRows;
  const visible = hasMore ? rows.slice(0, previewRows) : rows;
  return (
    <>
      <Ul className="flex-1 divide-y divide-gray-100 px-5 py-1 dark:divide-neutral-700">
        {visible}
      </Ul>
      {hasMore && (
        <MoreRows preview={mode === 'preview'} target={target}>
          {rows.slice(previewRows)}
        </MoreRows>
      )}
    </>
  );
}

function MoreRows({
  children,
  preview,
  target,
}: {
  readonly children: React.ReactNode;
  readonly preview: boolean;
  readonly target?: StatTarget;
}): JSX.Element {
  const [expanded, setExpanded] = React.useState(false);
  const [collapsedTarget, setCollapsedTarget] = React.useState<StatTarget>();
  // Reveal search hits before Categories focuses the target row.
  const showAll =
    expanded ||
    (target !== collapsedTarget && (target?.itemIndex ?? 0) >= previewRows);
  const label = showAll ? commonText.collapse() : commonText.showMore();
  const icon = showAll ? icons.chevronUp : icons.chevronDown;
  const toggle = (): void => {
    setExpanded(!showAll);
    setCollapsedTarget(target);
  };
  return (
    <>
      {/* The Statistics page loads collapsed counts for TSV export. */}
      {(!preview || showAll) && (
        <Ul
          className="divide-y divide-gray-100 px-5 pb-1 dark:divide-neutral-700"
          hidden={!showAll}
        >
          {children}
        </Ul>
      )}
      <button
        aria-expanded={showAll}
        className="flex items-center justify-center gap-1 border-t border-gray-100 px-4 py-2 text-sm font-medium text-brand-400 hover:underline dark:border-neutral-700 dark:text-brand-200 [&>svg]:h-4 [&>svg]:w-4"
        type="button"
        onClick={toggle}
      >
        {label}
        {icon}
      </button>
    </>
  );
}
