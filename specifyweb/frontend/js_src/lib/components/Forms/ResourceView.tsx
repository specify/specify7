import React from 'react';
import { useNavigate } from 'react-router-dom';
import type { LocalizedString } from 'typesafe-i18n';

import { useBooleanState } from '../../hooks/useBooleanState';
import { useIsModified } from '../../hooks/useIsModified';
import { useTriggerState } from '../../hooks/useTriggerState';
import { commonText } from '../../localization/common';
import { formsText } from '../../localization/forms';
import type { RA } from '../../utils/types';
import { Container } from '../Atoms';
import { Button } from '../Atoms/Button';
import { className } from '../Atoms/className';
import { DataEntry } from '../Atoms/DataEntry';
import { Link } from '../Atoms/Link';
import { ReadOnlyContext, SearchDialogContext } from '../Core/Contexts';
import type { AnySchema } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import type { Tables } from '../DataModel/types';
import { ErrorBoundary } from '../Errors/ErrorBoundary';
import { InFormEditorContext } from '../FormEditor/Context';
import { AppTitle } from '../Molecules/AppTitle';
import { Dialog, dialogClassNames } from '../Molecules/Dialog';
import { LinkedRecordsWrapped } from '../Molecules/LinkedRecords';
import { IsNotReadOnly } from '../Molecules/ResourceLink';
import { hasTablePermission } from '../Permissions/helpers';
import { userPreferences } from '../Preferences/userPreferences';
import { reportEvents } from '../Reports/events';
import { UnloadProtectDialog } from '../Router/UnloadProtect';
import type { ResourceViewProps } from './BaseResourceView';
import { useResourceView } from './BaseResourceView';
import { DeleteButtonWrapped } from './DeleteButton';
import { SaveButton } from './Save';
import { propsToFormMode } from './useViewDefinition';
import { DeleteBlockerProvider } from '../DeleteBlockers/Context';
import { useShowParentButton } from './useShowParentButton';

/**
 * There is special behavior required when creating one of these resources,
 * or some additional things need to be done after resource is created, or
 * resource clone operation needs to be handled in a special way.
 */
export const FORBID_ADDING = new Set<keyof Tables>([
  'TaxonTreeDef',
  'GeographyTreeDef',
  'StorageTreeDef',
  'GeologicTimePeriodTreeDef',
  'GeologicTimePeriodTreeDefItem',
  'TectonicUnitTreeDef',
  'LithoStratTreeDef',
  'Institution',
  'Division',
  'Discipline',
  'Collection',
  /*
   * SpecifyUser's should be created through the Security and Accounts tool.
   * To properly clone a user need to also clone their roles and policies too
   */
  'SpecifyUser',
  // See https://github.com/specify/specify7/issues/1754
  'Attachment',
]);

/**
 * Same as FORBID_ADDING, but only apply for query combo boxes
 */
export const RESTRICT_ADDING = new Set<keyof Tables>([
  ...FORBID_ADDING,
  // Preparations should be created though their own workflow (interactions dialog)
  'Gift',
  'Borrow',
  'Loan',
  'ExchangeIn',
  'ExchangeOut',
]);

/**
 * Same as FORBID_ADDING, but apply only to "Clone" and "Carry Forward"
 */
export const NO_CLONE = new Set<keyof Tables>([
  ...FORBID_ADDING,
  'CollectionObjectGroup',
  'CollectionObjectGroupJoin',
]);

/**
 * Make form read only if you don't have create/update permission
 */
export const augmentMode = (
  isReadOnly: boolean,
  isNew: boolean,
  tableName: keyof Tables | undefined
): boolean =>
  isReadOnly ||
  tableName === undefined ||
  !hasTablePermission(tableName, isNew ? 'create' : 'update');

// REFACTOR: split this into smaller components
export function ResourceView<SCHEMA extends AnySchema>({
  isLoading: initialLoading,
  resource,
  extraButtons,
  headerButtons,
  deletionMessage,
  dialog = false,
  onSaving: handleSaving,
  onClose: handleClose,
  onSaved: handleSaved = handleClose,
  onAdd: handleAdd,
  onDeleted: handleDeleted = handleClose,
  children,
  viewName,
  filterRow,
  title: titleOverride,
  onParentDeleted: handleParentDeleted,
  onParentSaved: handleParentSaved,
  /*
   * The presence of these attributes kind of breaks the abstraction, but they
   * are required to change the behaviour in certain ways:
   */
  isSubForm,
  isDependent,
  isCollapsed,
  preHeaderButtons,
  containerRef,
  subFormRef,
  isInRecordSet,
}: {
  readonly isLoading?: boolean;
  readonly resource: SpecifyResource<SCHEMA> | undefined;
  readonly viewName?: string;
  readonly filterRow?: ResourceViewProps<SCHEMA>['filterRow'];
  readonly headerButtons?: (
    specifyNetworkBadge: JSX.Element | undefined,
    showParentResourceButton: JSX.Element | undefined
  ) => JSX.Element;
  readonly extraButtons?: JSX.Element | undefined;
  readonly deletionMessage?: string | undefined;
  readonly dialog: 'modal' | 'nonModal' | false;
  readonly onSaving?: (unsetUnloadProtect: () => void) => false | void;
  readonly onSaved: (() => void) | undefined;
  readonly onAdd:
    | ((resources: RA<SpecifyResource<SCHEMA>>) => void)
    | undefined;
  readonly onDeleted: (() => void) | undefined;
  readonly onClose: () => void;
  readonly onParentDeleted?: () => void;
  readonly onParentSaved?: (parentResource: SpecifyResource<AnySchema>) => void;
  readonly children?: JSX.Element;
  readonly isSubForm: boolean;
  readonly isDependent: boolean;
  readonly title?:
    | LocalizedString
    | ((formatted: LocalizedString) => LocalizedString);
  readonly isCollapsed?: boolean;
  readonly preHeaderButtons?: JSX.Element | undefined;
  readonly containerRef?: React.RefObject<HTMLDivElement>;
  readonly subFormRef?: React.RefObject<HTMLDivElement> | undefined;
  readonly isInRecordSet?: boolean;
}): JSX.Element {
  const [isDeleted, setDeleted, setNotDeleted] = useBooleanState();
  // Remove isDeleted status when resource changes
  React.useEffect(setNotDeleted, [resource, setNotDeleted]);

  const [isLoading, setIsLoading] = useTriggerState(initialLoading);

  function handleDelete(): void {
    setDeleted();
    handleDeleted();
  }

  const isModified = useIsModified(resource);

  const [showUnloadProtect, setShowUnloadProtect] = React.useState(false);

  const [makeFormDialogsModal] = userPreferences.use(
    'form',
    'behavior',
    'makeFormDialogsModal'
  );

  const [showSubviewBorders] = userPreferences.use(
    'form',
    'ui',
    'showSubviewBorders'
  );
  const inheritedReadOnly = React.useContext(ReadOnlyContext);
  const isReadOnly = augmentMode(
    inheritedReadOnly,
    resource?.isNew() === true,
    resource?.specifyTable.name
  );
  const isInSearchDialog = React.useContext(SearchDialogContext);
  const isInFormEditor = React.useContext(InFormEditorContext);

  const {
    formElement,
    formPreferences,
    form,
    title,
    formatted,
    jsxFormatted,
    specifyNetworkBadge,
  } = useResourceView({
    filterRow,
    isLoading,
    isSubForm,
    mode: propsToFormMode(isReadOnly, isInSearchDialog),
    resource,
    viewName,
    containerRef,
  });

  const [openAsReadOnly] = userPreferences.use(
    'form',
    'behavior',
    'openAsReadOnly'
  );

  const hasOwnButton =
    !isDependent &&
    !isSubForm &&
    typeof resource === 'object' &&
    formElement !== null;

  const isNotReadOnlyContext = React.useContext(IsNotReadOnly);

  const [temporaryReadOnly, setTemporaryReadOnly] = useTriggerState(
    !isReadOnly &&
      openAsReadOnly &&
      hasOwnButton &&
      !resource.isNew() &&
      !isNotReadOnlyContext
  );

  const { showParentResourceButton, parentResourceForm } = useShowParentButton({
    resource: isSubForm ? undefined : resource,
    onLoading: setIsLoading,
    onDelete: handleDelete,
    onParentSaved: handleParentSaved,
    onParentDeleted: handleParentDeleted,
  });

  const navigate = useNavigate();
  if (isDeleted)
    return (
      <Dialog
        buttons={<Link.Info href="/specify/">{commonText.close()}</Link.Info>}
        header={formsText.resourceDeleted()}
        onClose={(): void => navigate('/specify/', { replace: true })}
      >
        {formsText.resourceDeletedDescription()}
      </Dialog>
    );

  const editRecord = (
    <Button.Secondary onClick={(): void => setTemporaryReadOnly(false)}>
      {commonText.edit()}
    </Button.Secondary>
  );

  const saveButtonElement =
    hasOwnButton &&
    (!isReadOnly ||
      (!inheritedReadOnly &&
        !resource.isNew() &&
        hasTablePermission(resource.specifyTable.name, 'create'))) ? (
      temporaryReadOnly ? (
        editRecord
      ) : (
        <SaveButton
          disabled={isReadOnly}
          form={formElement}
          isInRecordSet={isInRecordSet}
          resource={resource}
          onAdd={handleAdd}
          onSaved={(): void => {
            const printOnSave = userPreferences.get(
              'form',
              'preferences',
              'printOnSave'
            );
            if (printOnSave[resource.specifyTable.name] === true)
              reportEvents.trigger('createReport', resource);
            handleSaved();
          }}
          onSaving={handleSaving}
        />
      )
    ) : undefined;

  const showResourceReferenceButtons =
    !isDependent &&
    !isSubForm &&
    typeof resource === 'object' &&
    !resource.isNew() &&
    !isInFormEditor;

  const deleteButton =
    showResourceReferenceButtons &&
    !isReadOnly &&
    hasTablePermission(resource.specifyTable.name, 'delete') ? (
      <ErrorBoundary dismissible>
        <DeleteButtonWrapped
          deletionMessage={deletionMessage}
          resource={resource}
          onDeleted={handleDelete}
        />
      </ErrorBoundary>
    ) : undefined;

  const referencingRecordsButton =
    showResourceReferenceButtons &&
    hasTablePermission(resource.specifyTable.name, 'read') ? (
      <ErrorBoundary dismissible>
        <LinkedRecordsWrapped resource={resource} />
      </ErrorBoundary>
    ) : undefined;

  const hasNoData =
    !resource || (Array.isArray(resource) && resource.length === 0);

  const headerContent = (
    <>
      {specifyNetworkBadge}
      {formPreferences}
    </>
  );
  const customTitle =
    typeof titleOverride === 'function'
      ? titleOverride(formatted)
      : titleOverride;

  const formComponent = (
    <ReadOnlyContext.Provider value={isReadOnly || temporaryReadOnly}>
      {form(children, dialog === false ? 'overflow-y-auto' : undefined)}
    </ReadOnlyContext.Provider>
  );

  if (dialog === false) {
    const formattedChildren = (
      <>
        {formComponent}
        {typeof deleteButton === 'object' ||
        typeof saveButtonElement === 'object' ||
        typeof extraButtons === 'object' ? (
          <DataEntry.Footer>
            <DeleteBlockerProvider>
              <>
                {deleteButton}
                {referencingRecordsButton}
              </>
            </DeleteBlockerProvider>
            {extraButtons ?? <span className="-ml-2 md:flex-1" />}
            {saveButtonElement}
          </DataEntry.Footer>
        ) : undefined}
      </>
    );

    const headerComponents = headerButtons?.(
      headerContent,
      showParentResourceButton
    ) ?? (
      <>
        <span className="-ml-2 flex-1" />
        {showParentResourceButton}
        {headerContent}
      </>
    );

    if (isSubForm) {
      const subFormBody = (
        <div
          className={
            isCollapsed
              ? 'hidden'
              : hasNoData
                ? ''
                : showSubviewBorders
                  ? 'border border-gray-500 border-t-0 rounded-b p-1'
                  : 'p-1'
          }
        >
          {formattedChildren}
        </div>
      );
      return (
        <DataEntry.SubForm>
          <DataEntry.SubFormHeader>
            {preHeaderButtons}
            <DataEntry.SubFormTitle>
              {customTitle ?? jsxFormatted}
            </DataEntry.SubFormTitle>
            {headerComponents}
          </DataEntry.SubFormHeader>
          {/* Keep temporary scroll space outside the current attachment's border. */}
          {subFormRef === undefined ? (
            subFormBody
          ) : (
            <div ref={subFormRef}>{subFormBody}</div>
          )}
        </DataEntry.SubForm>
      );
    }

    return (
      <>
        <Container.FullGray>
          <Container.Center className="!w-auto">
            <DataEntry.Header>
              <AppTitle title={customTitle ?? formatted} />
              <DataEntry.Title>{customTitle ?? jsxFormatted}</DataEntry.Title>
              {headerComponents}
            </DataEntry.Header>
            {formattedChildren}
          </Container.Center>
        </Container.FullGray>
        {parentResourceForm}
      </>
    );
  }

  /*
   * Make record selector dialog occupy full height so that the record
   * navigation buttons don't jump around a lot as you navigate between
   * records
   */
  const isFullSize =
    dialog === 'modal' && typeof headerButtons === 'function' && !isSubForm;

  return (
    <Dialog
      buttons={
        isSubForm ? undefined : (
          <>
            <DeleteBlockerProvider>
              <>
                {deleteButton}
                {referencingRecordsButton}
              </>
            </DeleteBlockerProvider>
            {extraButtons ?? <span className="-ml-2 flex-1" />}
            {isModified && !isDependent ? (
              <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
            ) : (
              <Button.Info onClick={handleClose}>
                {commonText.close()}
              </Button.Info>
            )}
            {saveButtonElement}
          </>
        )
      }
      className={{
        container: `${dialogClassNames.normalContainer} ${
          isFullSize ? 'h-full w-full' : ''
        }`,
        content: `${className.formStyles} ${dialogClassNames.flexContent}`,
      }}
      dimensionsKey={viewName ?? resource?.specifyTable.view}
      header={customTitle ?? title}
      headerButtons={
        <>
          {headerButtons?.(headerContent, showParentResourceButton) ?? (
            <>
              <DataEntry.Visit resource={resource} />
              {showParentResourceButton}
              <span className="-ml-4 flex-1" />
              {headerContent}
            </>
          )}
        </>
      }
      icon="none"
      modal={dialog === 'modal' || makeFormDialogsModal}
      specialMode={isSubForm ? undefined : 'orangeBar'}
      onClose={(): void => {
        if (isModified) setShowUnloadProtect(true);
        else handleClose();
      }}
    >
      {formComponent}
      {showUnloadProtect && (
        <UnloadProtectDialog
          onCancel={(): void => setShowUnloadProtect(false)}
          onConfirm={handleClose}
        >
          {formsText.unsavedFormUnloadProtect()}
        </UnloadProtectDialog>
      )}
      {parentResourceForm}
    </Dialog>
  );
}
