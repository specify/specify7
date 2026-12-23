import React from 'react';

import { useAsyncState } from '../../hooks/useAsyncState';
import type { SerializedResource } from '../DataModel/helperTypes';
import type { Attachment } from '../DataModel/types';
import type { AttachmentThumbnail, ExternalPagePreview } from './attachments';
import {
  externalMediaType,
  fetchThumbnail,
  normalizeExternalResourceURL,
  reportAttachmentServerFailure,
  resolveExternalPreview,
  useAttachmentServerStatus,
} from './attachments';

const thumbnailClassName =
  'max-h-full max-w-full border-2 border-white object-contain dark:border-black';

/** Safari can stop at metadata without painting a frame until the first seek. */
export function handleVideoMetadata({
  currentTarget: video,
}: React.SyntheticEvent<HTMLVideoElement>): void {
  if (
    video.paused &&
    video.currentTime === 0 &&
    video.readyState === HTMLMediaElement.HAVE_METADATA &&
    Number.isFinite(video.duration) &&
    !video.src.includes('#t=')
  )
    video.currentTime = 0.001;
}

export function useAttachmentThumbnail(
  attachment: SerializedResource<Attachment>,
  unavailable: boolean
): AttachmentThumbnail | undefined {
  const [thumbnail] = useAsyncState(
    React.useCallback(
      async () =>
        !unavailable ||
        normalizeExternalResourceURL(attachment.resourceURL ?? '') !== undefined
          ? fetchThumbnail(attachment)
          : undefined,
      [attachment, unavailable]
    ),
    false
  );
  return thumbnail;
}

export function AttachmentPreview({
  attachment,
  originalUrl,
  onOpen: handleOpen,
}: {
  readonly attachment: SerializedResource<Attachment>;
  readonly originalUrl?: string | undefined;
  readonly onOpen: () => void;
}): JSX.Element {
  const unavailable = useAttachmentServerStatus() === 'unavailable';
  const thumbnail = useAttachmentThumbnail(attachment, unavailable);

  return (
    <div
      className={`
        flex items-center justify-center rounded bg-white
        outline outline-1 outline-neutral-300 transition
        dark:bg-black dark:outline-neutral-800
      `}
    >
      <button type="button" onClick={handleOpen}>
        <Thumbnail
          attachment={attachment}
          originalUrl={originalUrl}
          thumbnail={thumbnail}
        />
      </button>
    </div>
  );
}

export function Thumbnail({
  attachment,
  originalUrl,
  thumbnail,
}: {
  readonly attachment: SerializedResource<Attachment>;
  readonly originalUrl?: string | undefined;
  readonly thumbnail: AttachmentThumbnail | undefined;
}): JSX.Element | null {
  const [failedVideo, setFailedVideo] = React.useState<string>();
  if (thumbnail === undefined) return null;
  const alt =
    (attachment.title === '' ? undefined : attachment.title) ??
    thumbnail.alt ??
    thumbnail.src;
  if (thumbnail.externalFallback !== undefined)
    return (
      <ExternalThumbnail alt={alt} key={thumbnail.src} thumbnail={thumbnail} />
    );
  if (
    originalUrl !== undefined &&
    originalUrl !== failedVideo &&
    attachment.mimeType?.startsWith('video/') === true
  )
    return (
      <VideoThumbnail
        alt={alt}
        src={originalUrl}
        thumbnail={thumbnail}
        onError={(): void => setFailedVideo(originalUrl)}
      />
    );
  return (
    <img
      alt={alt}
      className={thumbnailClassName}
      src={thumbnail.src}
      style={{ width: thumbnail.width, height: thumbnail.height }}
      onError={
        thumbnail.isServerBacked === true
          ? reportAttachmentServerFailure
          : undefined
      }
    />
  );
}

function VideoThumbnail({
  alt,
  src,
  thumbnail,
  onError: handleError,
}: {
  readonly alt: string;
  readonly src: string;
  readonly thumbnail: AttachmentThumbnail;
  readonly onError: () => void;
}): JSX.Element {
  return (
    <video
      aria-label={alt}
      className={thumbnailClassName}
      muted
      playsInline
      preload="metadata"
      src={src}
      style={{ width: thumbnail.width, height: thumbnail.height }}
      onError={handleError}
      onLoadedMetadata={handleVideoMetadata}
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
  const { src, player, handleError } = useExternalPreview(thumbnail.src);
  if (player === 'video')
    return (
      <VideoThumbnail
        alt={alt}
        src={thumbnail.src}
        thumbnail={thumbnail}
        onError={handleError}
      />
    );
  return (
    <img
      alt={alt}
      className={thumbnailClassName}
      referrerPolicy="no-referrer"
      src={src ?? thumbnail.externalFallback}
      style={{ width: thumbnail.width, height: thumbnail.height }}
      onError={src === undefined ? undefined : handleError}
    />
  );
}

/** Try direct videos and images first, then check the response type or page metadata. */
export function useExternalPreview(url: string): {
  readonly src: string | undefined;
  readonly player: 'audio' | 'video' | undefined;
  readonly page: ExternalPagePreview | undefined;
  readonly handleError: () => void;
} {
  const [directFailed, setDirectFailed] = React.useState(false);
  const [resolvedFailed, setResolvedFailed] = React.useState(false);
  const [page] = useAsyncState<ExternalPagePreview>(
    React.useCallback(async () => {
      if (!directFailed) return undefined;
      return resolveExternalPreview(url).catch((error: unknown) => {
        console.warn('Unable to preview linked media', error);
        return { thumbnail: null };
      });
    }, [directFailed, url]),
    false
  );
  const directVideo = externalMediaType(url, null).startsWith('video/');
  if (!directFailed)
    return {
      src: directVideo ? undefined : url,
      player: directVideo ? 'video' : undefined,
      page: undefined,
      handleError: () => setDirectFailed(true),
    };

  // A failed video URL may be a landing page. Never retry the same failed player.
  const player =
    page?.mediaType === 'audio' || (page?.mediaType === 'video' && !directVideo)
      ? page.mediaType
      : undefined;
  return {
    page,
    src: resolvedFailed ? undefined : (page?.thumbnail ?? undefined),
    player: resolvedFailed ? undefined : player,
    handleError: () => setResolvedFailed(true),
  };
}
