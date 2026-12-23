/**
 * Attachments form plugin
 */

import React from 'react';

import { useAsyncState, usePromise } from '../../hooks/useAsyncState';
import { useBooleanState } from '../../hooks/useBooleanState';
import { useErrorContext } from '../../hooks/useErrorContext';
import { useTriggerState } from '../../hooks/useTriggerState';
import { attachmentsText } from '../../localization/attachments';
import { formsText } from '../../localization/forms';
import { f } from '../../utils/functools';
import type { GetOrSet } from '../../utils/types';
import { Progress } from '../Atoms';
import { icons } from '../Atoms/Icons';
import { LoadingContext, ReadOnlyContext } from '../Core/Contexts';
import { toTable } from '../DataModel/helpers';
import type { AnySchema } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { getTable, tables } from '../DataModel/tables';
import type { Attachment } from '../DataModel/types';
import { raise } from '../Errors/Crash';
import { loadingBar } from '../Molecules';
import { Dialog } from '../Molecules/Dialog';
import { FilePicker } from '../Molecules/FilePicker';
import { ProtectedTable } from '../Permissions/PermissionDenied';
import { collectionPreferences } from '../Preferences/collectionPreferences';
import { AttachmentPluginSkeleton } from '../SkeletonLoaders/AttachmentPlugin';
import {
  attachmentSettingsPromise,
  externalFileName,
  uploadFile,
} from './attachments';
import type { MediaUrlState } from './MediaUrl';
import { MediaUrlInput } from './MediaUrl';
import { AttachmentViewer, useAttachmentForm } from './Viewer';

export function AttachmentsPlugin(props: {
  readonly resource: SpecifyResource<AnySchema> | undefined;
}): JSX.Element | null {
  const [available] = usePromise(attachmentSettingsPromise, true);
  // Keep the panel choice across slides, but reset pending uploads per record.
  const [showMeta, toggleShowMeta] = useAttachmentForm();
  return available === undefined ? null : (
    <ProtectedTable action="read" tableName="Attachment">
      <ProtectedAttachmentsPlugin
        {...props}
        attachmentServerAvailable={available}
        key={props.resource?.cid}
        showMeta={showMeta}
        onToggleSidebar={toggleShowMeta}
      />
    </ProtectedTable>
  );
}

/** Retrieve attachment related to a given resource */
export function useAttachment(
  resource: SpecifyResource<AnySchema> | undefined
): GetOrSet<SpecifyResource<Attachment> | false | undefined> {
  return useAsyncState(
    React.useCallback(
      async () =>
        f.maybe(resource, (resource) => toTable(resource, 'Attachment')) ??
        (await resource?.rgetPromise('attachment')) ??
        false,
      [resource]
    ),
    false
  );
}

function ProtectedAttachmentsPlugin({
  resource,
  attachmentServerAvailable,
  showMeta,
  onToggleSidebar,
}: {
  readonly showMeta: boolean;
  readonly onToggleSidebar: (() => void) | undefined;
  readonly resource: SpecifyResource<AnySchema> | undefined;
  readonly attachmentServerAvailable: boolean;
}): JSX.Element | null {
  const [attachment, setAttachment] = useAttachment(resource);
  const isReadOnly = React.useContext(ReadOnlyContext);

  useErrorContext('attachment', attachment);

  const filePickerContainer = React.useRef<HTMLDivElement | null>(null);
  const related = useTriggerState(
    resource?.specifyTable.name === 'Attachment' ? undefined : resource
  );

  return attachment === undefined ? (
    <AttachmentPluginSkeleton />
  ) : (
    <div
      className="flex h-full min-w-0"
      ref={filePickerContainer}
      tabIndex={-1}
    >
      {typeof attachment === 'object' ? (
        <AttachmentViewer
          attachment={attachment}
          editable
          related={related}
          showMeta={showMeta}
          onToggleSidebar={onToggleSidebar}
          onViewRecord={undefined}
        />
      ) : isReadOnly ? (
        <p>{formsText.noData()}</p>
      ) : (
        <UploadAttachment
          attachmentServerAvailable={attachmentServerAvailable}
          onUploaded={(attachment): void => {
            // Fix focus loss when <FilePicker would be removed from DOM
            filePickerContainer.current?.focus();
            if (typeof resource === 'object') {
              const tableName = resource.specifyTable.name;
              const parentTableName = tableName.endsWith('Attachment')
                ? tableName.slice(0, -'Attachment'.length)
                : tableName;
              const parentTable =
                parentTableName.length > 0
                  ? getTable(parentTableName)
                  : undefined;
              attachment?.set(
                'tableID',
                (parentTable ?? resource.specifyTable).tableId
              );
            }
            resource?.set('attachment', attachment as never);
            setAttachment(attachment);
          }}
        />
      )}
    </div>
  );
}

export function UploadAttachment({
  onUploaded: handleUploaded,
  attachmentServerAvailable,
}: {
  readonly onUploaded: (attachment: SpecifyResource<Attachment>) => void;
  readonly attachmentServerAvailable?: boolean;
}): JSX.Element {
  const [mediaUrl, setMediaUrl] = React.useState<MediaUrlState>({ value: '' });
  const [uploadProgress, setUploadProgress] = React.useState<
    number | true | undefined
  >(undefined);
  const [isFailed, handleFailed] = useBooleanState();
  const loading = React.useContext(LoadingContext);

  const [attachmentIsPublicDefault] = collectionPreferences.use(
    'general',
    'attachments',
    'attachment.is_public_default'
  );
  const canUploadFile = attachmentServerAvailable ?? true;

  const addExternalAttachment = (url: URL): void => {
    const attachment = new tables.Attachment.Resource({
      resourceurl: url.href,
      origfilename: externalFileName(url),
      title: url.hostname,
      isPublic: attachmentIsPublicDefault,
    });
    handleUploaded(attachment);
  };

  return uploadProgress !== undefined ? (
    <Dialog
      buttons={undefined}
      header={attachmentsText.uploadingInline()}
      onClose={undefined}
    >
      <div aria-live="polite">
        {typeof uploadProgress === 'number' ? (
          <Progress value={uploadProgress} />
        ) : (
          loadingBar
        )}
      </div>
    </Dialog>
  ) : (
    <div className="flex w-full min-w-0 flex-wrap items-center gap-x-5 gap-y-3 self-start p-2">
      {(isFailed || !canUploadFile) && (
        <p className="flex basis-full items-center gap-2 text-sm" role="status">
          {icons.exclamationCircle}
          <span>{attachmentsText.attachmentServerUnavailable()}</span>
        </p>
      )}
      {canUploadFile && (
        <FilePicker
          acceptedFormats={undefined}
          containerClassName="min-h-20 min-w-0 grow basis-72 self-stretch"
          onFileSelected={(file): void | false => {
            if (mediaUrl.value.trim().length > 0) {
              setMediaUrl({ ...mediaUrl, error: 'fileConflict' });
              return false;
            }
            setUploadProgress(true);
            loading(
              uploadFile({
                file,
                handleProgress: setUploadProgress,
                attachmentIsPublicDefault,
              })
                .then((attachment) =>
                  attachment === undefined
                    ? handleFailed()
                    : handleUploaded(attachment)
                )
                .catch((error) => {
                  handleFailed();
                  raise(error);
                })
                .finally(() => setUploadProgress(undefined))
            );
          }}
        />
      )}
      <MediaUrlInput
        state={mediaUrl}
        onApply={addExternalAttachment}
        onChange={setMediaUrl}
      />
    </div>
  );
}
