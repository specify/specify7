import React from 'react';
import { useNavigate } from 'react-router-dom';

import { useBooleanState } from '../../hooks/useBooleanState';
import { useIsModified } from '../../hooks/useIsModified';
import { formsText } from '../../localization/forms';
import { notificationsText } from '../../localization/notifications';
import { queryText } from '../../localization/query';
import { Progress } from '../Atoms';
import { Button } from '../Atoms/Button';
import { ReadOnlyContext } from '../Core/Contexts';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { idFromUrl } from '../DataModel/resource';
import { schema } from '../DataModel/schema';
import { getTableById, tables } from '../DataModel/tables';
import type { RecordSet } from '../DataModel/types';
import { recordSetView } from '../FormParse/webOnlyViews';
import { ResourceView } from '../Forms/ResourceView';
import { userInformation } from '../InitialContext/userInformation';
import {
  hasPermission,
  hasTablePermission,
  hasToolPermission,
} from '../Permissions/helpers';
import type { RecordSetTarget } from '../QueryBuilder/BulkDelete';
import {
  BulkDeletionDialog,
  useBulkDeleteJob,
} from '../QueryBuilder/BulkDelete';
import { formatUrl } from '../Router/queryString';
import { UnloadProtectsContext } from '../Router/UnloadProtect';
import { QueryListDialog } from './Query';

export function EditRecordSet({
  recordSet,
  onClose: handleClose,
  onDeleted: handleDeleted,
  onLeaveRecord: handleLeaveRecord,
  onSaving: handleSaving,
}: {
  readonly recordSet: SpecifyResource<RecordSet>;
  readonly onClose: () => void;
  readonly onDeleted?: () => void;
  readonly onLeaveRecord?: () => void;
  readonly onSaving?: Parameters<typeof ResourceView>[0]['onSaving'];
}): JSX.Element {
  const navigate = useNavigate();
  const [isQuerying, handleOpenQuery, handleCloseQuery] = useBooleanState();
  const isReadOnly =
    React.useContext(ReadOnlyContext) ||
    (!recordSet.isNew() && !hasToolPermission('recordSets', 'update'));
  const hasUnsavedForm = React.useContext(UnloadProtectsContext)?.includes(
    formsText.unsavedFormUnloadProtect()
  );
  const isModified = useIsModified(recordSet) || hasUnsavedForm === true;
  const [target, setTarget] = React.useState<RecordSetTarget>();
  const [pending, queueDelete, unverified, progress] =
    useBulkDeleteJob<RecordSetTarget>(({ recordSetId }) => {
      if (recordSetId !== recordSet.id) return;
      handleClose();
      handleLeaveRecord?.();
    });
  const canQuery =
    !recordSet.isNew() && hasToolPermission('queryBuilder', 'read');
  const table =
    !recordSet.isNew() &&
    !isReadOnly &&
    recordSet.get('type') === 0 &&
    recordSet.get('collectionMemberId') === schema.domainLevelIds.collection &&
    idFromUrl(recordSet.get('specifyUser')) === userInformation.id &&
    hasToolPermission('recordSets', 'read') &&
    hasPermission('/record/bulk_delete', 'delete')
      ? getTableById(recordSet.get('dbTableId'))
      : undefined;
  const canDelete =
    table !== undefined &&
    hasTablePermission(table.name, 'read') &&
    hasTablePermission(table.name, 'delete');
  return (
    <ReadOnlyContext.Provider value={isReadOnly || pending}>
      {isQuerying ? (
        <QueryRecordSet recordSet={recordSet} onClose={handleCloseQuery} />
      ) : (
        <ResourceView
          // BUG: the message is stale if record set is renamed
          deletionMessage={formsText.recordSetDeletionWarning({
            recordSetTable: tables.RecordSet.label,
            recordSetName: recordSet.get('name') ?? '',
          })}
          dialog="modal"
          extraButtons={
            canQuery || canDelete ? (
              <>
                <span className="-ml-2 flex-1" />
                {pending && (
                  <span role="status">
                    {notificationsText.bulkDeleteHasStarted()}
                    {progress !== undefined && (
                      <Progress max={progress.total} value={progress.current} />
                    )}
                  </span>
                )}
                {unverified !== undefined && (
                  <p role="alert">{formsText.bulkDeleteStatusUnknown()}</p>
                )}
                {canDelete && (
                  <Button.Danger
                    disabled={pending || isModified || unverified !== undefined}
                    title={
                      isModified
                        ? formsText.unsavedFormUnloadProtect()
                        : undefined
                    }
                    onClick={(): void =>
                      setTarget({
                        recordSetId: recordSet.id,
                        recordSetName: recordSet.get('name'),
                      })
                    }
                  >
                    {queryText.bulkDelete()}
                  </Button.Danger>
                )}
                {canQuery && (
                  <Button.Info disabled={pending} onClick={handleOpenQuery}>
                    {queryText.query()}
                  </Button.Info>
                )}
              </>
            ) : undefined
          }
          isDependent={false}
          isSubForm={false}
          resource={recordSet}
          viewName={recordSetView}
          onAdd={undefined}
          onClose={(): void => {
            handleClose();
            // The displayed record may disappear after this dialog stops polling.
            if (pending || unverified !== undefined) handleLeaveRecord?.();
          }}
          onDeleted={(): void => {
            handleDeleted?.();
            handleClose();
          }}
          onSaved={(): void => navigate(`/specify/record-set/${recordSet.id}/`)}
          onSaving={handleSaving}
        />
      )}
      {target !== undefined &&
        target.recordSetId === recordSet.id &&
        canDelete &&
        !isModified && (
          <BulkDeletionDialog
            table={table}
            target={target}
            onClose={(): void => setTarget(undefined)}
            onQueued={(taskId): void => queueDelete({ taskId, target })}
          />
        )}
    </ReadOnlyContext.Provider>
  );
}

export function QueryRecordSet({
  recordSet,
  onClose: handleClose,
}: {
  readonly recordSet: SpecifyResource<RecordSet>;
  readonly onClose: () => void;
}): JSX.Element {
  const filters = React.useMemo(
    () => ({
      specifyUser: userInformation.id,
      contextTableId: recordSet.get('dbTableId'),
    }),
    [recordSet]
  );
  return (
    <QueryListDialog
      filters={filters}
      getQuerySelectCallback={(query): string =>
        formatUrl(`/specify/query/${query.id}/`, {
          recordSetId: recordSet.id,
        })
      }
      newQueryUrl={formatUrl(
        `/specify/query/new/${getTableById(
          recordSet.get('dbTableId')
        ).name.toLowerCase()}/`,
        { recordSetId: recordSet.id }
      )}
      onClose={handleClose}
    />
  );
}
