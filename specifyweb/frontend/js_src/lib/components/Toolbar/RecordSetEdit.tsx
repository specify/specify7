import React from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router-dom';

import { useBooleanState } from '../../hooks/useBooleanState';
import { useIsModified } from '../../hooks/useIsModified';
import { formsText } from '../../localization/forms';
import { notificationsText } from '../../localization/notifications';
import { queryText } from '../../localization/query';
import { Http } from '../../utils/ajax/definitions';
import { ping } from '../../utils/ajax/ping';
import { Progress } from '../Atoms';
import { Button } from '../Atoms/Button';
import { LoadingContext, ReadOnlyContext } from '../Core/Contexts';
import { fetchCollection } from '../DataModel/collection';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { getResourceApiUrl, idFromUrl } from '../DataModel/resource';
import { schema } from '../DataModel/schema';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { getTable, getTableById, tables } from '../DataModel/tables';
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
import type { SafeLocationState } from '../Router/RouterState';
import { UnloadProtectsContext } from '../Router/UnloadProtect';
import { QueryListDialog } from './Query';

function getBackgroundForm(
  state: SafeLocationState,
  inRecordSetSlider: boolean
): { readonly table: SpecifyTable; readonly id: number } | undefined {
  if (inRecordSetSlider || state?.type !== 'BackgroundLocation')
    return undefined;
  const form = matchPath(
    '/specify/view/:tableName/:id',
    state.location.pathname
  )?.params;
  if (
    form?.tableName === undefined ||
    form.id === undefined ||
    !/^\d+$/u.test(form.id)
  )
    return undefined;
  const table = getTable(form.tableName);
  return table === undefined ? undefined : { table, id: Number(form.id) };
}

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
  const { state } = useLocation();
  const loading = React.useContext(LoadingContext);
  const [isQuerying, handleOpenQuery, handleCloseQuery] = useBooleanState();
  const isReadOnly =
    React.useContext(ReadOnlyContext) ||
    (!recordSet.isNew() && !hasToolPermission('recordSets', 'update'));
  const hasUnsavedForm = React.useContext(UnloadProtectsContext)?.includes(
    formsText.unsavedFormUnloadProtect()
  );
  const isModified = useIsModified(recordSet) || hasUnsavedForm === true;
  const [target, setTarget] = React.useState<RecordSetTarget>();
  const [isBackgroundMember, setIsBackgroundMember] = React.useState(false);
  const background = getBackgroundForm(state, handleLeaveRecord !== undefined);
  const backgroundCheck = React.useRef<Promise<number>>();
  React.useEffect(
    () => () => {
      backgroundCheck.current = undefined;
    },
    [recordSet, state]
  );
  const closeAfterDelete = (formDeleted = isBackgroundMember): void => {
    if (formDeleted) navigate('/specify/', { replace: true });
    else {
      handleClose();
      handleLeaveRecord?.();
    }
  };
  // A cascade can delete an open record that was never a member of the set.
  const checkBackgroundForm = (url: string): void => {
    const check = ping(url, {
      expectedErrors: [Http.NOT_FOUND],
      waitForPendingGet: true,
      cache: 'no-store',
    });
    backgroundCheck.current = check;
    loading(
      check
        .then((status) =>
          backgroundCheck.current === check
            ? closeAfterDelete(status === Http.NOT_FOUND)
            : undefined
        )
        .finally(() => {
          if (backgroundCheck.current === check)
            backgroundCheck.current = undefined;
        })
    );
  };
  const [pending, queueDelete, unverified, progress] =
    useBulkDeleteJob<RecordSetTarget>(({ recordSetId }) => {
      if (recordSetId !== recordSet.id) return;
      if (isBackgroundMember || background === undefined) closeAfterDelete();
      else
        checkBackgroundForm(
          getResourceApiUrl(background.table.name, background.id)
        );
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

  const handleBulkDelete = (): void => {
    if (backgroundCheck.current !== undefined) return;
    const openWarning = (isMember: boolean): void => {
      setIsBackgroundMember(isMember);
      setTarget({
        recordSetId: recordSet.id,
        recordSetName: recordSet.get('name'),
      });
    };
    // Check the open form before deletion removes its Record Set membership.
    if (background === undefined || background.table !== table)
      openWarning(false);
    else
      loading(
        fetchCollection('RecordSetItem', {
          recordSet: recordSet.id,
          recordId: background.id,
          limit: 1,
          domainFilter: false,
        }).then(({ totalCount }) => openWarning(totalCount > 0))
      );
  };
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
                    onClick={handleBulkDelete}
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
            if (backgroundCheck.current !== undefined) return;
            // The displayed record may disappear after this dialog stops polling.
            if (pending || unverified !== undefined) closeAfterDelete();
            else handleClose();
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
