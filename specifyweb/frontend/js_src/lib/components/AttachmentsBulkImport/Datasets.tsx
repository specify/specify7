import React from 'react';
import { useNavigate } from 'react-router-dom';
import type { LocalizedString } from 'typesafe-i18n';

import { useAsyncState, usePromise } from '../../hooks/useAsyncState';
import { useBooleanState } from '../../hooks/useBooleanState';
import { useId } from '../../hooks/useId';
import { attachmentsText } from '../../localization/attachments';
import { commonText } from '../../localization/common';
import { wbText } from '../../localization/workbench';
import { ajax } from '../../utils/ajax';
import type { RA } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { Form, Input } from '../Atoms/Form';
import { Link } from '../Atoms/Link';
import { Submit } from '../Atoms/Submit';
import { LoadingContext } from '../Core/Contexts';
import { DateElement } from '../Molecules/DateElement';
import { Dialog } from '../Molecules/Dialog';
import { infinity, usePaginator } from '../Molecules/Paginator';
import {
  resourceListClassNames,
  ResourceListName,
  ResourceListTable,
} from '../Molecules/ResourceListTable';
import { useSortConfig } from '../Molecules/Sorting';
import { hasPermission } from '../Permissions/helpers';
import { OverlayContext } from '../Router/Router';
import { createEmptyDataSet } from '../Toolbar/WbsDialog';
import { uniquifyDataSetName } from '../WbImport/helpers';
import { blueTable } from '../WorkBench/DataSetMeta';
import { staticAttachmentImportPaths } from './importPaths';
import { AttachmentDatasetMeta } from './RenameDataSet';
import type {
  AttachmentDataSet,
  AttachmentDataSetPlan,
  FetchedDataSet,
} from './types';
import { useEagerDataSet } from './useEagerDataset';

const fetchAttachmentMappings = async () =>
  ajax<RA<AttachmentDataSetPlan>>(`/attachment_gw/dataset/`, {
    headers: { Accept: 'application/json' },
    method: 'GET',
  }).then(({ data }) => data);

function ModifyDatasetWrapped({
  id,
  onClose: handleClose,
}: {
  readonly id: number;
  readonly onClose: () => void;
}): JSX.Element | null {
  const [rawDataset] = useAsyncState(
    React.useCallback(
      async () =>
        ajax<FetchedDataSet>(`/attachment_gw/dataset/${id}/`, {
          headers: { Accept: 'application/json' },
          method: 'GET',
        }).then(({ data }) => data),
      [id]
    ),
    true
  );
  return rawDataset === undefined ? null : (
    <ModifyDataset dataset={rawDataset} onClose={handleClose} />
  );
}

function ModifyDataset({
  dataset,
  onClose: handleClose,
}: {
  readonly dataset: FetchedDataSet;
  readonly onClose: () => void;
}): JSX.Element {
  const { eagerDataSet, triggerSave, commitChange, unsetUnloadProtect } =
    useEagerDataSet(dataset);
  const [triedToSave, handleTriedToSave] = useBooleanState();

  React.useLayoutEffect(() => {
    if (triedToSave && !eagerDataSet.needsSaved) handleClose();
  }, [eagerDataSet.needsSaved, triedToSave]);

  return (
    <AttachmentDatasetMeta
      dataset={eagerDataSet}
      unsetUnloadProtect={unsetUnloadProtect}
      onChange={(props) => {
        commitChange((oldState) => ({
          ...oldState,
          uploaderstatus: dataset.uploaderstatus,
          ...props,
        }));
        triggerSave();
        handleTriedToSave();
      }}
      onClose={handleClose}
    />
  );
}

const createEmpty = async (name: LocalizedString) =>
  createEmptyDataSet<AttachmentDataSet>('bulkAttachment', name, {
    uploadplan: { staticPathKey: undefined },
    uploaderstatus: 'main',
  });

export function AttachmentsImportOverlay(): JSX.Element | null {
  const handleClose = React.useContext(OverlayContext);
  const title = attachmentsText.attachmentImportDatasets();
  const attachmentDataSetsPromise = React.useMemo(fetchAttachmentMappings, []);
  const [unsortedDatasets] = usePromise(attachmentDataSetsPromise, true);
  const [sortConfig, handleSort, applySortConfig] = useSortConfig(
    'attachmentDatasets',
    'timestampCreated'
  );
  const { paginator, limit, offset, currentPage } =
    usePaginator('attachmentDataSets');
  const [search, setSearch] = React.useState('');
  const searchFilter = search.trim().toLowerCase();
  const sortedDatasets = React.useMemo(
    () =>
      unsortedDatasets === undefined
        ? undefined
        : applySortConfig(
            unsortedDatasets.filter(({ name }) =>
              name.toLowerCase().includes(searchFilter)
            ),
            (dataset) =>
              sortConfig.sortField === 'timestampCreated'
                ? dataset.timestampcreated
                : sortConfig.sortField === 'timestampModified'
                  ? dataset.timestampmodified
                  : dataset.name
          ),
    [unsortedDatasets, applySortConfig, sortConfig, searchFilter]
  );
  const [editing, setEditing] = React.useState<number | undefined>(undefined);

  return sortedDatasets === undefined ? null : (
    <>
      {typeof editing === 'number' && (
        <ModifyDatasetWrapped id={editing} onClose={handleClose} />
      )}
      <Dialog
        buttons={
          <>
            <Button.DialogClose>{commonText.close()}</Button.DialogClose>
            <NewDataSet />
          </>
        }
        header={commonText.countLine({
          resource: title,
          count: sortedDatasets.length,
        })}
        icon={blueTable}
        onClose={handleClose}
      >
        <ResourceListTable
          actionsClassName="w-10"
          columns={[
            { field: 'name', label: wbText.dataSetName() },
            {
              field: 'timestampCreated',
              label: commonText.createdDate(),
              className: 'w-28',
            },
            {
              field: 'timestampModified',
              label: commonText.modifiedDate(),
              className: 'w-28',
            },
          ]}
          empty={sortedDatasets.length === 0}
          footer={
            sortedDatasets.length > 0
              ? paginator(sortedDatasets.length, {
                  hideSinglePageNavigation: true,
                })
              : undefined
          }
          search={{
            label: commonText.searchFor({ resource: title }),
            value: search,
            onChange: (value): void => {
              setSearch(value);
              currentPage[1](0);
            },
          }}
          sortConfig={sortConfig}
          tableClassName="min-w-[24rem]"
          onSort={handleSort}
        >
          {(limit === infinity
            ? sortedDatasets
            : sortedDatasets.slice(offset, offset + limit)
          ).map((attachmentDataSet) => (
            <tr key={attachmentDataSet.id}>
              <td className={resourceListClassNames.cell}>
                <Link.Default
                  className={resourceListClassNames.nameLink}
                  href={`/specify/attachments/import/${attachmentDataSet.id}`}
                >
                  <ResourceListName
                    name={attachmentDataSet.name}
                    tableName={
                      attachmentDataSet.uploadplan?.staticPathKey
                        ? (staticAttachmentImportPaths[
                            attachmentDataSet.uploadplan.staticPathKey
                          ]?.baseTable ?? 'Workbench')
                        : 'Workbench'
                    }
                  />
                </Link.Default>
                {attachmentDataSet.matchingmode === 'mappingFile' && (
                  <div className="pl-[calc(theme(spacing.table-icon)_+_theme(spacing.2))] text-gray-600 dark:text-neutral-400">
                    {attachmentsText.matchByMappingFile()}
                  </div>
                )}
              </td>
              <td className={resourceListClassNames.date}>
                <DateElement
                  compact
                  date={attachmentDataSet.timestampcreated}
                />
              </td>
              <td className={resourceListClassNames.date}>
                {typeof attachmentDataSet.timestampmodified === 'string' ? (
                  <DateElement
                    compact
                    date={attachmentDataSet.timestampmodified}
                  />
                ) : null}
              </td>
              <td className={resourceListClassNames.actions}>
                <Button.Icon
                  aria-label={commonText.edit()}
                  className={`${resourceListClassNames.action} print:hidden`}
                  icon="pencil"
                  title={commonText.edit()}
                  onClick={() => setEditing(attachmentDataSet.id)}
                />
              </td>
            </tr>
          ))}
        </ResourceListTable>
      </Dialog>
    </>
  );
}

const getNamePromise = async () =>
  uniquifyDataSetName(
    attachmentsText.newAttachmentDataset({
      date: new Date().toDateString(),
    }),
    undefined,
    'bulkAttachment'
  );

function NewDataSet(): JSX.Element | null {
  const navigate = useNavigate();
  const [isCreatingNew, handleOpen, handleClose] = useBooleanState();
  const id = useId('new-data-set');
  const [pendingName, setPendingName] = useAsyncState<LocalizedString>(
    getNamePromise,
    true
  );
  const loading = React.useContext(LoadingContext);
  return pendingName === undefined ? null : (
    <>
      {hasPermission('/attachment_import/dataset', 'create') ? (
        <Button.Info onClick={handleOpen}>{commonText.new()}</Button.Info>
      ) : null}
      {isCreatingNew ? (
        <Dialog
          buttons={
            <>
              <Button.DialogClose>{commonText.close()}</Button.DialogClose>
              <Submit.Save form={id('form')}>{commonText.save()}</Submit.Save>
            </>
          }
          header={attachmentsText.newAttachmentDatasetBase()}
          icon={blueTable}
          onClose={handleClose}
        >
          <Form
            id={id('form')}
            onSubmit={async () => {
              loading(
                createEmpty(pendingName).then(({ id }) =>
                  navigate(`/specify/attachments/import/${id}`)
                )
              );
            }}
          >
            <label className="contents">
              {wbText.dataSetName()}
              <Input.Text
                required
                value={pendingName}
                onValueChange={setPendingName}
              />
            </label>
          </Form>
        </Dialog>
      ) : null}
    </>
  );
}
