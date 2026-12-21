import React from 'react';

import { useResizablePane } from '../../hooks/useResizablePane';
import { queryText } from '../../localization/query';

const initialNavigationWidth = 176;
const minimumNavigationWidth = 120;
const maximumNavigationFraction = 0.7;

export function ResizableQueryList({
  children,
}: {
  readonly children: readonly [JSX.Element, JSX.Element];
}): JSX.Element {
  const {
    containerRef,
    paneRef,
    minWidth,
    maxWidth,
    width,
    onKeyDown,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onLostPointerCapture,
  } = useResizablePane({
    initialWidth: initialNavigationWidth,
    minimumWidth: minimumNavigationWidth,
    maximumFraction: maximumNavigationFraction,
  });
  const id = React.useId();
  return (
    <div
      className="flex min-h-0 min-w-0 flex-1 overflow-hidden max-sm:flex-col max-sm:gap-3"
      ref={containerRef}
    >
      <div
        className="h-full min-h-0 shrink-0 max-sm:h-auto max-sm:max-h-[36%] max-sm:!w-full max-sm:overflow-auto"
        id={id}
        ref={paneRef}
        style={{ width }}
      >
        {children[0]}
      </div>
      <div
        aria-controls={id}
        aria-label={queryText.resizeQueryNavigation()}
        aria-orientation="vertical"
        aria-valuemax={Math.round(maxWidth)}
        aria-valuemin={Math.round(minWidth)}
        aria-valuenow={Math.round(width)}
        className="relative w-2 shrink-0 cursor-col-resize touch-none before:absolute before:inset-y-0 before:left-1/2 before:w-px before:bg-gray-200 hover:before:bg-gray-400 focus-visible:outline focus-visible:outline-brand-500 dark:before:bg-neutral-700 dark:hover:before:bg-neutral-500 max-sm:hidden"
        role="separator"
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={onLostPointerCapture}
      />
      {children[1]}
    </div>
  );
}
