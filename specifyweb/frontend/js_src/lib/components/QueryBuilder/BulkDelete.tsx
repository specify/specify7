import React from 'react';

import { useBooleanState } from '../../hooks/useBooleanState';
import { commonText } from '../../localization/common';
import { formsText } from '../../localization/forms';
import { notificationsText } from '../../localization/notifications';
import { queryText } from '../../localization/query';
import { resourcesText } from '../../localization/resources';
import { ajax } from '../../utils/ajax';
import type { RA } from '../../utils/types';
import { keysToLowerCase } from '../../utils/utils';
import { Button } from '../Atoms/Button';
import { Input } from '../Atoms/Form';
import { SECOND } from '../Atoms/timeUnits';
import { LoadingContext, ReadOnlyContext } from '../Core/Contexts';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { RecordSelectorFromIds } from '../FormSliders/RecordSelectorFromIds';
import { Dialog } from '../Molecules/Dialog';
import type { ExecutedQuery } from './selection';

type DeleteTarget = {
  readonly recordIds: RA<number>;
  readonly executedQuery: ExecutedQuery;
};

type DeleteJob = DeleteTarget & {
  readonly taskId: string;
};

type BulkDeleteProps = DeleteTarget & {
  readonly table: SpecifyTable;
  readonly totalCount: number;
  readonly onQueued: (job: DeleteJob) => void;
};

// Keep watching even when a rerun temporarily hides the Bulk Delete button.
export function useBulkDeleteJob(onSuccess: (target: DeleteTarget) => void) {
  const [job, setJob] = React.useState<DeleteJob>();
  const onSuccessRef = React.useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  // The POST only queues the task. Even the last record can block the batch.
  React.useEffect(() => {
    if (job === undefined) return;
    let cancelled = false;
    let timer: NodeJS.Timeout | undefined;
    const checkStatus = (): void => {
      void ajax<{ readonly taskstatus: string }>(
        `/bulk_copy/bulk_delete/status/${job.taskId}/`,
        { headers: { Accept: 'application/json' }, errorMode: 'silent' }
      ).then(
        ({ data }) => {
          if (cancelled) return;
          if (
            !['SUCCESS', 'FAILURE', 'REVOKED', 'ABORTED'].includes(
              data.taskstatus
            )
          ) {
            timer = globalThis.setTimeout(checkStatus, SECOND);
            return;
          }
          setJob(undefined);
          if (data.taskstatus === 'SUCCESS') onSuccessRef.current(job);
        },
        () => {
          // Losing a status response does not mean the worker stopped.
          if (!cancelled)
            timer = globalThis.setTimeout(checkStatus, 5 * SECOND);
        }
      );
    };
    checkStatus();
    return (): void => {
      cancelled = true;
      globalThis.clearTimeout(timer);
    };
  }, [job]);
  return [job !== undefined, setJob] as const;
}

export function QueryBulkDelete({
  isQueryStale = false,
  isPending = false,
  ...props
}: BulkDeleteProps & {
  readonly isQueryStale?: boolean;
  readonly isPending?: boolean;
}): JSX.Element {
  const [isOpen, handleOpen, handleClose] = useBooleanState();

  return (
    <>
      <Button.Small
        disabled={props.totalCount === 0 || isQueryStale || isPending}
        title={
          isPending
            ? notificationsText.bulkDeleteHasStarted()
            : isQueryStale
              ? queryText.rerunBeforeBulkDelete()
              : undefined
        }
        onClick={({ currentTarget }): void => {
          // Invalid filter edits stay in the input until they pass validation.
          if (currentTarget.form?.reportValidity() !== false) handleOpen();
        }}
      >
        {queryText.bulkDelete()}
      </Button.Small>
      {isOpen && !isQueryStale && (
        <BulkDeletionDialog {...props} onClose={handleClose} />
      )}
    </>
  );
}

export function BulkDeletionDialog({
  table,
  onQueued,
  recordIds: ids,
  onClose,
  executedQuery,
  totalCount,
}: BulkDeleteProps & { readonly onClose: () => void }): JSX.Element {
  const loading = React.useContext(LoadingContext);
  const deleteCount = ids.length === 0 ? totalCount : ids.length;

  const [isWarningOpen, openWarning, closeWarning] = useBooleanState();
  const [isPreviewOpen, openPreview, closePreview] = useBooleanState();
  const [confirmationText, setConfirmationText] = React.useState('');

  const handleConfirm = (): void => {
    closeWarning();
    onClose();
    loading(
      ajax<{ readonly task_id: string }>(
        `/bulk_copy/bulk_delete/${table.name}/`,
        {
          method: 'POST',
          headers: { Accept: 'application/json' },
          // Empty IDs tell the worker to resolve the entire executed query.
          body:
            ids.length === 0
              ? { ids, query: keysToLowerCase(executedQuery) }
              : { ids },
        }
      )
        .then(({ data }) =>
          onQueued({ taskId: data.task_id, recordIds: ids, executedQuery })
        )
        .catch(console.error)
    );
  };

  return (
    <>
      <Dialog
        buttons={
          <>
            <Button.Danger disabled={deleteCount === 0} onClick={openWarning}>
              {commonText.delete()}
            </Button.Danger>
            <span className="-ml-2 flex-1" />
            {ids.length > 0 && (
              <Button.Info onClick={openPreview}>
                {resourcesText.preview()}
              </Button.Info>
            )}
            <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
          </>
        }
        className={{ container: ids.length > 0 ? '!max-h-[85vh]' : undefined }}
        header={formsText.bulkDeleteConfirmation({
          count: deleteCount,
          tableName: table.label,
        })}
        onClose={onClose}
      >
        {formsText.deleteConfirmationDescription()}
      </Dialog>
      {isPreviewOpen && (
        <ReadOnlyContext.Provider value>
          <RecordSelectorFromIds
            canRemove={false}
            defaultIndex={0}
            dialog="modal"
            headerButtons={undefined}
            ids={ids}
            isDependent={false}
            newResource={undefined}
            table={table}
            title={queryText.queryResults()}
            onAdd={undefined}
            onClone={undefined}
            onClose={closePreview}
            onDelete={undefined}
            onSaved={(): void => undefined}
            onSlide={undefined}
          />
        </ReadOnlyContext.Provider>
      )}
      {isWarningOpen && (
        <Dialog
          buttons={
            <>
              <Button.Danger
                disabled={confirmationText !== deleteCount.toString()}
                onClick={handleConfirm}
              >
                {formsText.bulkDeleteFinalConfirmationOption({
                  count: deleteCount,
                })}
              </Button.Danger>
              <span className="-ml-2 flex-1" />
              <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
            </>
          }
          header={formsText.bulkDeleteFinalConfirmation()}
          onClose={(): void => {
            setConfirmationText('');
            closeWarning();
          }}
        >
          <div className="flex flex-col gap-4">
            {formsText.bulkDeleteFinalConfirmationDescription()}
            <Input.Text
              value={confirmationText}
              onValueChange={setConfirmationText}
            />
          </div>
        </Dialog>
      )}
    </>
  );
}
