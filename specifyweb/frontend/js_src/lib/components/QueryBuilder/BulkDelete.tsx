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
import { f } from '../../utils/functools';
import type { IR, RA } from '../../utils/types';
import { keysToLowerCase } from '../../utils/utils';
import { Ul } from '../Atoms';
import { Button } from '../Atoms/Button';
import { Input, Label } from '../Atoms/Form';
import { SECOND } from '../Atoms/timeUnits';
import { LoadingContext, ReadOnlyContext } from '../Core/Contexts';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { getTable, sortTablesByCaption } from '../DataModel/tables';
import { RecordSelectorFromIds } from '../FormSliders/RecordSelectorFromIds';
import { Dialog } from '../Molecules/Dialog';
import { TableIcon } from '../Molecules/TableIcon';
import type { ExecutedQuery } from './selection';

type DeleteTarget = {
  readonly recordIds: RA<number>;
  readonly executedQuery: ExecutedQuery;
};

type DeleteJob<T> = {
  readonly taskId: string;
  readonly target: T;
};

type Progress = { readonly current: number; readonly total: number };

export type BlockerCheck = {
  readonly count: number;
  readonly row_count?: number;
  readonly target_digest?: string;
  readonly related_digest?: string;
  readonly blocked: boolean;
  readonly tables: RA<string>;
  readonly related?: IR<number>;
  readonly has_hidden_related?: boolean;
};

type QueryTarget = DeleteTarget & {
  readonly totalCount: number;
  readonly targetDigest?: string;
  readonly allMatches?: boolean;
};

export type RecordSetTarget = {
  readonly recordSetId: number;
  readonly recordSetName: string;
};

type BulkDeleteProps = QueryTarget & {
  readonly table: SpecifyTable;
  readonly onQueued: (job: DeleteJob<DeleteTarget>) => void;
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
      <p>{formsText.bulkDeleteRelatedChanges()}</p>
    </div>
  );
}

// Keep watching even when a rerun temporarily hides the Bulk Delete button.
export function useBulkDeleteJob<T extends object = DeleteTarget>(
  onSuccess: (target: T) => void
): readonly [
  boolean,
  (job: DeleteJob<T>) => void,
  T | undefined,
  Progress | undefined,
] {
  const [job, setJob] = React.useState<DeleteJob<T>>();
  const [unverified, setUnverified] = React.useState<T>();
  const [progress, setProgress] = React.useState<Progress>();
  const onSuccessRef = React.useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  // The POST only queues the task. Even the last record can block the batch.
  React.useEffect(() => {
    if (job === undefined) return undefined;
    let cancelled = false;
    let timer: NodeJS.Timeout | undefined;
    const checkStatus = (): void => {
      void ajax<{
        readonly taskstatus: string;
        readonly taskprogress?: Progress | null;
      }>(`/bulk_copy/bulk_delete/status/${job.taskId}/`, {
        headers: { Accept: 'application/json' },
        expectedErrors: statusUnavailable,
        errorMode: 'silent',
      }).then(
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
            setProgress(data.taskprogress ?? undefined);
            timer = globalThis.setTimeout(checkStatus, SECOND);
            return;
          }
          setJob(undefined);
          setProgress(undefined);
          if (unavailable) setUnverified(job.target);
          else if (data.taskstatus === 'SUCCESS')
            onSuccessRef.current(job.target);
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
  return [job !== undefined, setJob, unverified, progress] as const;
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
            table={target.table}
            target={target}
            onClose={(): void => setTarget(undefined)}
            onQueued={(taskId): void => target.onQueued({ taskId, target })}
          />
        )}
    </>
  );
}

export function BulkDeletionDialog({
  table,
  target,
  onQueued,
  onClose,
}: {
  readonly table: SpecifyTable;
  readonly target: QueryTarget | RecordSetTarget;
  readonly onQueued: (taskId: string) => void;
  readonly onClose: () => void;
}): JSX.Element {
  const loading = React.useContext(LoadingContext);
  const fromSet = 'recordSetId' in target;
  const ids = fromSet ? [] : target.recordIds;
  const wholeQuery = !fromSet && ids.length === 0;
  // Record Set queries send explicit IDs even when no rows were selected.
  const warnAll = wholeQuery || (!fromSet && target.allMatches === true);
  const [changed, setChanged] = React.useState(false);
  // Check exactly the same target that will be submitted.
  const body = React.useMemo(() => {
    if ('recordSetId' in target) return { record_set_id: target.recordSetId };
    const { recordIds: ids, executedQuery } = target;
    return ids.length === 0
      ? { ids, query: keysToLowerCase(executedQuery) }
      : { ids };
  }, [target]);
  // Share the request across Strict Mode effect replays for this opening only.
  const checkBlockers = React.useMemo(
    () =>
      f.store(() =>
        ajax<BlockerCheck>(`/bulk_copy/bulk_delete/blockers/${table.name}/`, {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body,
          errorMode: 'silent',
        })
          .then(({ data }) => data)
          .catch(() => null)
      ),
    [table.name, body]
  );
  const [check] = useAsyncState(checkBlockers, false);
  // Joined rows may refer to the same record. Confirm only distinct targets.
  const deleteCount = check?.count ?? 0;
  const matchesResults = fromSet
    ? !changed && Boolean(check?.target_digest)
    : wholeQuery
      ? check?.row_count === target.totalCount &&
        Boolean(target.targetDigest) &&
        check.target_digest === target.targetDigest
      : check?.count === ids.length;
  const blocked = check?.blocked === true;
  const canDelete =
    deleteCount > 0 && check?.blocked === false && matchesResults;
  const hasRelated =
    canDelete &&
    (check.has_hidden_related === true ||
      Object.keys(check.related ?? {}).length > 0);

  function confirmationHeader(): LocalizedString {
    if (blocked) return formsText.deleteBlocked();
    if (!canDelete) return queryText.bulkDelete();
    if (fromSet && deleteCount === 1)
      return formsText.bulkDeleteRecordSetOnlyMember({
        tableName: table.label,
        recordSetName: target.recordSetName,
      });
    if (fromSet)
      return formsText.bulkDeleteRecordSet({
        count: deleteCount,
        tableName: table.label,
        recordSetName: target.recordSetName,
      });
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
    setConfirmationText('');
    closeWarning();
    if (!fromSet) onClose();
    loading(
      ajax<{ readonly task_id: string }>(
        `/bulk_copy/bulk_delete/${table.name}/`,
        {
          method: 'POST',
          headers: { Accept: 'application/json' },
          expectedErrors: fromSet ? [Http.CONFLICT] : [],
          body: {
            ...body,
            ...(wholeQuery || fromSet
              ? { target_digest: check.target_digest }
              : {}),
            related_digest: check.related_digest,
          },
        }
      )
        .then(({ data, status }) => {
          if (status === Http.CONFLICT) {
            setChanged(true);
            return;
          }
          if (fromSet) onClose();
          onQueued(data.task_id);
        })
        .catch(console.error)
    );
  };

  return (
    <>
      <Dialog
        buttons={
          <>
            {!blocked && (
              <Button.Danger disabled={!canDelete} onClick={openWarning}>
                {commonText.delete()}
              </Button.Danger>
            )}
            <span className="-ml-2 flex-1" />
            {ids.length > 0 && (
              <Button.Info onClick={openPreview}>
                {resourcesText.preview()}
              </Button.Info>
            )}
            <Button.DialogClose>
              {blocked ? commonText.close() : commonText.cancel()}
            </Button.DialogClose>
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
          ) : blocked ? (
            <p>{formsText.bulkDeleteBlocked()}</p>
          ) : fromSet && deleteCount === 0 ? (
            formsText.bulkDeleteEmptyRecordSet()
          ) : fromSet && !matchesResults ? (
            formsText.bulkDeleteRecordSetChanged()
          ) : !matchesResults ? (
            queryText.rerunBeforeBulkDelete()
          ) : (
            formsText.deleteConfirmationDescription()
          )}
          {fromSet && canDelete && <p>{formsText.bulkDeleteKeepSet()}</p>}
          {canDelete && <RelatedDeletions check={check} />}
        </div>
        {blocked && check.tables.length > 0 && (
          <details>
            <summary>
              {commonText.countLine({
                resource: formsText.bulkDeleteBlockingTables(),
                count: check.tables.length,
              })}
            </summary>
            <Ul className="mt-2 flex max-h-60 flex-col gap-1 overflow-y-auto pl-4">
              {sortTablesByCaption(check.tables, (name) => name).map((name) => (
                <li className="flex items-center gap-2" key={name}>
                  <TableIcon label={false} name={name} />
                  {getTable(name)?.label ?? name}
                </li>
              ))}
            </Ul>
          </details>
        )}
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
            <RelatedDeletions check={check} />
            <Label.Block className="gap-4">
              {fromSet
                ? formsText.bulkDeleteRecordSetConfirm({
                    count: deleteCount,
                    recordSetName: target.recordSetName,
                  })
                : warnAll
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
            </Label.Block>
          </div>
        </Dialog>
      )}
    </>
  );
}
