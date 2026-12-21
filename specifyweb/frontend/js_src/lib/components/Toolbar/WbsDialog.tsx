/**
 * Render a dialog for choosing a data set
 *
 * @module
 */

import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { LocalizedString } from 'typesafe-i18n';

import { useAsyncState } from '../../hooks/useAsyncState';
import { attachmentsText } from '../../localization/attachments';
import { commonText } from '../../localization/common';
import { headerText } from '../../localization/header';
import { wbText } from '../../localization/workbench';
import { ajax } from '../../utils/ajax';
import type { RA } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { icons } from '../Atoms/Icons';
import { Link } from '../Atoms/Link';
import type { AttachmentDataSet } from '../AttachmentsBulkImport/types';
import { LoadingContext } from '../Core/Contexts';
import { getField } from '../DataModel/helpers';
import { tables } from '../DataModel/tables';
import { DateElement } from '../Molecules/DateElement';
import { Dialog, dialogClassNames } from '../Molecules/Dialog';
import { infinity, usePaginator } from '../Molecules/Paginator';
import {
  resourceListClassNames,
  ResourceListName,
  ResourceListTable,
} from '../Molecules/ResourceListTable';
import { useSortConfig } from '../Molecules/Sorting';
import { formatUrl } from '../Router/queryString';
import { OverlayContext } from '../Router/Router';
import { uniquifyDataSetName } from '../WbImport/helpers';
import type { Dataset, DatasetBriefPlan } from '../WbPlanView/Wrapped';
import { datasetVariants } from '../WbUtils/datasetVariants';
import { WbDataSetMeta } from '../WorkBench/DataSetMeta';

const createWorkbenchDataSet = async () =>
  createEmptyDataSet<Dataset>(
    'workbench',
    wbText.newDataSetName({ date: new Date().toDateString() }),
    {
      importedfilename: '',
      columns: [],
    }
  );

export const createEmptyDataSet = async <
  DATASET extends AttachmentDataSet | Dataset,
>(
  datasetVariant: keyof typeof datasetVariants,
  name: LocalizedString,
  props?: Partial<DATASET>
): Promise<DATASET> =>
  ajax<DATASET>(datasetVariants[datasetVariant].fetchUrl, {
    method: 'POST',
    body: {
      name: await uniquifyDataSetName(name, undefined, datasetVariant),
      rows: [],
      ...props,
    },
    headers: {
      // eslint-disable-next-line @typescript-eslint/naming-convention
      Accept: 'application/json',
    },
  }).then(({ data }) => data);

/** Wrapper for Data Set Meta */
export function DataSetMetaOverlay(): JSX.Element | null {
  const { dataSetId = '' } = useParams();
  const handleClose = React.useContext(OverlayContext);
  const [dataset] = useAsyncState<Dataset>(
    React.useCallback(
      async () =>
        ajax<Dataset>(`/api/workbench/dataset/${dataSetId}/`, {
          headers: { Accept: 'application/json' },
        }).then(({ data }) => data),
      [dataSetId]
    ),
    true
  );

  return typeof dataset === 'object' ? (
    <WbDataSetMeta
      dataset={dataset}
      onChange={handleClose}
      onClose={handleClose}
      onDeleted={handleClose}
    />
  ) : null;
}

type WB_VARIANT = keyof Omit<typeof datasetVariants, 'bulkAttachment'>;

export type WbVariantLocalization =
  typeof datasetVariants.workbench.localization.viewer;

export function GenericDataSetsDialog({
  onClose: handleClose,
  onDataSetSelect: handleDataSetSelect,
  wbVariant,
}: {
  readonly wbVariant: WB_VARIANT;
  readonly onClose: () => void;
  readonly onDataSetSelect?: (id: number) => void;
}): JSX.Element | null {
  const {
    fetchUrl,
    sortConfig: sortConfigSpec,
    canEdit,
    localization,
    route,
    metaRoute,
    canImport,
    documentationUrl,
  } = datasetVariants[wbVariant];
  const { title, showCount, empty } = localization.datasetsDialog;
  const [unsortedDatasets] = useAsyncState(
    React.useCallback(
      async () =>
        ajax<RA<DatasetBriefPlan>>(formatUrl(fetchUrl, {}), {
          headers: { Accept: 'application/json' },
        }).then(({ data }) => data),
      [wbVariant]
    ),
    true
  );
  const [sortConfig, handleSort, applySortConfig] = useSortConfig(
    sortConfigSpec.key,
    sortConfigSpec.field,
    false
  );

  const { paginator, limit, offset, currentPage } =
    usePaginator('workbenchDataSets');
  const [search, setSearch] = React.useState('');
  const searchFilter = search.trim().toLowerCase();
  const datasets = Array.isArray(unsortedDatasets)
    ? applySortConfig(
        unsortedDatasets.filter(({ name }) =>
          name.toLowerCase().includes(searchFilter)
        ),
        ({ name, timestampcreated, uploadresult }) =>
          sortConfig.sortField === 'name'
            ? name
            : sortConfig.sortField === 'dateCreated'
              ? timestampcreated
              : (uploadresult?.timestamp ?? '')
      )
    : undefined;

  const count = datasets?.length;
  const [page, setCurrentPage] = currentPage;
  React.useEffect(() => {
    if (count === undefined) return;
    const lastPage = Math.max(0, Math.ceil(count / limit) - 1);
    if (page > lastPage) setCurrentPage(lastPage);
  }, [count, limit, page, setCurrentPage]);

  const navigate = useNavigate();
  const loading = React.useContext(LoadingContext);

  return Array.isArray(datasets) ? (
    <Dialog
      buttons={
        <>
          <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
          {canImport() && (
            <>
              <Link.Info href="/specify/workbench/import-attachments/">
                {attachmentsText.importAttachments()}
              </Link.Info>
              <Link.Info href="/specify/workbench/import/">
                {wbText.importFile()}
              </Link.Info>
              <Button.Info
                onClick={(): void =>
                  loading(
                    createWorkbenchDataSet().then(({ id }) =>
                      navigate(`/specify/workbench/plan/${id}/`)
                    )
                  )
                }
              >
                {wbText.createNew()}
              </Button.Info>
            </>
          )}
        </>
      }
      className={{
        container: dialogClassNames.wideContainer,
      }}
      dimensionsKey="DataSetsDialog"
      header={
        showCount
          ? commonText.countLine({ resource: title, count: datasets.length })
          : title
      }
      icon={wbVariant === 'batchEdit' ? icons.batchEdit : icons.table}
      onClose={handleClose}
    >
      {unsortedDatasets?.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center gap-3">
          <p>{empty()}</p>
          <Link.NewTab href={documentationUrl}>
            {headerText.documentation()}
          </Link.NewTab>
        </div>
      ) : (
        <ResourceListTable
          actionsClassName="w-10"
          columns={[
            { field: 'name', label: getField(tables.Workbench, 'name').label },
            {
              field: 'dateCreated',
              label: commonText.createdDate(),
              className: 'w-28',
            },
            {
              field: 'dateUploaded',
              label: commonText.uploaded(),
              className: 'w-28',
            },
          ]}
          empty={datasets.length === 0}
          footer={
            datasets.length > 0
              ? paginator(datasets.length, { hideSinglePageNavigation: true })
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
            ? datasets
            : datasets.slice(offset, offset + limit)
          ).map((dataset) => (
            <tr key={dataset.id}>
              <td className={resourceListClassNames.cell}>
                <Link.Default
                  className={resourceListClassNames.nameLink}
                  href={route(dataset.id)}
                  onClick={
                    handleDataSetSelect
                      ? (event): void => {
                          event.preventDefault();
                          handleDataSetSelect(dataset.id);
                        }
                      : undefined
                  }
                >
                  <ResourceListName
                    name={dataset.name}
                    tableName={dataset.uploadplan?.baseTableName ?? 'Workbench'}
                  />
                </Link.Default>
              </td>
              <td className={resourceListClassNames.date}>
                <DateElement compact date={dataset.timestampcreated} />
              </td>
              <td className={resourceListClassNames.date}>
                <DateElement
                  compact
                  date={
                    dataset.uploadresult?.success === true
                      ? dataset.uploadresult?.timestamp
                      : undefined
                  }
                />
              </td>
              <td className={resourceListClassNames.actions}>
                {canEdit() && (
                  <Link.Icon
                    aria-label={commonText.edit()}
                    className={`${resourceListClassNames.action} print:hidden`}
                    href={metaRoute(dataset.id)}
                    icon="pencil"
                    title={commonText.edit()}
                  />
                )}
              </td>
            </tr>
          ))}
        </ResourceListTable>
      )}
    </Dialog>
  ) : null;
}

export function DataSetsOverlay(): JSX.Element {
  const handleClose = React.useContext(OverlayContext);
  return <GenericDataSetsDialog wbVariant="workbench" onClose={handleClose} />;
}

export function BatchEditDataSetsOverlay(): JSX.Element {
  const handleClose = React.useContext(OverlayContext);
  return <GenericDataSetsDialog wbVariant="batchEdit" onClose={handleClose} />;
}
