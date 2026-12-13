import React from 'react';
import type { State } from 'typesafe-reducer';

import { useAsyncState } from '../../hooks/useAsyncState';
import { commonText } from '../../localization/common';
import { queryText } from '../../localization/query';
import type { RA } from '../../utils/types';
import { localized } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { DataEntry } from '../Atoms/DataEntry';
import { icons } from '../Atoms/Icons';
import { formatNumber } from '../Atoms/Internationalization';
import { Link } from '../Atoms/Link';
import { ReadOnlyContext } from '../Core/Contexts';
import { FormsDialog } from '../DataEntryTables';
import { fetchCollection } from '../DataModel/collection';
import { backendFilter } from '../DataModel/helpers';
import type { SerializedResource } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { schema } from '../DataModel/schema';
import { deserializeResource } from '../DataModel/serializers';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { getTableById, tables } from '../DataModel/tables';
import type { RecordSet } from '../DataModel/types';
import { userInformation } from '../InitialContext/userInformation';
import { DateElement } from '../Molecules/DateElement';
import { Dialog, dialogClassNames, LoadingScreen } from '../Molecules/Dialog';
import { usePaginator } from '../Molecules/Paginator';
import {
  resourceListClassNames,
  ResourceListName,
  ResourceListTable,
} from '../Molecules/ResourceListTable';
import { useSortConfig } from '../Molecules/Sorting';
import { hasToolPermission } from '../Permissions/helpers';
import { OverlayContext } from '../Router/Router';
import { DialogListSkeleton } from '../SkeletonLoaders/DialogList';
import { MergeRecordSets } from './MergeRecordSets';
import { EditRecordSet, QueryRecordSet } from './RecordSetEdit';

export function RecordSetsOverlay(): JSX.Element {
  const handleClose = React.useContext(OverlayContext);
  return <RecordSetsDialog onClose={handleClose} />;
}

type Renderer = (props: {
  readonly totalCount: number;
  readonly records: RA<SerializedResource<RecordSet>> | undefined;
  readonly children: JSX.Element;
  readonly dialog: (
    children: JSX.Element,
    buttons?: JSX.Element
  ) => JSX.Element;
}) => JSX.Element;

const defaultRenderer: Renderer = ({ children, dialog }): JSX.Element =>
  dialog(children);

export function RecordSetsDialog({
  onClose: handleClose,
  table,
  onConfigure: handleConfigure,
  onSelect: handleSelect,
  children = defaultRenderer,
  collectionObjectGroupResourceTableId,
}: {
  readonly onClose: () => void;
  readonly table?: SpecifyTable;
  readonly onConfigure?: (recordSet: SerializedResource<RecordSet>) => void;
  readonly onSelect?: (recordSet: SerializedResource<RecordSet>) => void;
  readonly children?: Renderer;
  readonly collectionObjectGroupResourceTableId?: number;
}): JSX.Element | null {
  const [state, setState] = React.useState<
    | State<'CreateState'>
    | State<'EditState', { readonly recordSet: SpecifyResource<RecordSet> }>
    | State<'QueryState', { readonly recordSet: SpecifyResource<RecordSet> }>
    | State<'MainState'>
  >({ type: 'MainState' });

  const [sortConfig, handleSort] = useSortConfig('listOfRecordSets', 'name');

  const { paginator, limit, offset, currentPage } = usePaginator('recordSets');
  const [search, setSearch] = React.useState('');
  const searchFilter = search.trim();
  const tableId = table?.tableId;

  const orderBy = `${sortConfig.ascending ? '' : '-'}${
    sortConfig.sortField
  }` as const;

  const [data] = useAsyncState(
    React.useCallback(async () => {
      const nameFilter =
        searchFilter === ''
          ? undefined
          : backendFilter('name').caseInsensitiveContains(searchFilter);
      const fetchRecordSets = async (tableIds?: readonly [number, number]) =>
        fetchCollection(
          'RecordSet',
          {
            specifyUser: userInformation.id,
            type: 0,
            limit,
            domainFilter: true,
            orderBy,
            offset,
            dbTableId: tableIds === undefined ? tableId : undefined,
            collectionMemberId: schema.domainLevelIds.collection,
          },
          {
            ...nameFilter,
            ...(tableIds === undefined
              ? {}
              : {
                  dbTableId__in: tableIds.join(','),
                  orderBy: `${orderBy},id`,
                }),
          },
          tableIds === undefined ? undefined : { errorMode: 'silent' }
        );
      return tableId === undefined ||
        collectionObjectGroupResourceTableId === undefined ||
        tableId === collectionObjectGroupResourceTableId
        ? fetchRecordSets()
        : fetchRecordSets([
            tableId,
            collectionObjectGroupResourceTableId,
          ]).catch(() => fetchRecordSets());
    }, [
      tableId,
      collectionObjectGroupResourceTableId,
      limit,
      offset,
      orderBy,
      searchFilter,
    ]),
    false
  );

  const recordSets = data?.records;
  const totalCountRef = React.useRef<number | undefined>(undefined);
  if (data !== undefined) totalCountRef.current = data.totalCount;
  const totalCount = totalCountRef.current;
  const [page, setPage] = currentPage;
  React.useEffect(() => {
    if (data === undefined) return;
    const lastPage = Math.max(0, Math.ceil(data.totalCount / limit) - 1);
    if (page > lastPage) setPage(lastPage);
  }, [data, limit, page, setPage]);

  const isReadOnly = React.useContext(ReadOnlyContext);

  return totalCount === undefined ? (
    <LoadingScreen />
  ) : state.type === 'MainState' ? (
    children({
      totalCount,
      records: data?.records,
      children: (
        <ResourceListTable
          actionsClassName="w-14"
          columns={[
            { field: 'name', label: tables.RecordSet.label },
            {
              field: 'timestampCreated',
              label: commonText.createdDate(),
              className: 'w-24',
            },
            { label: commonText.size(), className: 'w-28 !text-right' },
          ]}
          empty={recordSets?.length === 0}
          footer={paginator(totalCount, {
            hideSinglePageNavigation: true,
            capUnlimited: true,
          })}
          loading={data === undefined}
          search={{
            label: commonText.searchFor({
              resource: commonText.recordSets(),
            }),
            value: search,
            onChange: (value): void => {
              setSearch(value);
              currentPage[1](0);
            },
          }}
          sortConfig={sortConfig}
          tableClassName="min-w-[25rem]"
          onSort={handleSort}
        >
          {recordSets?.map((recordSet) => (
            <Row
              key={recordSet.id}
              recordSet={recordSet}
              onConfigure={handleConfigure?.bind(undefined, recordSet)}
              onEdit={
                isReadOnly
                  ? undefined
                  : (): void =>
                      setState({
                        type: 'EditState',
                        recordSet: deserializeResource(recordSet),
                      })
              }
              onQuery={
                handleSelect === undefined &&
                handleConfigure === undefined &&
                hasToolPermission('queryBuilder', 'read')
                  ? (): void =>
                      setState({
                        type: 'QueryState',
                        recordSet: deserializeResource(recordSet),
                      })
                  : undefined
              }
              onSelect={
                typeof handleSelect === 'function'
                  ? (): void => handleSelect(recordSet)
                  : undefined
              }
            />
          ))}
        </ResourceListTable>
      ),
      dialog: (children, buttons) => (
        <Dialog
          buttons={
            <>
              {!isReadOnly && hasToolPermission('recordSets', 'create') && (
                <MergeRecordSets
                  closeParent={handleClose}
                  recordSets={data?.records}
                />
              )}
              <span className="-ml-2 flex-1" />
              <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
              {!isReadOnly && hasToolPermission('recordSets', 'create') && (
                <Button.Info
                  onClick={(): void => setState({ type: 'CreateState' })}
                >
                  {commonText.new()}
                </Button.Info>
              )}
              {buttons}
            </>
          }
          className={{
            container: `${dialogClassNames.normalContainer} w-[min(44rem,90vw)]`,
          }}
          dimensionsKey="RecordSets"
          header={commonText.countLine({
            resource: commonText.recordSets(),
            count: totalCount,
          })}
          icon={icons.collection}
          onClose={handleClose}
        >
          {children}
        </Dialog>
      ),
    })
  ) : state.type === 'CreateState' ? (
    <FormsDialog
      onClose={handleClose}
      onSelected={(table): void =>
        setState({
          type: 'EditState',
          recordSet: new tables.RecordSet.Resource()
            .set('dbTableId', table.tableId)
            .set('type', 0),
        })
      }
    />
  ) : state.type === 'QueryState' ? (
    <QueryRecordSet
      recordSet={state.recordSet}
      onClose={(): void => setState({ type: 'MainState' })}
    />
  ) : state.type === 'EditState' ? (
    <EditRecordSet recordSet={state.recordSet} onClose={handleClose} />
  ) : (
    <Dialog
      buttons={<Button.DialogClose>{commonText.cancel()}</Button.DialogClose>}
      header={commonText.recordSets()}
      icon={icons.collection}
      onClose={handleClose}
    >
      <DialogListSkeleton />
    </Dialog>
  );
}

function Row({
  recordSet,
  onSelect: handleSelect,
  onConfigure: handleConfigure,
  onEdit: handleEdit,
  onQuery: handleQuery,
}: {
  readonly recordSet: SerializedResource<RecordSet>;
  readonly onSelect?: () => void;
  readonly onConfigure?: () => void;
  readonly onEdit?: () => void;
  readonly onQuery?: () => void;
}): JSX.Element | null {
  const [count] = useAsyncState(
    React.useCallback(
      async () =>
        fetchCollection('RecordSetItem', {
          limit: 1,
          recordSet: recordSet.id,
          domainFilter: false,
        }).then(({ totalCount }) => totalCount),
      [recordSet]
    ),
    false
  );

  return (
    <tr key={recordSet.id}>
      <td className={resourceListClassNames.cell}>
        <Link.Default
          className={resourceListClassNames.nameLink}
          href={`/specify/record-set/${recordSet.id}/`}
          title={localized(recordSet.remarks) ?? undefined}
          onClick={
            typeof handleSelect === 'function'
              ? (event): void => {
                  event.preventDefault();
                  handleSelect?.();
                }
              : undefined
          }
        >
          <ResourceListName
            name={recordSet.name}
            tableName={getTableById(recordSet.dbTableId).name}
          />
        </Link.Default>
      </td>
      <td className={resourceListClassNames.date}>
        <DateElement compact date={recordSet.timestampCreated} />
      </td>
      <td
        className={`${resourceListClassNames.cell} whitespace-nowrap text-right tabular-nums`}
        title={commonText.recordCount()}
      >
        {typeof count === 'number' ? `(${formatNumber(count)})` : undefined}
      </td>
      <td className={resourceListClassNames.actions}>
        {typeof handleEdit === 'function' && (
          <DataEntry.Edit
            className={`${resourceListClassNames.action} print:hidden`}
            onClick={handleEdit}
          />
        )}
        {handleQuery !== undefined && (
          <Button.Icon
            className={`${resourceListClassNames.action} print:hidden`}
            icon="documentSearch"
            title={queryText.queryRecordSetAction({
              recordSetName: recordSet.name,
            })}
            onClick={handleQuery}
          />
        )}
        {typeof handleConfigure === 'function' && (
          <Button.Icon
            className={resourceListClassNames.action}
            icon="cog"
            title={commonText.edit()}
            onClick={handleConfigure}
          />
        )}
      </td>
    </tr>
  );
}
