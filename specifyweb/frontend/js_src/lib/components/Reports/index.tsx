import React from 'react';

import { useAsyncState } from '../../hooks/useAsyncState';
import { useLiveState } from '../../hooks/useLiveState';
import { commonText } from '../../localization/common';
import { reportsText } from '../../localization/report';
import { ajax } from '../../utils/ajax';
import { f } from '../../utils/functools';
import type { RA } from '../../utils/types';
import { localized } from '../../utils/types';
import { split } from '../../utils/utils';
import { Button } from '../Atoms/Button';
import { icons } from '../Atoms/Icons';
import { Link } from '../Atoms/Link';
import { attachmentSettingsPromise } from '../Attachments/attachments';
import { ReadOnlyContext } from '../Core/Contexts';
import { getField } from '../DataModel/helpers';
import type {
  SerializedRecord,
  SerializedResource,
} from '../DataModel/helperTypes';
import { serializeResource } from '../DataModel/serializers';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { tables } from '../DataModel/tables';
import type { SpAppResource, SpQuery, SpReport } from '../DataModel/types';
import { ErrorBoundary } from '../Errors/ErrorBoundary';
import { DateElement } from '../Molecules/DateElement';
import { Dialog, dialogClassNames } from '../Molecules/Dialog';
import { FormattedResourceUrl } from '../Molecules/FormattedResource';
import {
  resourceListClassNames,
  ResourceListName,
  ResourceListTable,
} from '../Molecules/ResourceListTable';
import { useSortConfig } from '../Molecules/Sorting';
import { ProtectedAction } from '../Permissions/PermissionDenied';
import { formatUrl } from '../Router/queryString';
import { OverlayContext } from '../Router/Router';
import { Report } from './Report';

export function ReportsOverlay(): JSX.Element {
  const handleClose = React.useContext(OverlayContext);
  return (
    <ProtectedAction action="execute" resource="/report">
      <ReportsView
        autoSelectSingle={false}
        resourceId={undefined}
        table={undefined}
        onClose={handleClose}
      />
    </ProtectedAction>
  );
}

const fetchAttachmentSettings = async (): Promise<true> =>
  attachmentSettingsPromise.then(f.true);

export type ReportEntry = {
  readonly appResource: SerializedResource<SpAppResource>;
  readonly report: SerializedResource<SpReport> | undefined;
  readonly query: SerializedResource<SpQuery> | undefined;
};

export function ReportsView({
  // If resource ID is provided, table must be too
  table,
  resourceId,
  autoSelectSingle,
  onClose: handleClose,
}: {
  readonly table: SpecifyTable | undefined;
  readonly resourceId: number | undefined;
  readonly autoSelectSingle: boolean;
  readonly onClose: () => void;
}): JSX.Element | null {
  const [resources] = useAsyncState(
    React.useCallback(
      async () =>
        ajax<{
          readonly objects: RA<{
            readonly app_resource: SerializedRecord<SpAppResource>;
            readonly report: SerializedRecord<SpReport> | null;
            readonly query: SerializedRecord<SpQuery> | null;
          }>;
        }>(
          formatUrl(
            typeof table === 'object'
              ? `/report_runner/get_reports_by_tbl/${table.tableId}/`
              : '/report_runner/get_reports/',
            {
              domainFilter: 'false',
            }
          ),
          {
            headers: { Accept: 'application/json' },
          }
        ).then(({ data: { objects } }) =>
          split(
            objects.map<ReportEntry>((entry) => ({
              appResource: serializeResource(entry.app_resource),
              report: f.maybe(entry.report ?? undefined, serializeResource),
              query: f.maybe(entry.query ?? undefined, serializeResource),
            })),
            ({ appResource }) =>
              appResource.mimeType?.includes('report') === true
          )
        ),
      [table]
    ),
    true
  );

  const [selectedReport, setSelectedReport] = useLiveState(
    React.useCallback(
      () =>
        // Select the first one automatically
        autoSelectSingle &&
        Array.isArray(resources) &&
        resources.flat().length === 1
          ? resources.flat()[0]
          : undefined,
      [autoSelectSingle, resources]
    )
  );

  const [attachmentSettings = false] = useAsyncState(
    fetchAttachmentSettings,
    true
  );

  const [labels, reports] = resources ?? [[], []];

  return typeof resources === 'object' && attachmentSettings ? (
    typeof selectedReport === 'object' ? (
      <ErrorBoundary dismissible>
        <Report
          resource={selectedReport}
          resourceId={resourceId}
          table={table}
          onClose={handleClose}
        />
      </ErrorBoundary>
    ) : (
      <Dialog
        buttons={commonText.cancel()}
        className={{
          container: `${dialogClassNames.normalContainer} w-[min(44rem,90vw)]`,
          content: 'flex min-h-0 flex-col gap-4',
        }}
        header={reportsText.reports()}
        icon={icons.documentReport}
        onClose={handleClose}
      >
        <ReportList
          labels={labels}
          reports={reports}
          onClick={setSelectedReport}
        />
      </Dialog>
    )
  ) : null;
}

function ReportList({
  labels,
  reports,
  onClick: handleClick,
}: {
  readonly labels: RA<ReportEntry>;
  readonly reports: RA<ReportEntry>;
  readonly onClick: (resource: ReportEntry) => void;
}): JSX.Element {
  const [sortConfig, handleSort, applySortConfig] = useSortConfig(
    'listOfReports',
    'name'
  );
  const [search, setSearch] = React.useState('');
  const filter = search.trim().toLowerCase();
  const groups = [
    { title: reportsText.reports(), fallbackIcon: 'Reports', entries: reports },
    { title: reportsText.labels(), fallbackIcon: 'Labels', entries: labels },
  ];
  const resources = groups.flatMap(({ title, fallbackIcon, entries }) =>
    applySortConfig(
      entries.filter(({ appResource }) =>
        appResource.name.toLowerCase().includes(filter)
      ),
      ({ appResource }) => appResource[sortConfig.sortField]
    ).map((entry) => ({ title, fallbackIcon, entry }))
  );
  const columns = [
    { field: 'name', label: getField(tables.SpReport, 'name').label },
    {
      field: 'timestampCreated',
      label: commonText.createdDate(),
      className: 'w-28',
    },
    {
      label: getField(tables.SpReport, 'specifyUser').label,
      className: 'w-32',
    },
  ] as const;

  return (
    <ResourceListTable
      actionsClassName="w-10"
      columns={columns}
      empty={resources.length === 0}
      search={{
        label: commonText.searchFor({ resource: reportsText.reports() }),
        value: search,
        onChange: setSearch,
      }}
      sortConfig={sortConfig}
      tableClassName="min-w-[25rem]"
      onSort={handleSort}
    >
      {resources.map(({ title, fallbackIcon, entry }, index) => (
        <React.Fragment key={entry.appResource.id}>
          {(index === 0 ||
            resources[index - 1].fallbackIcon !== fallbackIcon) && (
            <tr>
              <th
                className="border-b border-gray-200 bg-gray-100 px-2 py-1.5 text-left font-semibold dark:border-neutral-700 dark:bg-neutral-800"
                colSpan={columns.length + 1}
              >
                {title}
              </th>
            </tr>
          )}
          <tr>
            <td className={resourceListClassNames.cell}>
              <Button.LikeLink
                className={resourceListClassNames.nameLink}
                title={localized(entry.appResource.description) ?? undefined}
                onClick={(): void => handleClick(entry)}
              >
                <ResourceListName
                  name={entry.appResource.name}
                  tableName={entry.query?.contextName ?? fallbackIcon}
                />
              </Button.LikeLink>
            </td>
            <td className={resourceListClassNames.date}>
              <DateElement compact date={entry.appResource.timestampCreated} />
            </td>
            <td className={`${resourceListClassNames.cell} break-words`}>
              <ReadOnlyContext.Provider value>
                <FormattedResourceUrl
                  resourceUrl={entry.appResource.specifyUser}
                />
              </ReadOnlyContext.Provider>
            </td>
            <td className={resourceListClassNames.actions}>
              <Link.Icon
                aria-label={commonText.edit()}
                className={`${resourceListClassNames.action} print:hidden`}
                href={`/specify/resources/app-resource/${entry.appResource.id}/`}
                icon="pencil"
                title={commonText.edit()}
              />
            </td>
          </tr>
        </React.Fragment>
      ))}
    </ResourceListTable>
  );
}
