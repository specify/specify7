import React from 'react';

import { useAsyncState } from '../../hooks/useAsyncState';
import type { SerializedResource } from '../DataModel/helperTypes';
import type { Attachment } from '../DataModel/types';
import type { AttachmentThumbnail } from './attachments';
import {
  fetchThumbnail,
  normalizeExternalResourceURL,
  reportAttachmentServerFailure,
  resolveExternalThumbnail,
  useAttachmentServerStatus,
} from './attachments';

export function AttachmentPreview({
  attachment,
  onOpen: handleOpen,
}: {
  readonly attachment: SerializedResource<Attachment>;
  readonly onOpen: () => void;
}): JSX.Element {
  const attachmentServerStatus = useAttachmentServerStatus();
  const [thumbnail] = useAsyncState(
    React.useCallback(
      async () =>
        normalizeExternalResourceURL(attachment.resourceURL ?? '') !==
          undefined || attachmentServerStatus !== 'unavailable'
          ? fetchThumbnail(attachment)
          : undefined,
      [attachment, attachmentServerStatus]
    ),
    false
  );

  return (
    <div
      className={`
        flex items-center justify-center rounded bg-white
        outline outline-1 outline-neutral-300 transition
        dark:bg-black dark:outline-neutral-800
      `}
    >
      <button type="button" onClick={handleOpen}>
        <Thumbnail attachment={attachment} thumbnail={thumbnail} />
      </button>
    </div>
  );
}

export function Thumbnail({
  attachment,
  thumbnail,
}: {
  readonly attachment: SerializedResource<Attachment>;
  readonly thumbnail: AttachmentThumbnail | undefined;
}): JSX.Element | null {
  return thumbnail === undefined ? null : thumbnail.externalFallback !==
    undefined ? (
    <ExternalThumbnail
      attachment={attachment}
      key={thumbnail.src}
      thumbnail={thumbnail}
    />
  ) : (
    <img
      alt={
        typeof attachment.title === 'string' && attachment.title.length > 0
          ? attachment.title
          : thumbnail.alt
      }
      className={`
        max-h-full max-w-full border-2 border-white object-contain
        dark:border-black
      `}
      src={thumbnail.src}
      style={{
        width: `${thumbnail.width}px`,
        height: `${thumbnail.height}px`,
      }}
      onError={
        thumbnail.isServerBacked === true
          ? reportAttachmentServerFailure
          : undefined
      }
    />
  );
}

function ExternalThumbnail({
  attachment,
  thumbnail,
}: {
  readonly attachment: SerializedResource<Attachment>;
  readonly thumbnail: AttachmentThumbnail;
}): JSX.Element {
  const [directFailed, setDirectFailed] = React.useState(false);
  const [resolvedFailed, setResolvedFailed] = React.useState(false);
  const [resolved] = useAsyncState(
    React.useCallback(async () => {
      if (!directFailed) return undefined;
      try {
        return (await resolveExternalThumbnail(thumbnail.src)) ?? false;
      } catch (error) {
        console.warn('Unable to resolve external attachment thumbnail', error);
        return false;
      }
    }, [directFailed, thumbnail.src]),
    false
  );
  const src = !directFailed
    ? thumbnail.src
    : typeof resolved === 'string' && !resolvedFailed
      ? resolved
      : thumbnail.externalFallback;
  return (
    <img
      alt={attachment.title || thumbnail.alt || ''}
      className="max-h-full max-w-full border-2 border-white object-contain dark:border-black"
      referrerPolicy="no-referrer"
      src={src}
      style={{ width: `${thumbnail.width}px`, height: `${thumbnail.height}px` }}
      onError={(): void => {
        if (!directFailed) setDirectFailed(true);
        else if (typeof resolved === 'string' && !resolvedFailed)
          setResolvedFailed(true);
      }}
    />
  );
}
