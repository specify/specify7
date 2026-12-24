import React from 'react';

import { commonText } from '../../localization/common';
import { queryText } from '../../localization/query';
import { statsText } from '../../localization/stats';
import { Button } from '../Atoms/Button';
import { statisticsAreLoading, useStatisticsLoading } from './requests';

export type MoveDirection = 'down' | 'up';

export function MoveButtons({
  label,
  index,
  count,
  onMove: handleMove,
}: {
  readonly label: string;
  readonly index: number;
  readonly count: number;
  readonly onMove: (direction: MoveDirection) => void;
}): JSX.Element | null {
  if (count < 2) return null;
  return (
    <span className="inline-flex shrink-0 items-center">
      <Button.Icon
        className="p-0.5"
        disabled={index === 0}
        icon="chevronUp"
        title={commonText.colonLine({
          label: queryText.moveUp(),
          value: label,
        })}
        onClick={(): void => handleMove('up')}
      />
      <Button.Icon
        className="p-0.5"
        disabled={index === count - 1}
        icon="chevronDown"
        title={commonText.colonLine({
          label: queryText.moveDown(),
          value: label,
        })}
        onClick={(): void => handleMove('down')}
      />
    </span>
  );
}

export function StatsRefreshButton({
  onClick: handleClick,
}: {
  readonly onClick: () => void;
}): JSX.Element {
  const isLoading = useStatisticsLoading();
  return (
    <Button.BorderedGray
      disabled={isLoading}
      title={isLoading ? commonText.loading() : undefined}
      onClick={() => {
        if (!statisticsAreLoading()) handleClick();
      }}
    >
      {statsText.refresh()}
    </Button.BorderedGray>
  );
}
