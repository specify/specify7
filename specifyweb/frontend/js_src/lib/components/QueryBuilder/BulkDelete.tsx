import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';

import { useAsyncState } from '../../hooks/useAsyncState';
import { useBooleanState } from '../../hooks/useBooleanState';
import { commonText } from '../../localization/common';
import { formsText } from '../../localization/forms';
import { notificationsText } from '../../localization/notifications';
import { queryText } from '../../localization/query';
import { resourcesText } from '../../localization/resources';
import { ajax } from '../../utils/ajax';
import { Http } from '../../utils/ajax/definitions';
import type { IR, RA } from '../../utils/types';
import { keysToLowerCase } from '../../utils/utils';
import { Ul } from '../Atoms';
import { Button } from '../Atoms/Button';
import { Input } from '../Atoms/Form';
import { SECOND } from '../Atoms/timeUnits';
import { LoadingContext, ReadOnlyContext } from '../Core/Contexts';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { getTable } from '../DataModel/tables';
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

export type BlockerCheck = {
  readonly count: number;
  readonly row_count?: number;
  readonly target_digest?: string;
  readonly blocked: boolean;
  readonly tables: RA<string>;
  readonly related?: IR<number>;
  readonly has_hidden_related?: boolean;
};

type BulkDeleteProps = DeleteTarget & {
  readonly table: SpecifyTable;
  readonly totalCount: number;
  readonly allMatches?: boolean;
  readonly onQueued: (job: DeleteJob) => void;
};

const statusUnavailable: RA<number> = [Http.FORBIDDEN, Http.NOT_FOUND];
const retryDelay = 5 * SECOND;

function RelatedDeletions({
  check,
}: {
  readonly check: BlockerCheck;
}): JSX.Element {
  const counts = Object.entries(check.related ?? {});
  return (
    <div className="mt-2">
      {counts.length > 0 && (
        <>
          {formsText.bulkDeleteRelated()}
          <Ul className="mt-2 list-disc pl-5">
            {counts.map(([name, count]) => (
              <li key={name}>
                {formsText.bulkDeleteRelatedCount({
                  count,
                  tableName: getTable(name)?.label ?? name,
                })}
              </li>
            ))}
          </Ul>
        </>
      )}
      {check.has_hidden_related === true && (
        <p>{formsText.bulkDeleteHiddenRelated()}</p>
      )}
    </div>
  );
}

// Keep watching even when a rerun temporarily hides the Bulk Delete button.
export function useBulkDeleteJob(
  onSuccess: (target: DeleteTarget) => void
): readonly [boolean, (job: DeleteJob) => void, ExecutedQuery | undefined] {
  const [job, setJob] = React.useState<DeleteJob>();
  const [unverifiedQuery, setUnverifiedQuery] = React.useState<ExecutedQuery>();
  const onSuccessRef = React.useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  // The POST only queues the task. Even the last record can block the batch.
  React.useEffect(() => {
    if (job === undefined) return undefined;
    let cancelled = false;
    let timer: NodeJS.Timeout | undefined;
    const checkStatus = (): void => {
      void ajax<{ readonly taskstatus: string }>(
        `/bulk_copy/bulk_delete/status/${job.taskId}/`,
        {
          headers: { Accept: 'application/json' },
          expectedErrors: statusUnavailable,
          errorMode: 'silent',
        }
      ).then(
        ({ data, status }): void => {
          if (cancelled) return;
          // Lost access or expired status leaves the outcome unknown.
          const unavailable = statusUnavailable.includes(status);
          if (
            !unavailable &&
            !['SUCCESS', 'FAILURE', 'REVOKED', 'ABORTED'].includes(
              data.taskstatus
            )
          ) {
            timer = globalThis.setTimeout(checkStatus, SECOND);
            return;
          }
          setJob(undefined);
          if (unavailable) setUnverifiedQuery(job.executedQuery);
          else if (data.taskstatus === 'SUCCESS') onSuccessRef.current(job);
        },
        () => {
          // Losing a status response does not mean the worker stopped.
          if (!cancelled)
            timer = globalThis.setTimeout(checkStatus, retryDelay);
        }
      );
    };
    checkStatus();
    return (): void => {
      cancelled = true;
      globalThis.clearTimeout(timer);
    };
  }, [job]);
  return [job !== undefined, setJob, unverifiedQuery] as const;
}

export function QueryBulkDelete({
  isQueryStale = false,
  isPending = false,
  ...props
}: BulkDeleteProps & {
  readonly isQueryStale?: boolean;
  readonly isPending?: boolean;
}): JSX.Element {
  const [target, setTarget] = React.useState<BulkDeleteProps>();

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
          if (currentTarget.form?.reportValidity() !== false) setTarget(props);
        }}
      >
        {queryText.bulkDelete()}
      </Button.Small>
      {target !== undefined &&
        !isQueryStale &&
        target.executedQuery === props.executedQuery && (
          <BulkDeletionDialog
            {...target}
            onClose={(): void => setTarget(undefined)}
          />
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
  allMatches,
}: BulkDeleteProps & { readonly onClose: () => void }): JSX.Element {
  const loading = React.useContext(LoadingContext);
  const wholeQuery = ids.length === 0;
  // Record Set queries send explicit IDs even when no rows were selected.
  const warnAll = wholeQuery || allMatches === true;
  // Check exactly the same selection or executed query that will be submitted.
  const body = React.useMemo(
    () =>
      ids.length === 0
        ? { ids, query: keysToLowerCase(executedQuery) }
        : { ids },
    [ids, executedQuery]
  );
  const [check] = useAsyncState(
    React.useCallback(
      async () =>
        ajax<BlockerCheck>(`/bulk_copy/bulk_delete/blockers/${table.name}/`, {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body,
          errorMode: 'silent',
        })
          .then(({ data }) => data)
          .catch(() => null),
      [table.name, body]
    ),
    false
  );
  // Joined rows may refer to the same record. Confirm only distinct targets.
  const deleteCount = wholeQuery ? (check?.count ?? 0) : ids.length;
  const matchesResults = wholeQuery
    ? check?.row_count === totalCount && Boolean(check.target_digest)
    : check?.count === ids.length;
  const canDelete =
    deleteCount > 0 && check?.blocked === false && matchesResults;
  const hasRelated =
    canDelete &&
    (check.has_hidden_related === true ||
      Object.keys(check.related ?? {}).length > 0);

  function confirmationHeader(): LocalizedString {
    if (check?.blocked === true) return formsText.deleteBlocked();
    if (!canDelete) return queryText.bulkDelete();
    if (!warnAll)
      return formsText.bulkDeleteConfirmation({
        count: deleteCount,
        tableName: table.label,
      });
    return deleteCount === 1
      ? formsText.bulkDeleteOnlyMatch({ tableName: table.label })
      : formsText.bulkDeleteAllMatches({
          count: deleteCount,
          tableName: table.label,
        });
  }

  const [isWarningOpen, openWarning, closeWarning] = useBooleanState();
  const [isPreviewOpen, openPreview, closePreview] = useBooleanState();
  const [confirmationText, setConfirmationText] = React.useState('');

  const handleConfirm = (): void => {
    if (!canDelete) return;
    closeWarning();
    onClose();
    loading(
      ajax<{ readonly task_id: string }>(
        `/bulk_copy/bulk_delete/${table.name}/`,
        {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: wholeQuery
            ? { ...body, target_digest: check.target_digest }
            : body,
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
            <Button.Danger disabled={!canDelete} onClick={openWarning}>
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
        header={confirmationHeader()}
        onClose={onClose}
      >
        <div role="status">
          {check === undefined ? (
            commonText.loading()
          ) : check === null ? (
            formsText.bulkDeleteCheckFailed()
          ) : check.blocked ? (
            <>
              {formsText.bulkDeleteBlocked()}
              {check.tables.length > 0 && (
                <Ul className="mt-2 list-disc pl-5">
                  {check.tables.map((name) => (
                    <li key={name}>{getTable(name)?.label ?? name}</li>
                  ))}
                </Ul>
              )}
            </>
          ) : !matchesResults ? (
            queryText.rerunBeforeBulkDelete()
          ) : (
            formsText.deleteConfirmationDescription()
          )}
          {hasRelated && <RelatedDeletions check={check} />}
        </div>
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
      {isWarningOpen && canDelete && (
        <Dialog
          buttons={
            <>
              <Button.Danger
                disabled={confirmationText !== deleteCount.toString()}
                onClick={handleConfirm}
              >
                {hasRelated
                  ? formsText.bulkDeleteWithRelated({
                      count: deleteCount,
                      tableName: table.label,
                    })
                  : formsText.bulkDeleteFinalConfirmationOption({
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
            {hasRelated && <RelatedDeletions check={check} />}
            {warnAll
              ? formsText.bulkDeleteQueryConfirmationDescription({
                  count: deleteCount,
                })
              : formsText.bulkDeleteFinalConfirmationDescription({
                  count: deleteCount,
                })}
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
