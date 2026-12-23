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
  if (thumbnail === undefined) return null;
  const alt =
    typeof attachment.title === 'string' && attachment.title.length > 0
      ? attachment.title
      : thumbnail.alt;
  return thumbnail.externalFallback === undefined ? (
    <img
      alt={alt}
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
  ) : (
    <ExternalThumbnail
      alt={alt ?? ''}
      key={thumbnail.src}
      thumbnail={thumbnail}
    />
  );
}

function ExternalThumbnail({
  alt,
  thumbnail,
}: {
  readonly alt: string;
  readonly thumbnail: AttachmentThumbnail;
}): JSX.Element {
  const { src, handleError } = useExternalImage(thumbnail.src);
  return (
    <img
      alt={alt}
      className="max-h-full max-w-full border-2 border-white object-contain dark:border-black"
      referrerPolicy="no-referrer"
      src={src ?? thumbnail.externalFallback}
      style={{ width: `${thumbnail.width}px`, height: `${thumbnail.height}px` }}
      onError={handleError}
    />
  );
}

/** Try the URL as an image first, including image endpoints without extensions. */
export function useExternalImage(url: string): {
  readonly src: string | undefined;
  readonly unavailable: boolean;
  readonly handleError: () => void;
} {
  const [directFailed, setDirectFailed] = React.useState(false);
  const [resolvedFailed, setResolvedFailed] = React.useState(false);
  const [resolved] = useAsyncState(
    React.useCallback(async () => {
      if (!directFailed) return undefined;
      const image = await resolveExternalThumbnail(url).catch(
        (error: unknown) => {
          console.warn(
            'Unable to resolve external attachment thumbnail',
            error
          );
          return undefined;
        }
      );
      return image ?? false;
    }, [directFailed, url]),
    false
  );
  const preview =
    typeof resolved === 'string' && !resolvedFailed ? resolved : undefined;
  return {
    unavailable: resolved === false || resolvedFailed,
    src: directFailed ? preview : url,
    handleError: (): void => {
      if (!directFailed) setDirectFailed(true);
      else if (typeof resolved === 'string') setResolvedFailed(true);
    },
  };
}
