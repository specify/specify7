import React from 'react';

import { useElementSize } from './useElementSize';

export function useResizablePane({
  initialWidth,
  minimumWidth,
  maximumFraction,
}: {
  readonly initialWidth: number;
  readonly minimumWidth: number;
  readonly maximumFraction: number;
}) {
  const [width, setWidth] = React.useState(initialWidth);
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const paneRef = React.useRef<HTMLDivElement | null>(null);
  const drag = React.useRef<{
    readonly pointerId: number;
    readonly startX: number;
    readonly startWidth: number;
    moved: boolean;
  }>();
  const { elementRef, elementWidth } = useElementSize();
  const maxWidth =
    elementWidth > 0
      ? elementWidth * maximumFraction
      : Math.max(initialWidth, width);
  const minWidth = Math.min(minimumWidth, maxWidth);
  const displayedWidth = Math.max(minWidth, Math.min(maxWidth, width));
  const setContainerRef = React.useCallback(
    (element: HTMLDivElement | null): void => {
      containerRef.current = element;
      elementRef(element);
    },
    [elementRef]
  );
  const resize = (newWidth: number): void => {
    const availableWidth = containerRef.current?.clientWidth ?? 0;
    if (availableWidth <= 0) return;
    const maximum = availableWidth * maximumFraction;
    setWidth(
      Math.max(Math.min(minimumWidth, maximum), Math.min(maximum, newWidth))
    );
  };

  return {
    containerRef: setContainerRef,
    paneRef,
    minWidth,
    maxWidth,
    width: displayedWidth,
    onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>): void => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      resize(displayedWidth + (event.key === 'ArrowRight' ? 10 : -10));
    },
    onPointerDown: (event: React.PointerEvent<HTMLDivElement>): void => {
      if (event.button !== 0 || drag.current !== undefined) return;
      event.preventDefault();
      drag.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startWidth:
          paneRef.current?.getBoundingClientRect().width ?? displayedWidth,
        moved: false,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: React.PointerEvent<HTMLDivElement>): void => {
      if (drag.current?.pointerId !== event.pointerId) return;
      if (event.clientX !== drag.current.startX) drag.current.moved = true;
      if (drag.current.moved)
        resize(drag.current.startWidth + event.clientX - drag.current.startX);
    },
    onPointerUp: (event: React.PointerEvent<HTMLDivElement>): void => {
      if (drag.current?.pointerId !== event.pointerId) return;
      if (drag.current.moved || event.clientX !== drag.current.startX)
        resize(drag.current.startWidth + event.clientX - drag.current.startX);
      drag.current = undefined;
    },
    onPointerCancel: (event: React.PointerEvent<HTMLDivElement>): void => {
      if (drag.current?.pointerId === event.pointerId) drag.current = undefined;
    },
    onLostPointerCapture: (event: React.PointerEvent<HTMLDivElement>): void => {
      if (drag.current?.pointerId === event.pointerId) drag.current = undefined;
    },
  };
}
