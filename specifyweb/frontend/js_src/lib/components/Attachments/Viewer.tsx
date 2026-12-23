import React from 'react';

import { useAsyncState } from '../../hooks/useAsyncState';
import { useBooleanState } from '../../hooks/useBooleanState';
import { attachmentsText } from '../../localization/attachments';
import { commonText } from '../../localization/common';
import { notificationsText } from '../../localization/notifications';
import { wbText } from '../../localization/workbench';
import { f } from '../../utils/functools';
import type { GetSet } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { className } from '../Atoms/className';
import { icons } from '../Atoms/Icons';
import { Link } from '../Atoms/Link';
import { ReadOnlyContext, SearchDialogContext } from '../Core/Contexts';
import type { AnySchema, SerializedResource } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { resourceOn } from '../DataModel/resource';
import { serializeResource } from '../DataModel/serializers';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { getTable } from '../DataModel/tables';
import type { Attachment } from '../DataModel/types';
import type { ViewDescription } from '../FormParse';
import { augmentMode, ResourceView } from '../Forms/ResourceView';
import {
  originalAttachmentsView,
  propsToFormMode,
  useViewDefinition,
} from '../Forms/useViewDefinition';
import { loadingGif } from '../Molecules';
import { copyTextToClipboard } from '../Molecules/Copy';
import { userPreferences } from '../Preferences/userPreferences';
import {
  fetchOriginalUrl,
  fetchThumbnail,
  normalizeExternalResourceURL,
  reportAttachmentServerFailure,
  useAttachmentServerStatus,
} from './attachments';
import { AttachmentRecordLink, getAttachmentTable } from './Cell';
import { AttachmentServerUnavailable, ImagePreview } from './ImagePreview';
import { handleVideoMetadata, Thumbnail, useExternalPreview } from './Preview';
import { useAttachmentSpace } from './useAttachmentSpace';

// Wrap the panels based on the space in the subform, including in a dialog.
const mediaClassName =
  'relative flex min-w-0 grow basis-80 flex-col items-center justify-center overflow-hidden rounded bg-gray-100 last:basis-auto dark:bg-neutral-900';
const visualMediaClassName = `${mediaClassName} min-h-64 last:min-h-96 only:min-h-60`;

export function useAttachmentForm(): readonly [
  boolean,
  (() => void) | undefined,
] {
  const [collapseByDefault] = userPreferences.use(
    'attachments',
    'behavior',
    'collapseFormByDefault'
  );
  const [showControls] = userPreferences.use(
    'attachments',
    'behavior',
    'showControls'
  );
  const [expanded, _show, _hide, toggle] = useBooleanState(!collapseByDefault);
  return showControls ? [expanded, toggle] : [true, undefined];
}

export function AttachmentViewer({
  attachment,
  related: [related, setRelated],
  showMeta,
  onToggleSidebar,
  onViewRecord: handleViewRecord,
}: {
  readonly attachment: SpecifyResource<Attachment>;
  readonly related: GetSet<SpecifyResource<AnySchema> | undefined>;
  readonly showMeta: boolean;
  readonly onToggleSidebar?: (() => void) | undefined;
  readonly onViewRecord:
    | ((table: SpecifyTable, recordId: number) => void)
    | undefined;
}): JSX.Element {
  const attachmentServerStatus = useAttachmentServerStatus();
  const externalUrl = normalizeExternalResourceURL(
    useAttachmentText(attachment, 'resourceURL') ?? ''
  );
  const serialized = React.useMemo(
    () => ({
      ...serializeResource(attachment),
      resourceURL: externalUrl ?? null,
    }),
    [attachment, externalUrl]
  );
  const [originalUrl] = useAsyncState(
    React.useCallback(
      async () =>
        externalUrl === undefined && attachmentServerStatus !== 'unavailable'
          ? fetchOriginalUrl(serialized)
          : undefined,
      [attachmentServerStatus, externalUrl, serialized]
    ),
    false
  );

  const filename = useAttachmentText(attachment, 'origFilename');
  const title =
    useAttachmentText(attachment, 'title') ??
    (externalUrl === undefined ? filename : new URL(externalUrl).hostname) ??
    attachment.specifyTable.label;
  const table = f.maybe(serialized.tableID ?? undefined, getAttachmentTable);
  // The form initializes defaults and required fields for new attachments.
  const expanded = showMeta || attachment.isNew();
  const canToggle = onToggleSidebar !== undefined && !attachment.isNew();
  const { body, reserveSpace, releaseSpace } = useAttachmentSpace();
  React.useLayoutEffect(() => releaseSpace, [attachment, releaseSpace]);
  const unavailable = attachmentServerStatus === 'unavailable';
  const actions = (
    <>
      {table && handleViewRecord && (
        <AttachmentRecordLink
          attachment={serialized}
          className={className.neutralIcon}
          related={[related, setRelated]}
          table={table}
          variant="icon"
          onViewRecord={handleViewRecord}
        />
      )}
      {canToggle && (
        <Button.Icon
          aria-expanded={expanded}
          className={className.neutralIcon}
          icon={expanded ? 'chevronDoubleRight' : 'chevronDoubleLeft'}
          title={
            expanded ? attachmentsText.hideForm() : attachmentsText.showForm()
          }
          onClick={(): void => {
            reserveSpace();
            onToggleSidebar();
          }}
        />
      )}
    </>
  );
  return (
    <div
      aria-label={title}
      className={`flex min-w-0 flex-1 gap-2 ${expanded ? 'flex-wrap content-start' : 'flex-col'}`}
      ref={body}
      role="group"
    >
      {typeof externalUrl === 'string' ? (
        <ExternalPreview key={externalUrl} title={title} url={externalUrl}>
          {actions}
        </ExternalPreview>
      ) : (
        <>
          {/* Form tables and the workbench embed managed media without a toolbar. */}
          {(expanded || canToggle) && (
            <AttachmentToolbar
              icon={
                serialized.mimeType?.startsWith('image/') === true
                  ? icons.photos
                  : icons.document
              }
              source={filename}
              title={title}
            >
              {!unavailable && originalUrl !== undefined && (
                <FileActions url={originalUrl} />
              )}
              {actions}
            </AttachmentToolbar>
          )}
          <div className={visualMediaClassName}>
            <ManagedPreview
              attachment={serialized}
              title={title}
              originalUrl={originalUrl}
              unavailable={unavailable}
            />
          </div>
        </>
      )}
      {expanded && (
        <AttachmentMetadata
          attachment={attachment}
          externalUrl={externalUrl}
          related={related}
        />
      )}
    </div>
  );
}

function useAttachmentText(
  attachment: SpecifyResource<Attachment>,
  field: 'origFilename' | 'resourceURL' | 'title'
): string | undefined {
  return React.useSyncExternalStore(
    React.useCallback(
      (notify) => resourceOn(attachment, `change:${field}`, notify, false),
      [attachment, field]
    ),
    () => {
      const value = attachment.get(field)?.trim();
      return value === '' ? undefined : value;
    }
  );
}

function AttachmentToolbar({
  title,
  icon,
  source,
  children,
}: {
  readonly title: string;
  readonly icon: JSX.Element;
  readonly source: string | undefined;
  readonly children: React.ReactNode;
}): JSX.Element {
  return (
    <div className="flex w-full min-w-0 shrink-0 flex-wrap items-center gap-2">
      <div className="flex min-w-0 grow basis-40 items-center gap-2">
        {icon}
        <div className="min-w-0">
          <div
            className="truncate text-sm font-semibold"
            dir="auto"
            title={title}
          >
            {title}
          </div>
          {source !== undefined && source !== title && (
            <div
              className={`select-all truncate text-xs ${className.headerGray}`}
              dir="ltr"
              title={source}
            >
              {source}
            </div>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1">{children}</div>
    </div>
  );
}

function ManagedPreview({
  attachment: serialized,
  title,
  originalUrl,
  unavailable,
}: {
  readonly attachment: SerializedResource<Attachment>;
  readonly title: string;
  readonly originalUrl: string | undefined;
  readonly unavailable: boolean;
}): JSX.Element {
  const mimeType = serialized.mimeType ?? undefined;
  const type = mimeType?.split('/')[0];
  const [displayOriginal] = userPreferences.use(
    'attachments',
    'behavior',
    'displayOriginal'
  );

  const [thumbnail] = useAsyncState(
    React.useCallback(
      async () => (unavailable ? undefined : fetchThumbnail(serialized)),
      [unavailable, serialized]
    ),
    false
  );

  const [autoPlay] = userPreferences.use('attachments', 'behavior', 'autoPlay');

  // Browsers without TIFF support need the server-generated thumbnail.
  const useThumbnail =
    displayOriginal !== 'full' ||
    mimeType === 'image/tiff' ||
    mimeType === 'image/tif';

  if (unavailable) return <AttachmentServerUnavailable />;
  if (useThumbnail)
    return (
      <Thumbnail
        attachment={serialized}
        originalUrl={originalUrl}
        thumbnail={thumbnail}
      />
    );
  if (originalUrl === undefined) return loadingGif;
  if (type === 'image')
    return (
      <ImagePreview
        alt={title}
        key={originalUrl}
        src={originalUrl}
        thumbnail={thumbnail?.src}
      />
    );
  if (type === 'video')
    return (
      // eslint-disable-next-line jsx-a11y/media-has-caption
      <video
        autoPlay={autoPlay}
        className="absolute inset-0 h-full w-full"
        controls
        playsInline
        preload="metadata"
        src={originalUrl}
        onLoadedMetadata={handleVideoMetadata}
      />
    );
  if (type === 'audio')
    return (
      // eslint-disable-next-line jsx-a11y/media-has-caption
      <audio
        autoPlay={autoPlay}
        className="w-full"
        controls
        src={originalUrl}
      />
    );
  return (
    <object
      aria-label={title}
      className="absolute inset-0 h-full w-full border-0"
      data={originalUrl}
      type={mimeType}
    >
      <img
        alt={title}
        className="h-full w-full object-scale-down"
        src={thumbnail?.src}
        onError={reportAttachmentServerFailure}
      />
    </object>
  );
}

function AttachmentMetadata({
  attachment,
  externalUrl,
  related,
}: {
  readonly attachment: SpecifyResource<Attachment>;
  readonly externalUrl: string | undefined;
  readonly related: SpecifyResource<AnySchema> | undefined;
}): JSX.Element {
  const attachmentTable = React.useMemo(() => {
    const tableId = attachment.get('tableID');
    if (typeof tableId !== 'number') return undefined;
    const table = getAttachmentTable(tableId);
    return typeof table === 'object'
      ? getTable(`${table.name}Attachment`)
      : undefined;
  }, [attachment]);

  const isReadOnly = augmentMode(
    React.useContext(ReadOnlyContext),
    related?.isNew() ?? attachment.isNew(),
    attachmentTable?.name
  );
  const isInSearchDialog = React.useContext(SearchDialogContext);
  const viewDefinition = useViewDefinition({
    table: attachmentTable,
    viewName: attachmentTable?.name,
    formType: 'form',
    mode: propsToFormMode(isReadOnly, isInSearchDialog),
  });

  // A missing view has an empty name.
  const customViewName =
    viewDefinition?.name === attachmentTable?.name
      ? attachmentTable?.name
      : undefined;

  /**
   * If view definition for a CollectionObjectAttachment table exists, use it
   * Otherwise, fallback to using ObjectAttachment view for the Attachment
   * resource.
   */
  const showCustomForm =
    typeof customViewName === 'string' && typeof related === 'object';

  const filterRow = React.useMemo(() => {
    if (externalUrl === undefined) return undefined;
    const filename = attachment.get('origFilename');
    const redundantName =
      filename === new URL(externalUrl).hostname ||
      normalizeExternalResourceURL(filename ?? '') === externalUrl;
    return (row: ViewDescription['rows'][number]) =>
      showLinkMetadataRow(row, redundantName);
  }, [attachment, externalUrl]);

  return (
    <div className="flex min-w-0 grow basis-80 flex-col">
      <ResourceView
        dialog={false}
        filterRow={filterRow}
        isDependent={false}
        isSubForm
        resource={showCustomForm ? related : attachment}
        title={wbText.metadata()}
        viewName={customViewName ?? originalAttachmentsView}
        onAdd={undefined}
        // eslint-disable-next-line react/jsx-handler-names
        onClose={f.never}
        onDeleted={undefined}
        onSaved={undefined}
      />
    </div>
  );
}

/** Preserve mixed rows and custom fields, including independently named files. */
export function showLinkMetadataRow(
  row: ViewDescription['rows'][number],
  redundantName: boolean
): boolean {
  return row.some((cell) => {
    if (cell.type === 'Blank') return false;
    if (cell.type !== 'Field' && cell.type !== 'Label') return true;
    const path = cell.fieldNames?.join('.').toLowerCase();
    if (
      path === 'attachmentlocation' ||
      path === 'attachment.attachmentlocation'
    )
      return false;
    return (
      !redundantName ||
      (path !== 'origfilename' && path !== 'attachment.origfilename')
    );
  });
}

const copyFeedbackDuration = 2000;

function CopyUrl({ url }: { readonly url: string }): JSX.Element {
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => {
    if (!copied) return undefined;
    const timer = globalThis.setTimeout(
      () => setCopied(false),
      copyFeedbackDuration
    );
    return () => globalThis.clearTimeout(timer);
  }, [copied]);
  return (
    <Button.Icon
      className={className.neutralIcon}
      icon={copied ? 'check' : 'clipboardCopy'}
      title={copied ? commonText.copied() : commonText.copyToClipboard()}
      onClick={(): void =>
        void copyTextToClipboard(url).then(() => setCopied(true))
      }
    />
  );
}

function FileActions({ url }: { readonly url: string }): JSX.Element {
  const original = new URL(url, globalThis.location.href);
  return (
    <>
      <Link.Icon
        className={className.neutralIcon}
        download={original.searchParams.get('downloadname') ?? true}
        href={`/attachment_gw/proxy/${original.search}`}
        icon="download"
        title={notificationsText.download()}
      />
      <Link.Icon
        className={className.neutralIcon}
        href={url}
        icon="externalLink"
        rel="noopener noreferrer"
        target="_blank"
        title={commonText.openInNewTab()}
      />
    </>
  );
}

function ExternalPreview({
  title,
  url,
  children,
}: {
  readonly title: string;
  readonly url: string;
  readonly children: JSX.Element;
}): JSX.Element {
  const { src, page, player: Player, handleError } = useExternalPreview(url);
  const [iconFailed, setIconFailed] = React.useState(false);
  const icon =
    page?.favicon !== undefined && !iconFailed ? (
      <img
        alt=""
        className="h-6 w-6 rounded object-contain dark:bg-white"
        src={page.favicon}
        onError={(): void => setIconFailed(true)}
      />
    ) : (
      icons.globe
    );

  return (
    <>
      <AttachmentToolbar icon={icon} source={url} title={title}>
        <CopyUrl url={url} />
        <Link.Icon
          className={className.neutralIcon}
          href={url}
          icon="externalLink"
          rel="noopener noreferrer"
          target="_blank"
          title={attachmentsText.openExternalResource()}
        />
        {children}
      </AttachmentToolbar>
      <div
        className={
          src !== undefined || Player === 'video' || page === undefined
            ? visualMediaClassName
            : `${mediaClassName} min-h-20`
        }
      >
        {Player !== undefined && (
          <Player
            aria-label={title}
            className={
              Player === 'video' ? 'absolute inset-0 h-full w-full' : 'w-full'
            }
            controls
            playsInline={Player === 'video'}
            preload={Player === 'video' ? 'metadata' : 'none'}
            src={url}
            onError={handleError}
            onLoadedMetadata={
              Player === 'video' ? handleVideoMetadata : undefined
            }
          />
        )}
        {src !== undefined && (
          <div className="relative min-h-52 w-full flex-1">
            <ImagePreview
              alt={page?.title ?? title}
              key={src}
              src={src}
              onError={handleError}
            />
          </div>
        )}
        {Player === undefined &&
          src === undefined &&
          page === undefined &&
          loadingGif}
        {page !== undefined &&
          Player === undefined &&
          (src === undefined ||
            page.title !== undefined ||
            page.description !== undefined) && (
            <div
              className={`w-full space-y-1 break-words p-3 text-sm ${
                src === undefined ? 'max-w-md text-center' : ''
              }`}
            >
              {src === undefined && (
                <div className="flex justify-center">
                  {page.mediaType === 'model' ? icons.cube : icons.globe}
                </div>
              )}
              {(page.title !== undefined || src === undefined) && (
                <div
                  className="line-clamp-2 font-semibold"
                  dir="auto"
                  title={page.title}
                >
                  {page.title ?? attachmentsText.linkedMedia()}
                </div>
              )}
              {page.description !== undefined && (
                <div
                  className={`line-clamp-3 ${className.headerGray}`}
                  dir="auto"
                  title={page.description}
                >
                  {page.description}
                </div>
              )}
            </div>
          )}
      </div>
    </>
  );
}
