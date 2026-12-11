import React from 'react';
import { useNavigate } from 'react-router-dom';

import { useAsyncState } from '../../hooks/useAsyncState';
import { useBooleanState } from '../../hooks/useBooleanState';
import { useId } from '../../hooks/useId';
import { commonText } from '../../localization/common';
import { headerText } from '../../localization/header';
import { queryText } from '../../localization/query';
import { ajax } from '../../utils/ajax';
import { formData } from '../../utils/ajax/helpers';
import { f } from '../../utils/functools';
import { Button } from '../Atoms/Button';
import { DataEntry } from '../Atoms/DataEntry';
import { Form, Input } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import { Submit } from '../Atoms/Submit';
import { LoadingContext } from '../Core/Contexts';
import { getField } from '../DataModel/helpers';
import type { SerializedResource } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { idFromUrl } from '../DataModel/resource';
import { deserializeResource } from '../DataModel/serializers';
import { tables } from '../DataModel/tables';
import type { SpQuery, SpReport } from '../DataModel/types';
import { error } from '../Errors/assert';
import { ReadOnlyFieldContext } from '../FormFields';
import { ResourceView } from '../Forms/ResourceView';
import { userInformation } from '../InitialContext/userInformation';
import { AutoGrowTextArea } from '../Molecules/AutoGrowTextArea';
import { Dialog, dialogClassNames } from '../Molecules/Dialog';
import { downloadFile } from '../Molecules/FilePicker';
import { hasPermission } from '../Permissions/helpers';
import { QuerySharingActions } from './Share';
import { useQueryRefresh, type QueryRefreshEvent } from './useQueryRefresh';

export function QueryEditButton({
  className,
  queryResource,
  onRefresh,
  onOpenChange,
  savedDefinition,
}: {
  readonly className?: string;
  readonly queryResource: SpecifyResource<SpQuery>;
  readonly onRefresh: (minimumVersion?: number) => void;
  readonly savedDefinition?: SerializedResource<SpQuery>;
  readonly onOpenChange?: (isOpen: boolean) => void;
}): JSX.Element {
  const [isOpen, handleOpen, handleClose] = useBooleanState();
  const isOwner =
    idFromUrl(queryResource.get('specifyUser')) === userInformation.id;
  const open = (): void => {
    onOpenChange?.(true);
    handleOpen();
  };
  const dialogProps = {
    queryResource,
    isOwner,
    onClose: (): void => {
      handleClose();
      onOpenChange?.(false);
    },
    onVersionChange: onRefresh,
  };
  return (
    <>
      {isOwner ? (
        <DataEntry.Edit
          {...(className === undefined ? {} : { className })}
          onClick={open}
        />
      ) : (
        <Button.Icon
          aria-label={queryText.queryActions()}
          icon="eye"
          title={queryText.queryActions()}
          onClick={open}
        />
      )}
      {isOpen &&
        (savedDefinition === undefined || !isOwner ? (
          <EditQueryDialog {...dialogProps} />
        ) : (
          <BuilderMetadataDialog
            key={queryResource.cid}
            {...dialogProps}
            savedDefinition={savedDefinition}
          />
        ))}
    </>
  );
}

type QueryDialogProps = {
  readonly isOwner: boolean;
  readonly queryResource: SpecifyResource<SpQuery>;
  readonly onClose: () => void;
  readonly onVersionChange: (minimumVersion?: number) => void;
};

function BuilderMetadataDialog({
  savedDefinition,
  ...props
}: QueryDialogProps & {
  readonly savedDefinition: SerializedResource<SpQuery>;
}): JSX.Element {
  const [draft] = React.useState(() => deserializeResource(savedDefinition));
  const { conflictDialog } = useQueryRefresh(
    draft,
    undefined,
    undefined,
    props.queryResource
  );
  return (
    <>
      <EditQueryDialog
        {...props}
        formResource={draft}
        onSaved={(): void => {
          props.onClose();
          props.onVersionChange();
        }}
      />
      {conflictDialog}
    </>
  );
}

function EditQueryDialog({
  isOwner,
  queryResource,
  formResource = queryResource,
  onClose: handleClose,
  onVersionChange,
  onSaved = () => globalThis.location.reload(),
}: QueryDialogProps & {
  readonly formResource?: SpecifyResource<SpQuery>;
  readonly onSaved?: () => void;
}): JSX.Element {
  const [state, setState] = React.useState<
    'default' | 'dwcaExport' | 'labelExport' | 'report' | 'reportExport'
  >('default');
  const originalName = React.useRef(formResource.get('name'));
  const originalSpecifyUser = React.useRef(formResource.get('specifyUser'));
  const originalRemarks = React.useRef(formResource.get('remarks'));
  React.useEffect(() => {
    const handleRefresh = ({
      baseline,
      server,
      resolutions,
    }: QueryRefreshEvent): void => {
      // Rebase the cancel snapshot without retaining edits made in this dialog.
      if (
        originalName.current === baseline.name ||
        resolutions.name === 'server'
      )
        originalName.current = server.name;
      if (
        originalRemarks.current === baseline.remarks ||
        resolutions.remarks === 'server'
      )
        originalRemarks.current = server.remarks;
      if (
        originalSpecifyUser.current === baseline.specifyUser ||
        resolutions.specifyUser === 'server'
      )
        originalSpecifyUser.current = server.specifyUser;
    };
    formResource.on('query:refreshed', handleRefresh);
    return (): void => {
      formResource.off('query:refreshed', handleRefresh);
    };
  }, [formResource]);
  const handleDialogClose = React.useCallback((): void => {
    formResource.set('name', originalName.current, { silent: true });
    formResource.set('remarks', originalRemarks.current, { silent: true });
    if (formResource.get('specifyUser') !== originalSpecifyUser.current)
      formResource.set('specifyUser', originalSpecifyUser.current);
    handleClose();
  }, [handleClose, formResource]);

  const loading = React.useContext(LoadingContext);
  const exportButton = (
    <Button.Success
      onClick={(): void => {
        loading(
          downloadFile(
            `${formResource.get('name')}.json`,
            JSON.stringify(formResource.toJSON(), null, '\t')
          )
        );
      }}
    >
      {isOwner ? commonText.export() : queryText.exportQueryJson()}
    </Button.Success>
  );
  const actions = queryResource.isNew() ? undefined : (
    <div className="flex flex-col">
      {isOwner && <p>{commonText.actions()}</p>}
      {isOwner &&
        idFromUrl(formResource.get('specifyUser')) === userInformation.id &&
        queryResource.id !== undefined && (
          <QuerySharingActions
            queryId={queryResource.id}
            onVersionChange={onVersionChange}
          />
        )}
      <Button.LikeLink onClick={(): void => setState('dwcaExport')}>
        {queryText.exportQueryForDwca()}
      </Button.LikeLink>
      {hasPermission('/report', 'execute') && (
        <>
          <Button.LikeLink onClick={(): void => setState('reportExport')}>
            {queryText.exportQueryAsReport()}
          </Button.LikeLink>
          <Button.LikeLink onClick={(): void => setState('labelExport')}>
            {queryText.exportQueryAsLabel()}
          </Button.LikeLink>
        </>
      )}
    </div>
  );
  return state === 'default' ? (
    isOwner ? (
      <ReadOnlyFieldContext.Provider
        value={
          formResource.isNew()
            ? undefined
            : getField(tables.SpQuery, 'specifyUser')
        }
      >
        <ResourceView
          dialog="modal"
          extraButtons={
            <>
              <span className="-ml-2 flex-1" />
              {exportButton}
            </>
          }
          isDependent={false}
          isSubForm={false}
          resource={formResource}
          onAdd={undefined}
          onClose={handleDialogClose}
          onDeleted={handleDialogClose}
          onSaving={() => {
            if (
              !formResource.isNew() &&
              formResource.get('specifyUser') !== originalSpecifyUser.current
            )
              formResource.set('specifyUser', originalSpecifyUser.current);
          }}
          onSaved={onSaved}
        >
          {actions}
        </ResourceView>
      </ReadOnlyFieldContext.Provider>
    ) : (
      <Dialog
        buttons={
          <>
            <Button.DialogClose>{commonText.close()}</Button.DialogClose>
            {exportButton}
          </>
        }
        header={queryText.queryActions()}
        icon={icons.documentSearch}
        onClose={handleDialogClose}
        icon="eye"
      >
        {actions}
      </Dialog>
    )
  ) : state === 'dwcaExport' ? (
    <DwcaQueryExport
      queryResource={queryResource}
      onClose={handleDialogClose}
    />
  ) : state === 'reportExport' || state === 'labelExport' ? (
    <QueryExport
      asLabel={state === 'labelExport'}
      queryResource={queryResource}
      onClose={handleDialogClose}
    />
  ) : (
    error('Invalid state')
  );
}

function DwcaQueryExport({
  queryResource,
  onClose: handleClose,
}: {
  readonly queryResource: SpecifyResource<SpQuery>;
  readonly onClose: () => void;
}): JSX.Element | null {
  const [exported] = useAsyncState<string>(
    React.useCallback(
      async () =>
        ajax(`/export/extract_query/${queryResource.id}/`, {
          headers: { Accept: 'text/plain' },
          errorMode: 'dismissible',
        }).then(({ data: xml }) => xml),
      [queryResource.id]
    ),
    true
  );

  return typeof exported === 'string' ? (
    <Dialog
      buttons={commonText.close()}
      className={{
        container: dialogClassNames.wideContainer,
      }}
      header={queryText.exportQueryForDwca()}
      onClose={handleClose}
    >
      <AutoGrowTextArea isReadOnly value={exported} />
    </Dialog>
  ) : null;
}

function QueryExport({
  queryResource,
  onClose: handleClose,
  asLabel,
}: {
  readonly queryResource: SpecifyResource<SpQuery>;
  readonly onClose: () => void;
  readonly asLabel: boolean;
}): JSX.Element {
  const id = useId('query-export');
  const [name, setName] = React.useState<string>('');
  const loading = React.useContext(LoadingContext);

  const navigate = useNavigate();
  return (
    <Dialog
      buttons={
        <>
          <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
          <Submit.Info form={id('form')}>{commonText.create()}</Submit.Info>
        </>
      }
      header={asLabel ? headerText.createLabel() : headerText.createReport()}
      onClose={handleClose}
    >
      <Form
        id={id('form')}
        onSubmit={(): void =>
          loading(
            ajax<SerializedResource<SpReport>>('/report_runner/create/', {
              method: 'POST',
              body: formData({
                queryid: queryResource.id,
                mimetype: asLabel ? 'jrxml/label' : 'jrxml/report',
                name: name.trim(),
              }),
              headers: {
                Accept: 'application/json',
              },
              errorMode: 'dismissible',
            })
              .then(async ({ data: reportJson }) => {
                const report = new tables.SpReport.Resource(reportJson);
                return report.rgetPromise('appResource');
              })
              .then((appResource) =>
                navigate(`/specify/appresources/${appResource.id}/`)
              )
          )
        }
      >
        <Input.Text
          aria-label={
            asLabel ? headerText.labelName() : headerText.reportName()
          }
          maxLength={getMaxLength()}
          placeholder={
            asLabel ? headerText.labelName() : headerText.reportName()
          }
          required
          title={asLabel ? headerText.labelName() : headerText.reportName()}
          value={name}
          onValueChange={(value): void => setName(value)}
        />
      </Form>
    </Dialog>
  );
}

const getMaxLength = (): number | undefined =>
  f.min(
    getField(tables.SpAppResource, 'name').length,
    getField(tables.SpReport, 'name').length
  );
