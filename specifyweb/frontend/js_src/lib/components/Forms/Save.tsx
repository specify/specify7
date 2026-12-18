import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';

import { useUnloadProtect } from '../../hooks/navigation';
import { useBooleanState } from '../../hooks/useBooleanState';
import { useId } from '../../hooks/useId';
import { useIsModified } from '../../hooks/useIsModified';
import { commonText } from '../../localization/common';
import { formsText } from '../../localization/forms';
import { smoothScroll } from '../../utils/dom';
import { listen } from '../../utils/events';
import type { RA } from '../../utils/types';
import { filterArray } from '../../utils/types';
import { replaceKey } from '../../utils/utils';
import { appResourceSubTypes } from '../AppResources/types';
import { Button } from '../Atoms/Button';
import { className } from '../Atoms/className';
import { Submit } from '../Atoms/Submit';
import { LoadingContext } from '../Core/Contexts';
import type { AnySchema } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import type { BlockerWithResource } from '../DataModel/saveBlockers';
import {
  findUnclaimedBlocker,
  getAllBlockers,
  useAllSaveBlockers,
} from '../DataModel/saveBlockers';
import type { LiteralField, Relationship } from '../DataModel/specifyField';
import { error } from '../Errors/assert';
import { crash } from '../Errors/Crash';
import { errorHandledBy } from '../Errors/FormatError';
import { InFormEditorContext } from '../FormEditor/Context';
import { numberReplacements } from '../FormFields/renumbering';
import { tableValidForBulkClone } from '../FormMeta/CarryForward';
import { Dialog } from '../Molecules/Dialog';
import { hasTablePermission } from '../Permissions/helpers';
import { userPreferences } from '../Preferences/userPreferences';
import { generateMappingPathPreview } from '../WbPlanView/mappingPreview';
import { FormContext } from './BaseResourceView';
import { useBulkCarryForward } from './BulkCarryForward';
import { FORBID_ADDING, NO_CLONE } from './ResourceView';
export const saveFormUnloadProtect = formsText.unsavedFormUnloadProtect();

/*
 * REFACTOR: move this logic into ResourceView, so that <form> and button is
 *   defined in the same place
 * BUG: if required field is set as readonly in the form, it will prevent
 *   saving, but validation error won't be shown
 */
/**
 * A button to save a resource
 * Checks for save blockers and validation errors
 * Handles save conflicts
 */
export function SaveButton<SCHEMA extends AnySchema = AnySchema>({
  resource,
  form,
  label: saveLabel = commonText.save(),
  disabled = false,
  saveRequired: externalSaveRequired = false,
  filterBlockers,
  onBeforeSaving: handleBeforeSaving,
  onSaving: handleSaving,
  onSaved: handleSaved,
  onAdd: handleAdd,
  isInRecordSet,
}: {
  readonly resource: SpecifyResource<SCHEMA>;
  readonly form: HTMLFormElement;
  readonly label?: LocalizedString;
  readonly disabled?: boolean;
  /*
   * Can enable Save button even if no save is required (i.e., when there were
   * changes to fields that are not stored with the resource
   */
  readonly saveRequired?: boolean;
  // Returning false would cancel the save proces (allowing to trigger custom behaviour)
  readonly onSaving?: (
    unsetUnloadProtect: () => void
  ) => false | undefined | void | Promise<false | undefined | void>;
  readonly onBeforeSaving?: () => Promise<boolean>;
  readonly onSaved?: () => void;
  readonly onAdd?: (resources: RA<SpecifyResource<SCHEMA>>) => void;
  // Only display save blockers for a given field
  readonly filterBlockers?: LiteralField | Relationship;
  readonly isInRecordSet?: boolean;
}): JSX.Element {
  const id = useId('save-button');
  const isSubmittingRef = React.useRef(false);
  const saveRequired = useIsModified(resource);
  const unsetUnloadProtect = useUnloadProtect(
    saveRequired || externalSaveRequired,
    saveFormUnloadProtect
  );

  const blockers = useAllSaveBlockers(resource, filterBlockers);
  const saveBlocked = blockers.length > 0;

  const [isSaving, setIsSaving] = React.useState(false);
  const [shownBlocker, setShownBlocker] = React.useState<
    BlockerWithResource | undefined
  >(undefined);
  const [isSaveConflict, hasSaveConflict] = useBooleanState();
  const [renumber, setRenumber] = React.useState<{
    readonly changes: ReturnType<typeof numberReplacements>;
    readonly resolve: (confirmed: boolean) => void;
  }>();
  // Navigating away while the prompt is open cancels this save.
  React.useEffect(() => () => renumber?.resolve(false), [renumber, resource]);

  const [formId, setFormId] = React.useState(id('form'));
  React.useEffect(() => {
    if (form.id === '') form.id = id('form');
    setFormId(form.id);
  }, [form, id]);

  const loading = React.useContext(LoadingContext);
  const [_, setFormContext] = React.useContext(FormContext);

  const {
    showClone,
    showCarry,
    showBulkCarryCount,
    showBulkCarryRange,
    showAdd,
  } = useEnabledButtons(resource);

  const canCreate = hasTablePermission(resource.specifyTable.name, 'create');
  const canUpdate = hasTablePermission(resource.specifyTable.name, 'update');
  const canSave = resource.isNew() ? canCreate : canUpdate;

  const isInFormEditor = React.useContext(InFormEditorContext);

  const isSaveDisabled =
    disabled ||
    isInFormEditor ||
    isSaving ||
    !canSave ||
    (!saveRequired &&
      !externalSaveRequired &&
      /*
       * Don't disable the button if saveBlocked, so that clicking the
       * button would make browser focus the invalid field
       */
      !saveBlocked &&
      /*
       * Enable the button for new resources, even if there are no
       * unsaved changes so that empty resources can be saved. If that
       * is not desirable, remove the following line
       */
      !resource.isNew());

  async function validationBlocked(): Promise<boolean> {
    let pending: Promise<unknown> | undefined;
    do {
      pending = resource.businessRuleManager?.pendingPromise;
      await pending;
    } while (resource.businessRuleManager?.pendingPromise !== pending);
    const currentBlockers = resource.noBusinessRules
      ? []
      : getAllBlockers(resource, filterBlockers);
    if (currentBlockers.length === 0) return false;
    const blocker = findUnclaimedBlocker(currentBlockers);
    if (blocker !== undefined) {
      console.error(
        'Unclaimed blocker discovered (is not handled by any react component)',
        { blocker, resource }
      );
      setShownBlocker(blocker);
    }
    return true;
  }

  async function handleSubmit(): Promise<void> {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    let saveStarted = false;
    try {
      if (typeof setFormContext === 'function')
        setFormContext((formContext) =>
          replaceKey(formContext, 'triedToSubmit', true)
        );

      if (await validationBlocked()) return;

      // Confirm before entering the loading state so the prompt remains interactive.
      const changes = numberReplacements(resource);
      if (changes.length > 0) {
        const confirmed = await new Promise<boolean>((resolve) =>
          setRenumber({ changes, resolve })
        );
        setRenumber(undefined);
        if (!confirmed) return;
      }
      if ((await handleBeforeSaving?.()) === false) return;
      if (await validationBlocked()) return;

      /*
       * Save process is canceled if false was returned. This also allows to
       * implement custom save behavior
       */
      if ((await handleSaving?.(unsetUnloadProtect)) === false) return;
      if (await validationBlocked()) return;

      const savePromise = resource
        .save({ onSaveConflict: hasSaveConflict })
        .catch((error_) =>
          // FEATURE: if form save fails, should make the error message dismissible (if safe)
          Object.getOwnPropertyDescriptor(error_ ?? {}, errorHandledBy)
            ?.value === hasSaveConflict
            ? undefined
            : error(error_)
        )
        .then(handleSaved)
        .finally(() => {
          unsetUnloadProtect();
          setIsSaving(false);
          isSubmittingRef.current = false;
        });
      saveStarted = true;
      setIsSaving(true);
      loading(savePromise);
    } catch (error_) {
      crash(error_ instanceof Error ? error_ : new Error(String(error_)));
    } finally {
      if (!saveStarted) isSubmittingRef.current = false;
    }
  }

  const handleSubmitRef = React.useRef(handleSubmit);
  handleSubmitRef.current = handleSubmit;

  React.useEffect(
    () =>
      listen(form, 'submit', (event) => {
        event.preventDefault();
        event.stopPropagation();
        void handleSubmitRef.current();
      }),
    [loading, form]
  );

  const ButtonComponent = saveBlocked ? Button.Danger : Button.Save;
  const SubmitComponent = saveBlocked ? Submit.Danger : Submit.Save;

  const {
    BulkCarryForward,
    dialogs: BulkCarryForwardDialogs,
    handleBulkCarryForward,
  } = useBulkCarryForward({ resource, showBulkCarryCount, showBulkCarryRange });

  // Don't allow cloning the resource if it changed
  const isChanged = saveRequired || externalSaveRequired;

  const copyButton = (
    label: LocalizedString,
    description: LocalizedString,
    disabled: boolean,
    handleClick: () => Promise<RA<SpecifyResource<SCHEMA>> | undefined>
  ): JSX.Element => (
    <ButtonComponent
      className={saveBlocked ? '!cursor-not-allowed' : undefined}
      disabled={disabled || resource.isNew() || isChanged || isSaving}
      title={description}
      onClick={(): void => {
        // Scroll to the top of the form on clone
        smoothScroll(form, 0);
        loading(
          handleClick().then((resources) =>
            resources !== undefined && handleAdd
              ? handleAdd(resources)
              : undefined
          )
        );
      }}
    >
      {label}
    </ButtonComponent>
  );

  const carryForwardResources =
    (showBulkCarryCount || showBulkCarryRange) &&
    handleBulkCarryForward !== undefined
      ? handleBulkCarryForward
      : async (): Promise<RA<SpecifyResource<SCHEMA>>> => [
          await resource.clone(false),
        ];
  const carryForward =
    typeof handleAdd === 'function' &&
    canCreate &&
    showCarry &&
    !resource.isNew() &&
    !isChanged &&
    !isSaving
      ? (): void => {
          smoothScroll(form, 0);
          loading(
            carryForwardResources().then((resources) =>
              resources !== undefined ? handleAdd(resources) : undefined
            )
          );
        }
      : undefined;
  const clone =
    typeof handleAdd === 'function' &&
    canCreate &&
    showClone &&
    !resource.isNew() &&
    !isChanged &&
    !isSaving
      ? (): void => {
          smoothScroll(form, 0);
          loading(
            resource.clone(true).then((resources) => handleAdd([resources]))
          );
        }
      : undefined;
  userPreferences.useKeyboardShortcut(
    'form',
    'actions',
    'save',
    canSave && !isSaveDisabled ? () => void handleSubmit() : undefined
  );
  userPreferences.useKeyboardShortcut(
    'form',
    'actions',
    'carryForward',
    carryForward
  );
  userPreferences.useKeyboardShortcut('form', 'actions', 'clone', clone);

  return (
    <>
      {typeof handleAdd === 'function' && canCreate ? (
        <>
          {resource.specifyTable.name === 'CollectionObject' &&
          (isInRecordSet === false || isInRecordSet === undefined) &&
          isSaveDisabled &&
          showCarry
            ? BulkCarryForward
            : undefined}
          {showCarry
            ? copyButton(
                formsText.carryForward(),
                formsText.carryForwardDescription(),
                /**
                 * FEATURE: Extend this functionality to all tables
                 * See https://github.com/specify/specify7/pull/4804
                 *
                 */
                false,
                carryForwardResources
              )
            : undefined}
          {showClone
            ? copyButton(
                formsText.clone(),
                formsText.cloneDescription(),
                false,
                async () => [await resource.clone(true)]
              )
            : undefined}
          {showAdd &&
            copyButton(
              commonText.add(),
              formsText.addButtonDescription(),
              false,
              async () => [new resource.specifyTable.Resource()]
            )}
        </>
      ) : undefined}
      {canSave && (
        <SubmitComponent
          className={saveBlocked ? '!cursor-not-allowed' : undefined}
          disabled={isSaveDisabled}
          form={formId}
          onClick={(): void =>
            form.classList.remove(className.notSubmittedForm)
          }
        >
          {saveLabel}
        </SubmitComponent>
      )}
      {renumber && (
        <Dialog
          buttons={
            <>
              <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
              <Button.Danger onClick={() => renumber.resolve(true)}>
                {formsText.replaceAndSave()}
              </Button.Danger>
            </>
          }
          header={formsText.confirmRenumbering()}
          onClose={() => renumber.resolve(false)}
        >
          {renumber.changes.map(({ field, original, value }, index) => (
            <p key={index}>
              {formsText.confirmRenumberingDescription({
                field: field.label,
                original,
                format: value,
              })}
            </p>
          ))}
        </Dialog>
      )}
      {isSaveConflict ? (
        <Dialog
          buttons={
            <Button.Danger onClick={(): void => globalThis.location.reload()}>
              {commonText.close()}
            </Button.Danger>
          }
          header={formsText.saveConflict()}
          onClose={undefined}
        >
          {formsText.saveConflictDescription()}
        </Dialog>
      ) : typeof shownBlocker === 'object' ? (
        <SaveBlockedDialog
          blocker={shownBlocker}
          onClose={(): void => setShownBlocker(undefined)}
        />
      ) : undefined}
      {BulkCarryForwardDialogs}
    </>
  );
}

function SaveBlockedDialog({
  blocker: { field, message },
  onClose: handleClose,
}: {
  readonly blocker: BlockerWithResource;
  readonly onClose: () => void;
}): JSX.Element {
  const pathPreview = React.useMemo(
    () =>
      generateMappingPathPreview(
        field[0].table.name,
        field.map(({ label }) => label)
      ),
    [field]
  );
  return (
    <Dialog
      buttons={commonText.close()}
      header={formsText.saveBlocked()}
      onClose={handleClose}
    >
      <p>{formsText.saveBlockedDescription()}</p>
      <p className="whitespace-pre-line">
        {commonText.colonLine({
          label: pathPreview,
          value: message,
        })}
      </p>
    </Dialog>
  );
}

/**
 * Decide which of the "new resource" buttons to show
 */
function useEnabledButtons<SCHEMA extends AnySchema = AnySchema>(
  resource: SpecifyResource<SCHEMA>
): {
  readonly showClone: boolean;
  readonly showCarry: boolean;
  readonly showBulkCarryCount: boolean;
  readonly showBulkCarryRange: boolean;
  readonly showAdd: boolean;
} {
  const [enableCarryForward] = userPreferences.use(
    'form',
    'preferences',
    'enableCarryForward'
  );
  const [enableBulkCarryForward] = userPreferences.use(
    'form',
    'preferences',
    'enableBukCarryForward'
  );
  const [enableBulkCarryForwardRange] = userPreferences.use(
    'form',
    'preferences',
    'enableBulkCarryForwardRange'
  );
  const [disableClone] = userPreferences.use(
    'form',
    'preferences',
    'disableClone'
  );
  const [disableAdd] = userPreferences.use('form', 'preferences', 'disableAdd');

  const tableName = resource.specifyTable.name;
  const appResourceName =
    resource.specifyTable.name === 'SpAppResource'
      ? resource.get('name')
      : undefined;

  const isDisabledCloneAppResource = appResourcesToNotClone.includes(
    (appResourceName ?? '').toLowerCase()
  );

  const showCarry =
    enableCarryForward.includes(tableName) && !NO_CLONE.has(tableName);
  const showBulkCarry =
    !NO_CLONE.has(tableName) && tableValidForBulkClone(resource.specifyTable);
  const showBulkCarryCount =
    showBulkCarry && enableBulkCarryForward.includes(tableName);
  const showBulkCarryRange =
    showBulkCarry && enableBulkCarryForwardRange.includes(tableName);
  const showClone =
    !disableClone.includes(tableName) &&
    !NO_CLONE.has(tableName) &&
    !isDisabledCloneAppResource;
  const showAdd =
    !disableAdd.includes(tableName) &&
    !FORBID_ADDING.has(tableName) &&
    !(
      tableName === 'SpAppResource' &&
      appResourceName === 'CollectionPreferences'
    );

  return {
    showClone,
    showCarry,
    showBulkCarryCount,
    showBulkCarryRange,
    showAdd,
  };
}

const appResourcesToNotClone = filterArray(
  Object.keys(appResourceSubTypes).map((key) =>
    appResourceSubTypes[key]?.name?.toLowerCase()
  )
);
