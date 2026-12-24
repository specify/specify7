import React from 'react';

import { useBooleanState } from '../../hooks/useBooleanState';
import { commonText } from '../../localization/common';
import { statsText } from '../../localization/stats';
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

  if (handleRename !== undefined && hasPermission)
    return (
      <>
        <Input.Text
          required
          aria-label={statsText.itemName()}
          className="min-w-0 py-0"
          forwardRef={targetRef}
          value={label}
          onValueChange={handleRename}
        />
        <span className="text-right font-medium tabular-nums">
          {displayValue}
        </span>
        <Button.Icon
          className="p-0.5 [&>svg]:h-4 [&>svg]:w-4"
          icon="trash"
          title={commonText.remove()}
          onClick={handleRemove}
        />
      </>
    );

  // The picker selects a statistic. Both dashboards open its query.
  const mode = handleClone === undefined ? 'preview' : 'statistic';
  const handleClickResolved =
    handleClick ??
    (handleRename === undefined && query !== undefined
      ? handleOpen
      : undefined);
  return (
    <>
      <li
        ref={targetRef}
        tabIndex={targetRef === undefined ? undefined : -1}
        className="flex focus:ring-2 focus:ring-inset focus:ring-brand-400"
      >
        <Button.LikeLink
          className="min-w-0 flex-1 !items-baseline justify-between rounded text-sm leading-5 enabled:hover:underline focus-visible:ring-2 focus-visible:ring-brand-400"
          onClick={handleClickResolved}
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
          <span className="shrink-0 font-medium tabular-nums">
            {displayValue}
          </span>
        </Button.LikeLink>
      </li>

      {isOpen && query !== undefined ? (
        <FrontEndStatsResultDialog
          label={label}
          query={query}
          mode={mode}
          onClone={hasPermission ? handleClone : undefined}
          onClose={handleClose}
          onEdit={hasPermission ? handleEdit : undefined}
        />
      ) : undefined}
    </>
  );
}
