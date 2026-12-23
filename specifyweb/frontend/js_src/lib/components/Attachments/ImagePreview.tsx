import React from 'react';
import type { ReactZoomPanPinchContextState } from 'react-zoom-pan-pinch';
import {
  TransformComponent,
  TransformWrapper,
  useControls,
  useTransformComponent,
} from 'react-zoom-pan-pinch';

import { attachmentsText } from '../../localization/attachments';
import { commonText } from '../../localization/common';
import { Button } from '../Atoms/Button';
import { loadingGif } from '../Molecules';
import { userPreferences } from '../Preferences/userPreferences';
import { reportAttachmentServerFailure } from './attachments';

export function ImagePreview({
  alt,
  src,
  thumbnail,
  onError: handleExternalError,
}: {
  readonly alt: string;
  readonly src: string;
  readonly thumbnail?: string | undefined;
  readonly onError?: () => void;
}): JSX.Element {
  const [showControls] = userPreferences.use(
    'attachments',
    'behavior',
    'showControls'
  );
  const [source, setSource] = React.useState<string | undefined>(src);
  const [dimensions, setDimensions] = React.useState<string>();
  if (source === undefined) return <AttachmentServerUnavailable />;

  return (
    <TransformWrapper
      alignmentAnimation={{ disabled: true }}
      centerOnInit
      centerZoomedOut
      disablePadding
      doubleClick={{ animationTime: 0 }}
      maxScale={8}
      minScale={0.5}
      panning={{ velocityDisabled: true }}
    >
      <div className="absolute inset-0 flex flex-col bg-slate-900 dark:bg-neutral-950">
        <div className="relative min-h-0 flex-1">
          {dimensions === undefined && (
            <div className="absolute inset-0 flex items-center justify-center">
              {loadingGif}
            </div>
          )}
          <TransformComponent
            // A CSS transition here would delay every pointer move.
            contentStyle={{
              width: '100%',
              height: '100%',
              transition: 'none',
              willChange: 'transform',
            }}
            wrapperClass="cursor-grab active:cursor-grabbing"
            wrapperStyle={{ width: '100%', height: '100%' }}
          >
            <img
              alt={alt}
              className="h-full w-full object-contain"
              referrerPolicy={handleExternalError ? 'no-referrer' : undefined}
              src={source}
              onError={(): void => {
                if (handleExternalError) handleExternalError();
                else if (thumbnail !== undefined && source !== thumbnail)
                  setSource(thumbnail);
                else {
                  setSource(undefined);
                  reportAttachmentServerFailure();
                }
              }}
              onLoad={({ currentTarget: image }): void => {
                setDimensions(`${image.naturalWidth} × ${image.naturalHeight}`);
              }}
            />
          </TransformComponent>
        </div>
        {showControls && <ZoomControls dimensions={dimensions} />}
      </div>
    </TransformWrapper>
  );
}

const percent = new Intl.NumberFormat(undefined, { style: 'percent' });
const readScale = ({ state }: ReactZoomPanPinchContextState): number =>
  state.scale;

function ZoomPercentage(): JSX.Element {
  const scale = useTransformComponent(readScale);
  return (
    <span className="w-10 text-center font-medium">
      {percent.format(scale)}
    </span>
  );
}

function ZoomControls({
  dimensions,
}: {
  readonly dimensions: string | undefined;
}): JSX.Element {
  const { zoomIn, zoomOut, resetTransform } = useControls();
  return (
    <div className="attachment-actions flex flex-wrap items-center justify-end gap-1 border-t border-white/10 bg-slate-800 px-2 py-1 text-xs tabular-nums text-slate-100 dark:bg-neutral-800">
      <span className="me-auto px-1 text-slate-300" dir="ltr">
        {dimensions}
      </span>
      <Button.Icon
        icon="minus"
        title={commonText.unzoom()}
        onClick={(): void => zoomOut(undefined, 0)}
      />
      <ZoomPercentage />
      <Button.Icon
        icon="plus"
        title={commonText.zoom()}
        onClick={(): void => zoomIn(undefined, 0)}
      />
      <span className="mx-1 h-4 border-s border-white/20" />
      <Button.Icon
        icon="arrowPath"
        title={commonText.reset()}
        onClick={(): void => resetTransform(0)}
      />
    </div>
  );
}

export function AttachmentServerUnavailable(): JSX.Element {
  return (
    <div className="flex flex-col items-center gap-2 p-4 text-center">
      <strong>{attachmentsText.attachmentServerUnavailable()}</strong>
      <span>{attachmentsText.attachmentServerUnavailableDescription()}</span>
    </div>
  );
}
