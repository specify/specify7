import React from 'react';

import { useBooleanState } from '../../hooks/useBooleanState';
import { commonText } from '../../localization/common';
import { Button } from '../Atoms/Button';
import { Input } from '../Atoms/Form';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import type { SpQuery } from '../DataModel/types';
import { FrontEndStatsResultDialog } from './ResultsDialog';
import type { QuerySpec } from './types';

export function StatsResult({
  value,
  query,
  label,
  hasPermission,
  targetRef,
  onClick: handleClick,
  onRemove: handleRemove,
  onEdit: handleEdit,
  onRename: handleRename,
  onClone: handleClone,
}: {
  readonly value: number | string | undefined;
  readonly query: SpecifyResource<SpQuery> | undefined;
  readonly hasPermission: boolean;
  readonly targetRef?: React.RefCallback<HTMLElement>;
  readonly label: string | undefined;
  readonly onClick: (() => void) | undefined;
  readonly onRemove: (() => void) | undefined;
  readonly onEdit: ((querySpec: QuerySpec) => void) | undefined;
  readonly onRename: ((newLabel: string) => void) | undefined;
  readonly onClone: (() => void) | undefined;
}): JSX.Element {
  const [isOpen, handleOpen, handleClose] = useBooleanState();
  if (label === undefined) return <li>{commonText.loading()}</li>;
  const displayValue = value ?? commonText.loading();

  // A preview has no item actions, including opening the query builder.
  if (
    handleClone === undefined &&
    handleClick === undefined &&
    handleEdit === undefined &&
    handleRename === undefined
  )
    return (
      <li className="flex items-baseline justify-between gap-3 py-2.5 text-sm">
        <span className="min-w-0 text-gray-700 [overflow-wrap:anywhere] dark:text-neutral-300">
          {label}
        </span>
        <span className="shrink-0 text-base font-semibold tabular-nums">
          {displayValue}
        </span>
      </li>
    );

  if (handleRename !== undefined && hasPermission)
    return (
      <>
        <Button.Icon
          icon="trash"
          title={commonText.remove()}
          onClick={handleRemove}
        />
        <Input.Text
          required
          forwardRef={targetRef}
          value={label}
          onValueChange={handleRename}
        />
        <span className="self-center text-right">{displayValue}</span>
      </>
    );

  // The add dialog selects a statistic. The full page opens its query.
  const isDisabled = handleRename !== undefined && !hasPermission;
  const handleClickResolved =
    handleClick ?? (isDisabled || query === undefined ? undefined : handleOpen);
  return (
    <>
      <li
        ref={targetRef}
        tabIndex={targetRef === undefined ? undefined : -1}
        className="flex gap-2 focus:ring-2 focus:ring-brand-400"
      >
        <Button.LikeLink className="flex-1" onClick={handleClickResolved}>
          <span className="self-start" style={{ wordBreak: 'break-word' }}>
            {label}
          </span>
          <span className="-ml-2 flex-1" />
          <span className="min-w-fit self-start">{displayValue}</span>
        </Button.LikeLink>
      </li>

      {isOpen && query !== undefined ? (
        <FrontEndStatsResultDialog
          label={label}
          query={query}
          showClone
          onClone={hasPermission ? handleClone : undefined}
          onClose={handleClose}
          onEdit={hasPermission ? handleEdit : undefined}
        />
      ) : undefined}
    </>
  );
}
