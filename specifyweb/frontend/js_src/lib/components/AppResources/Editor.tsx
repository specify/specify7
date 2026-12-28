import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';
import { useNavigate } from 'react-router-dom';
import { commonText } from '../../localization/common';

import { useErrorContext } from '../../hooks/useErrorContext';
import { useLiveState } from '../../hooks/useLiveState';
import { useTriggerState } from '../../hooks/useTriggerState';
import { formsText } from '../../localization/forms';
import { userText } from '../../localization/user';
import { localityText } from '../../localization/locality';
import { getAppResourceUrl } from '../../utils/ajax/helpers';
import { f } from '../../utils/functools';
import { defined } from '../../utils/types';
import { getUniqueName } from '../../utils/uniquifyName';
import { Button } from '../Atoms/Button';
import { Form, Select } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import { LoadingContext, ReadOnlyContext } from '../Core/Contexts';
import { toResource, toTable } from '../DataModel/helpers';
import type { SerializedResource } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { createResource } from '../DataModel/resource';
import {
  deserializeResource,
  serializeResource,
} from '../DataModel/serializers';
import type {
  SpAppResource,
  SpAppResourceData,
  SpViewSetObj as SpViewSetObject,
} from '../DataModel/types';
import { useResourceView } from '../Forms/BaseResourceView';
import { SaveButton } from '../Forms/Save';
import { AppTitle } from '../Molecules/AppTitle';
import { Dialog } from '../Molecules/Dialog';
import { userInformation } from '../InitialContext/userInformation';
import { PermissionError } from '../Permissions/PermissionDenied';
import { hasPermission, hasToolPermission } from '../Permissions/helpers';
import { isOverlay, OverlayContext } from '../Router/Router';
import { clearUrlCache } from '../RouterCommands/CacheBuster';
import { isXmlSubType } from './Create';
import {
  AppResourceDownload,
  AppResourceEditButton,
  appResourceIcon,
  AppResourceLoad,
} from './EditorComponents';
import {
  getAppResourceType,
  getResourceType,
  isPublishingResource,
} from './filtersHelpers';
import { useAppResourceData } from './hooks';
import { AppResourcesTab, useEditorTabs } from './Tabs';
import type { SaveConfirmation } from './TabDefinitions';
import { getScope } from './tree';
import type { ScopedAppResourceDir } from './types';
import { appResourceSubTypes } from './types';
import { replaceViewsetNameInXml } from './xmlUtils';

export const AppResourceContext = React.createContext<
  SpecifyResource<SpAppResource>
>(undefined!);

const syncViewsetNameInXml = (
  data: string | null | undefined,
  appResource: SpecifyResource<SpAppResource | SpViewSetObject>
): string => {
  const viewSet = toTable(appResource, 'SpViewSetObj');
  const name = viewSet?.get('name');
  if (typeof data !== 'string') return data ?? '';
  if (typeof name !== 'string' || name.length === 0) return data;
  return replaceViewsetNameInXml(data, name);
};

function AppResourceEditorImpl({
  resource,
  directory,
  initialData,
  onSaved: handleSaved,
  onClone: handleClone,
  onDeleted: handleDeleted,
  children,
}: {
  readonly resource:
    | SerializedResource<SpAppResource>
    | SerializedResource<SpViewSetObject>;
  readonly directory: ScopedAppResourceDir;
  readonly initialData: string | undefined;
  readonly onDeleted: (() => void) | undefined;
  readonly onClone:
    | ((
        resource:
          | SerializedResource<SpAppResource>
          | SerializedResource<SpViewSetObject>,
        initialData: number | undefined
      ) => void)
    | undefined;
  readonly onSaved: (
    resource:
      | SerializedResource<SpAppResource>
      | SerializedResource<SpViewSetObject>,
    directory: ScopedAppResourceDir
  ) => void;
  readonly children: (renderProps: {
    readonly headerString: LocalizedString;
    readonly headerJsx: JSX.Element;
    readonly headerButtons: JSX.Element;
    readonly form: JSX.Element;
    readonly footer: JSX.Element | undefined;
  }) => JSX.Element;
}): JSX.Element | null {
  const navigate = useNavigate();
  const appResource = React.useMemo(
    () => deserializeResource(resource as SerializedResource<SpAppResource>),
    [resource]
  );
  useErrorContext('appResource', resource);

  const {
    resourceData: [resourceData, setResourceData],
    isChanged,
  } = useAppResourceData(resource, initialData);
  useErrorContext('resourceData', resourceData);

  const [formElement, setForm] = React.useState<HTMLFormElement | null>(null);
  const isReadOnly =
    React.useContext(ReadOnlyContext) ||
    !hasToolPermission(
      'resources',
      appResource.isNew() ? 'create' : 'update'
    ) ||
    (appResource.get('name') === 'GlobalPreferences' &&
      !hasPermission('/preferences/global', 'update'));

  const loading = React.useContext(LoadingContext);

  const [isFullScreen, setIsFullScreen] = React.useState(false);
  const syncData = React.useCallback(() => {
    const getData = lastDataRef.current;
    if (typeof getData === 'function')
      setResourceData((resourceData) => {
        const data = getData();
        return data === undefined
          ? resourceData
          : {
              ...defined(resourceData, 'App Resource Data is not defined'),
              data,
            };
      });
  }, [setResourceData]);
  const handleChangeFullScreen = React.useCallback(
    (value: boolean) => {
      setIsFullScreen(value);
      syncData();
    },
    [syncData]
  );

  const { title, formatted, form } = useResourceView({
    isLoading: false,
    isSubForm: false,
    mode: 'edit',
    resource: appResource,
  });
  const isInOverlay = isOverlay(React.useContext(OverlayContext));

  const tabs = useEditorTabs(resource);
  // Return to first tab on resource type change
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const [tabIndex, setTab] = useLiveState(React.useCallback(() => 0, [tabs]));
  const tab = Math.min(tabIndex, tabs.length - 1);
  const handleChangeTab = React.useCallback(
    (index: number) => {
      setTab(index);
      syncData();
    },
    [syncData, setTab]
  );
  const isEditingForm =
    typeof toResource(resource, 'SpViewSetObj') === 'object';
  // When editing a form, don't render the page inside of <form> to avoid #3357
  const renderInForm =
    !isEditingForm &&
    appResource.get('mimeType') !== 'application/vnd.specify.dwca+xml';

  const headerButtons = (
    <div className="ml-auto flex flex-wrap items-center gap-2">
      {tabs.length > 1 && (
        <div className="flex">
          <Select
            aria-label={commonText.select()}
            className="py-2"
            value={tab}
            onValueChange={(index): void =>
              handleChangeTab(f.parseInt(index) ?? 0)
            }
          >
            {tabs.map(({ label }, index) => (
              <option key={index} value={index}>
                {label}
              </option>
            ))}
          </Select>
        </div>
      )}
      {!isInOverlay && (
        <Button.Info
          aria-label={localityText.toggleFullScreen()}
          aria-pressed={isFullScreen}
          title={localityText.toggleFullScreen()}
          onClick={(): void => handleChangeFullScreen(!isFullScreen)}
        >
          {isFullScreen ? icons.arrowsCollapse : icons.arrowsExpand}
        </Button.Info>
      )}
      {typeof resourceData === 'object' && (
        <AppResourceLoad
          onLoaded={(data: string, mimeType: string): void => {
            setResourceData({
              ...resourceData,
              data,
            });
            const resource = toTable(appResource, 'SpAppResource');
            if (typeof resource === 'object' && mimeType !== '') {
              const currentType = resource.get('mimeType') ?? '';
              // Don't widen the type unnecessarily
              if (isXmlSubType(mimeType, currentType)) return;
              resource?.set('mimeType', mimeType);
            }
          }}
        />
      )}
      <AppResourceDownload
        data={resourceData?.data ?? ''}
        resource={resource}
      />
    </div>
  );

  const [lastData, setLastData] = useTriggerState<
    string | (() => string | null | undefined) | null
  >(resourceData?.data ?? null);
  const lastDataRef = React.useRef(lastData);
  lastDataRef.current = lastData;
  const possiblyChanged = typeof lastData === 'function';
  const [cleanup, setCleanup] = React.useState<
    (() => Promise<void>) | undefined
  >(undefined);
  const handleSetCleanup = React.useCallback(
    (callback: (() => Promise<void>) | undefined) => setCleanup(() => callback),
    []
  );
  const [saveConfirmation, setSaveConfirmation] = React.useState<
    SaveConfirmation | undefined
  >(undefined);
  const [showSaveConfirmation, setShowSaveConfirmation] = React.useState(false);
  const saveConfirmationResolver = React.useRef<
    ((confirmed: boolean) => void) | undefined
  >(undefined);
  const handleBeforeSaving = React.useCallback(async (): Promise<boolean> => {
    if (saveConfirmation === undefined) return true;
    if (saveConfirmationResolver.current !== undefined) return false;
    return new Promise<boolean>((resolve) => {
      saveConfirmationResolver.current = resolve;
      setShowSaveConfirmation(true);
    });
  }, [saveConfirmation]);
  const resolveSaveConfirmation = React.useCallback(
    (confirmed: boolean): void => {
      setShowSaveConfirmation(false);
      saveConfirmationResolver.current?.(confirmed);
      saveConfirmationResolver.current = undefined;
    },
    []
  );
  React.useEffect(() => {
    if (
      saveConfirmation === undefined &&
      saveConfirmationResolver.current !== undefined
    )
      resolveSaveConfirmation(false);
  }, [resolveSaveConfirmation, saveConfirmation]);

  if (resourceData === undefined) return null;

  const footer = (
    <>
      {
        // handleClone is undefined when the editor is used in a dialog, so don't show the close button in that case
        handleClone === undefined ? undefined : (
          <Button.Secondary
            onClick={(): void =>
              navigate('/specify/resources/', { replace: true })
            }
          >
            {commonText.close()}
          </Button.Secondary>
        )
      }
      <span className="-ml-2 flex-1" />
      {formElement !== null &&
      hasToolPermission(
        'resources',
        appResource.isNew() ? 'create' : 'update'
      ) ? (
        <SaveButton
          form={formElement}
          resource={appResource}
          saveRequired={isChanged || possiblyChanged}
          onBeforeSaving={handleBeforeSaving}
          onAdd={
            hasToolPermission('resources', 'create') &&
            typeof handleClone === 'function'
              ? ([newResource]): void => {
                  const resource = serializeResource(newResource);
                  const isClone = typeof resource.spAppResourceDir === 'string';
                  handleClone(
                    {
                      ...resource,
                      name:
                        resource.name.length > 0
                          ? getUniqueName(resource.name, [resource.name])
                          : formsText.newResourceTitle({
                              tableName: appResource.specifyTable.label,
                            }),
                    },
                    isClone ? resourceData.id : undefined
                  );
                }
              : undefined
          }
          onSaving={async (unsetUnloadProtect): Promise<false> => {
            const savePromise = (
              typeof directory.id === 'number'
                ? Promise.resolve(directory)
                : createResource('SpAppResourceDir', directory)
            ).then(async (resourceDirectory) => {
              unsetUnloadProtect();

              if (appResource.isNew())
                appResource.set(
                  'spAppResourceDir',
                  resourceDirectory.resource_uri
                );

              const subType = f.maybe(
                toResource(serializeResource(appResource), 'SpAppResource'),
                getAppResourceType
              );
              // Set a mime type if it's not set yet
              if (typeof subType === 'string') {
                const type = appResourceSubTypes[subType];
                if (typeof type.name === 'string')
                  appResource.set(
                    'mimeType',
                    type.mimeType ?? appResource.get('mimeType')
                  );
              }

              await appResource.save();
              const resource = serializeResource(appResource);

              const data =
                typeof lastDataRef.current === 'function'
                  ? lastDataRef.current()
                  : lastDataRef.current;
              const syncedData = syncViewsetNameInXml(
                data === undefined ? resourceData.data : data,
                appResource
              );
              const appResourceData = deserializeResource({
                ...resourceData,
                data: syncedData,
                spAppResource:
                  toTable(appResource, 'SpAppResource')?.get('resource_uri') ??
                  null,
                spViewSetObj:
                  toTable(appResource, 'SpViewSetObj')?.get('resource_uri') ??
                  null,
              });
              await appResourceData.save();
              if (appResource.specifyTable.name === 'SpAppResource')
                await clearUrlCache(getAppResourceUrl(appResource.get('name')));
              await cleanup?.();

              setResourceData(
                serializeResource(
                  appResourceData
                ) as SerializedResource<SpAppResourceData>
              );

              handleSaved(resource, {
                ...resourceDirectory,
                scope: getScope(resourceDirectory),
              });
            });
            // SaveButton reports rejections after awaiting this same promise.
            loading(savePromise.catch(() => undefined));
            await savePromise;

            return false;
          }}
        />
      ) : undefined}
      {showSaveConfirmation && saveConfirmation !== undefined && (
        <Dialog
          buttons={
            <>
              <Button.Save onClick={(): void => resolveSaveConfirmation(true)}>
                {commonText.save()}
              </Button.Save>
              <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
            </>
          }
          header={saveConfirmation.header}
          onClose={(): void => resolveSaveConfirmation(false)}
        >
          {saveConfirmation.message}
        </Dialog>
      )}
    </>
  );

  const content = (
    <ReadOnlyContext.Provider value={isReadOnly}>
      <AppResourceContext.Provider value={appResource}>
        <AppResourcesTab
          appResource={appResource}
          data={resourceData.data}
          directory={directory}
          footer={footer}
          headerButtons={headerButtons}
          isFullScreen={[isFullScreen, handleChangeFullScreen]}
          label={formatted}
          resource={resource}
          tab={tabs[tab].component}
          onChange={(data): void => {
            if (typeof data === 'function') setLastData(() => data);
            else setResourceData({ ...resourceData, data });
          }}
          onSwitchToXmlEditor={(): void => handleChangeTab(1)}
          onSetCleanup={handleSetCleanup}
          onSetSaveConfirmation={setSaveConfirmation}
        />
      </AppResourceContext.Provider>
    </ReadOnlyContext.Provider>
  );

  return children({
    headerString: formatted,
    headerJsx: (
      <div className="flex min-w-0 max-w-full items-center gap-2">
        <div className="hidden md:block">
          {appResourceIcon(getResourceType(resource))}
        </div>
        <div className="flex min-w-0 items-center gap-1">
          <h3 className="truncate text-lg font-semibold" title={formatted}>
            {formatted}
          </h3>
          <AppResourceEditButton
            appResource={appResource}
            readOnly={isReadOnly}
            title={title}
            onDeleted={handleDeleted}
          >
            {form()}
          </AppResourceEditButton>
        </div>
        <AppTitle title={formatted} />
      </div>
    ),
    headerButtons,
    form: renderInForm ? (
      <Form
        className="min-h-0 min-w-0 flex-1 !gap-2 overflow-auto"
        forwardRef={setForm}
      >
        {content}
      </Form>
    ) : (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-auto">
        {/* A blank form just for the <SaveButton< component */}
        <Form className="contents" forwardRef={setForm} />
        {content}
      </div>
    ),
    footer: isFullScreen ? undefined : footer,
  });
}

export function AppResourceEditor(
  props: Parameters<typeof AppResourceEditorImpl>[0]
): JSX.Element | null {
  return !userInformation.isadmin && isPublishingResource(props.resource) ? (
    <PermissionError
      error={
        <p>
          {userText.permissionDeniedDescription()} {userText.institutionAdmin()}
        </p>
      }
      onClose={undefined}
    />
  ) : (
    <AppResourceEditorImpl {...props} />
  );
}
