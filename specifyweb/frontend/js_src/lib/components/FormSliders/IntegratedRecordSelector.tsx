import React from 'react';
import type { State } from 'typesafe-reducer';

import { useSearchParameter } from '../../hooks/navigation';
import { useBooleanState } from '../../hooks/useBooleanState';
import { commonText } from '../../localization/common';
import { f } from '../../utils/functools';
import type { RA } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { className } from '../Atoms/className';
import { DataEntry } from '../Atoms/DataEntry';
import { ReadOnlyContext } from '../Core/Contexts';
import type { CollectionFetchFilters } from '../DataModel/collection';
import { DependentCollection } from '../DataModel/collectionApi';
import type {
  AnyInteractionPreparation,
  AnySchema,
} from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { useAllSaveBlockers } from '../DataModel/saveBlockers';
import type { Collection, SpecifyTable } from '../DataModel/specifyTable';
import type { CollectionObjectGroup } from '../DataModel/types';
import { COJODialog } from '../FormCells/COJODialog';
import { FormTableCollection } from '../FormCells/FormTableCollection';
import type { FormType } from '../FormParse';
import type { SubViewSortField } from '../FormParse/cells';
import { attachmentView } from '../FormParse/webOnlyViews';
import { DeleteButtonWrapped } from '../Forms/DeleteButton';
import { augmentMode, ResourceView } from '../Forms/ResourceView';
import { useFirstFocus } from '../Forms/SpecifyForm';
import { SubViewContext } from '../Forms/SubView';
import type { InteractionWithPreps } from '../Interactions/helpers';
import { interactionPrepTables } from '../Interactions/helpers';
import { InteractionDialog } from '../Interactions/InteractionDialog';
import { hasTablePermission } from '../Permissions/helpers';
import { relationshipIsToMany } from '../WbPlanView/mappingHelpers';
import { AttachmentsCollection } from './AttachmentsCollection';
import { AttachmentWarningDeletion } from './AttachmentWarningDeletion';
import { shouldBeToOne } from './helpers';
import { RecordSelectorFromCollection } from './RecordSelectorFromCollection';

/** A wrapper for RecordSelector to integrate with Backbone.Collection */

export function IntegratedRecordSelector({
  urlParameter,
  viewName,
  collection,
  dialog,
  formType,
  sortField,
  relationship,
  onClose: handleClose,
  onAdd: handleAdd,
  onDelete: handleDelete,
  onFetch: handleFetch,
  isCollapsed: defaultCollapsed,
  ...rest
}: Omit<
  Parameters<typeof RecordSelectorFromCollection>[0],
  'children' | 'enableKeyboardShortcuts' | 'onSlide' | 'table'
> & {
  readonly dialog: 'modal' | 'nonModal' | false;
  readonly formType: FormType;
  readonly viewName?: string;
  readonly urlParameter?: string;
  readonly onClose: () => void;
  readonly onFetch?: (
    filters?: CollectionFetchFilters<AnySchema>
  ) => Promise<Collection<AnySchema> | undefined>;
  readonly sortField: SubViewSortField | undefined;
}): JSX.Element {
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  const focusFirstField = useFirstFocus(containerRef);

  const isDependent = collection instanceof DependentCollection;
  const isToOne = shouldBeToOne(relationship);
  const isReadOnly = augmentMode(
    React.useContext(ReadOnlyContext),
    false,
    relationship.relatedTable.name
  );

  const [isCollapsed, _handleCollapsed, handleExpand, handleToggle] =
    useBooleanState(defaultCollapsed);

  const [state, setState] = React.useState<
    | State<
        'AddResourceState',
        {
          readonly resource: SpecifyResource<AnySchema>;
          readonly handleAdd: (
            resources: RA<SpecifyResource<AnySchema>>
          ) => void;
        }
      >
    | State<'MainState'>
  >({ type: 'MainState' });

  const blockers = useAllSaveBlockers(collection.related, relationship);
  const hasBlockers = blockers.length > 0;
  React.useEffect(() => {
    if (hasBlockers && isCollapsed) handleExpand();
  }, [hasBlockers, isCollapsed, handleExpand]);

  const [interactionResource, setInteractionResource] =
    React.useState<SpecifyResource<AnySchema>>();

  const collapsibleButton = (
    <Button.Icon
      disabled={hasBlockers}
      icon={isCollapsed ? 'chevronRight' : 'chevronDown'}
      title={isCollapsed ? commonText.expand() : commonText.collapse()}
      onClick={handleToggle}
    />
  );

  const handleAdding = React.useCallback(
    (resources: RA<SpecifyResource<AnySchema>>) => {
      if (isCollapsed) handleExpand();
      handleAdd?.(resources);
    },
    [handleAdd, isCollapsed, handleExpand]
  );

  const [rawIndex, setIndex] = useSearchParameter(urlParameter);
  const index = f.parseInt(rawIndex) ?? 0;

  const isInteraction =
    typeof relationship === 'object' &&
    relationshipIsToMany(relationship) &&
    typeof collection.related === 'object' &&
    interactionPrepTables.includes(
      (relationship.relatedTable as SpecifyTable<AnyInteractionPreparation>)
        .name
    );

  const [isDialogOpen, handleOpenDialog, handleCloseDialog] = useBooleanState();

  const isAttachmentTable =
    collection.table.specifyTable.name.includes('Attachment');
  const isInlineAttachment =
    dialog === false &&
    (viewName ?? relationship.relatedTable.view) === attachmentView;
  const attachmentBody = React.useRef<HTMLDivElement>(null);
  const releaseSpace = React.useRef<() => void>(f.void);
  React.useLayoutEffect(
    () => () => releaseSpace.current(),
    [collection, formType, isCollapsed, isInlineAttachment]
  );

  const isTreeTable = collection.table.specifyTable.name.includes('Tree');

  const subviewContext = React.useContext(SubViewContext);
  const parentContext = React.useMemo(
    () => subviewContext?.parentContext ?? [],
    [subviewContext?.parentContext]
  );

  const renderedResourceId = React.useMemo(
    () =>
      parentContext.length === 0 || relationship.isDependent()
        ? undefined
        : f.maybe(
            parentContext.find(
              ({ relationship: parentRelationship }) =>
                parentRelationship === relationship.getReverse()
            ),
            ({ parentResource: { id } }) => id
          ),
    [parentContext, relationship]
  );

  const isSystemConfigResource =
    (relationship.relatedTable.name === 'Collection' &&
      relationship.name === 'collections') ||
    (relationship.relatedTable.name === 'Discipline' &&
      relationship.name === 'disciplines');

  const isCOJO =
    relationship.relatedTable.name === 'CollectionObjectGroupJoin' &&
    relationship.name === 'children';

  const isTaxonTreeDefItemTable =
    collection.table.specifyTable.name === 'TaxonTreeDefItem';

  const isLoanPrep = relationship.relatedTable.name === 'LoanPreparation';
  const disableRemove =
    isLoanPrep &&
    (collection.related?.isNew() === true || collection.related?.needsSaved);

  const [isWarningOpen, handleWarning, closeWarning] = useBooleanState();

  return (
    <ReadOnlyContext.Provider value={isReadOnly}>
      <RecordSelectorFromCollection
        collection={collection}
        defaultIndex={isToOne ? 0 : index}
        enableKeyboardShortcuts={dialog !== false}
        relationship={relationship}
        onAdd={(resources): void => {
          if (isInteraction) {
            setInteractionResource(resources[0]);
            handleOpenDialog();
          }
          if (!isInteraction && formType !== 'formTable')
            collection.add(resources);
          handleAdding(resources);
        }}
        onDelete={(...args): void => {
          if (isCollapsed) handleExpand();
          handleDelete?.(...args);
        }}
        onFetch={handleFetch}
        onSlide={(index, replace): void => {
          const body = attachmentBody.current;
          if (body !== null) {
            const height = replace ? 0 : attachmentHeightToKeep(body);
            releaseSpace.current();
            if (height > 0)
              releaseSpace.current = reserveAttachmentSpace(body, height);
          }
          handleExpand();
          if (typeof urlParameter === 'string') setIndex(index.toString());
        }}
        {...rest}
      >
        {({
          dialogs,
          slider,
          resource,
          onAdd: handleAdd,
          onRemove: handleRemove,
          showSearchDialog,
          isLoading,
        }): JSX.Element => (
          <>
            {isInteraction &&
            typeof collection.related === 'object' &&
            isDialogOpen ? (
              <InteractionDialog
                actionTable={
                  collection.related
                    .specifyTable as SpecifyTable<InteractionWithPreps>
                }
                interactionResource={interactionResource}
                itemCollection={
                  collection as Collection<AnyInteractionPreparation>
                }
                onClose={handleCloseDialog}
              />
            ) : undefined}
            {formType === 'form' ? (
              <ReadOnlyContext.Provider
                value={
                  isReadOnly ||
                  (renderedResourceId !== undefined &&
                    resource?.id === renderedResourceId)
                }
              >
                <ResourceView
                  containerRef={containerRef}
                  dialog={dialog}
                  headerButtons={(
                    specifyNetworkBadge,
                    showParentResource
                  ): JSX.Element => (
                    <>
                      <DataEntry.Visit
                        /*
                         * If dialog is not false, the visit button would be added
                         * by ResourceView
                         */
                        resource={
                          !isDependent && dialog === false
                            ? resource
                            : undefined
                        }
                      />
                      {!isDependent &&
                      hasTablePermission(
                        relationship.relatedTable.name,
                        'read'
                      ) &&
                      typeof handleAdd === 'function' ? (
                        <DataEntry.Search
                          disabled={
                            isReadOnly ||
                            (isToOne && collection.models.length > 0) ||
                            isTaxonTreeDefItemTable ||
                            isSystemConfigResource
                          }
                          onClick={showSearchDialog}
                        />
                      ) : undefined}
                      {hasTablePermission(
                        relationship.relatedTable.name,
                        'create'
                      ) && typeof handleAdd === 'function' ? (
                        isCOJO ? (
                          <COJODialog
                            collection={collection}
                            parentResource={
                              collection.related as SpecifyResource<CollectionObjectGroup>
                            }
                          />
                        ) : (
                          <DataEntry.Add
                            aria-pressed={state.type === 'AddResourceState'}
                            disabled={
                              isReadOnly ||
                              (isToOne && collection.models.length > 0) ||
                              isTaxonTreeDefItemTable ||
                              isSystemConfigResource
                            }
                            onClick={(): void => {
                              const resource =
                                new collection.table.specifyTable.Resource();

                              if (
                                isDependent ||
                                viewName === relationship.relatedTable.view
                              ) {
                                focusFirstField();
                                handleAdd([resource]);
                                return;
                              }

                              if (state.type === 'AddResourceState')
                                setState({ type: 'MainState' });
                              else
                                setState({
                                  type: 'AddResourceState',
                                  resource,
                                  handleAdd,
                                });
                            }}
                            enableShortcut={dialog !== false}
                          />
                        )
                      ) : undefined}
                      {hasTablePermission(
                        relationship.relatedTable.name,
                        isDependent ? 'delete' : 'read'
                      ) &&
                      typeof handleRemove === 'function' &&
                      resource !== undefined ? (
                        isTreeTable &&
                        resource.id !== undefined &&
                        resource.id !== null ? (
                          <DeleteButtonWrapped
                            deferred={true}
                            isIcon={true}
                            resource={resource}
                            onDeleted={(): void => {
                              handleRemove('minusButton');
                            }}
                          >
                            {(onClick, disabled) => (
                              <Button.Icon
                                className={className.dataEntryRemove}
                                disabled={disabled}
                                icon="minus"
                                title={commonText.remove()}
                                onClick={onClick}
                              />
                            )}
                          </DeleteButtonWrapped>
                        ) : (
                          <DataEntry.Remove
                            disabled={
                              isReadOnly ||
                              collection.models.length === 0 ||
                              resource === undefined ||
                              (renderedResourceId !== undefined &&
                                resource?.id === renderedResourceId) ||
                              disableRemove ||
                              isSystemConfigResource
                            }
                            onClick={(): void => {
                              if (isAttachmentTable) {
                                handleWarning();
                              } else {
                                handleRemove('minusButton');
                              }
                            }}
                          />
                        )
                      ) : undefined}
                      {showParentResource}
                      <span
                        className={`flex-1 ${
                          dialog === false ? '-ml-2' : '-ml-4'
                        }`}
                      />
                      {isAttachmentTable && (
                        <AttachmentsCollection collection={collection} />
                      )}
                      {specifyNetworkBadge}
                      {(!isToOne ||
                        (isToOne && collection.models.length > 1)) &&
                        slider}
                    </>
                  )}
                  isCollapsed={isCollapsed}
                  isDependent={isDependent}
                  isLoading={isLoading}
                  isSubForm={dialog === false}
                  // Keep the paginator mounted while replacing the attachment.
                  key={
                    isInlineAttachment ? collection.related?.cid : resource?.cid
                  }
                  preHeaderButtons={collapsibleButton}
                  resource={resource}
                  subFormRef={isInlineAttachment ? attachmentBody : undefined}
                  title={relationship.label}
                  onAdd={undefined}
                  onDeleted={
                    collection.models.length <= 1 ? handleClose : undefined
                  }
                  onSaved={handleClose}
                  viewName={viewName}
                  /*
                   * Don't save the resource on save button click if it is a dependent
                   * resource
                   */
                  onClose={handleClose}
                />
              </ReadOnlyContext.Provider>
            ) : null}
            {formType === 'formTable' ? (
              <FormTableCollection
                collection={collection}
                dialog={dialog}
                disableRemove={disableRemove}
                isCollapsed={isCollapsed}
                preHeaderButtons={collapsibleButton}
                sortField={sortField}
                viewName={viewName}
                onAdd={
                  isTaxonTreeDefItemTable
                    ? undefined
                    : (resources): void => {
                        if (!isInteraction) collection.add(resources);
                        handleAdd?.(resources);
                      }
                }
                onClose={handleClose}
                onDelete={(resource, index): void => {
                  if (isAttachmentTable) {
                    handleWarning();
                  } else {
                    collection.remove(resource);
                    if (isCollapsed) handleExpand();
                    handleDelete?.(index, 'minusButton');
                  }
                }}
                onFetchMore={handleFetch}
              />
            ) : null}
            {dialogs}
            {state.type === 'AddResourceState' &&
            typeof handleAdd === 'function' ? (
              <ResourceView
                dialog="nonModal"
                isDependent={isDependent}
                isSubForm={false}
                resource={state.resource}
                onAdd={undefined}
                onClose={(): void => setState({ type: 'MainState' })}
                onDeleted={undefined}
                onSaved={(): void => {
                  state.handleAdd([state.resource]);
                  setState({ type: 'MainState' });
                }}
              />
            ) : null}
            {isWarningOpen &&
            typeof handleRemove === 'function' &&
            isAttachmentTable ? (
              <AttachmentWarningDeletion
                closeWarning={closeWarning}
                collection={collection}
                formType={formType}
                index={index}
                isCollapsed={isCollapsed}
                resource={resource}
                onDelete={handleDelete}
                onExpand={handleExpand}
                onRemove={handleRemove}
              />
            ) : undefined}
          </>
        )}
      </RecordSelectorFromCollection>
    </ReadOnlyContext.Provider>
  );
}

// A shorter loading placeholder can clamp the enclosing form's scrollTop.
// Reserve only the space necessary to keep its current scroll position.
function attachmentHeightToKeep(body: HTMLDivElement): number {
  let height = 0;
  for (
    let parent = body.parentElement;
    parent !== null;
    parent = parent.parentElement
  ) {
    if (parent.scrollTop <= 0) continue;
    const remaining =
      parent.scrollHeight - parent.clientHeight - parent.scrollTop;
    height = Math.max(height, body.offsetHeight - remaining);
  }
  return height;
}

function reserveAttachmentSpace(
  body: HTMLDivElement,
  height: number
): () => void {
  body.style.minHeight = `${height}px`;
  const release = (): void => {
    body.style.minHeight = '';
    window.removeEventListener('resize', release);
    window.removeEventListener('scroll', handleScroll, true);
  };
  const handleScroll = ({ target }: Event): void => {
    if (target instanceof Node && target.contains(body)) release();
  };
  window.addEventListener('resize', release);
  window.addEventListener('scroll', handleScroll, true);
  return release;
}
