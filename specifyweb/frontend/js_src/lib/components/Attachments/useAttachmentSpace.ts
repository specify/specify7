import React from 'react';

import { f } from '../../utils/functools';

/**
 * A shorter slide or a hidden metadata panel can clamp the enclosing form's
 * scrollTop. Reserve enough space to keep its position until the user scrolls.
 */
export function useAttachmentSpace(): {
  readonly body: React.RefObject<HTMLDivElement>;
  readonly reserveSpace: () => void;
  readonly releaseSpace: () => void;
} {
  const body = React.useRef<HTMLDivElement>(null);
  const release = React.useRef<() => void>(f.void);
  const releaseSpace = React.useCallback(() => {
    release.current();
    release.current = f.void;
  }, []);

  function reserveSpace(): void {
    const element = body.current;
    if (element === null) return;
    const height = attachmentHeightToKeep(element);
    releaseSpace();
    if (height > 0) release.current = reserveAttachmentSpace(element, height);
  }

  return { body, reserveSpace, releaseSpace };
}

function attachmentHeightToKeep(
  body: HTMLDivElement,
  parent = body.parentElement
): number {
  if (parent === null) return 0;
  const height = attachmentHeightToKeep(body, parent.parentElement);
  if (parent.scrollTop <= 0) return height;
  const remaining =
    parent.scrollHeight - parent.clientHeight - parent.scrollTop;
  return Math.max(height, body.offsetHeight - remaining);
}

function reserveAttachmentSpace(
  body: HTMLDivElement,
  height: number
): () => void {
  body.style.minHeight = `${height}px`;
  const release = (): void => {
    body.style.minHeight = '';
    window.removeEventListener('resize', release);
    window.removeEventListener('scroll', handleScroll, true);
  };
  const handleScroll = ({ target }: Event): void => {
    if (target instanceof Node && target.contains(body)) release();
  };
  window.addEventListener('resize', release);
  window.addEventListener('scroll', handleScroll, true);
  return release;
}
