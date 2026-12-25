import React from 'react';

import { useBooleanState } from '../../hooks/useBooleanState';
import { commonText } from '../../localization/common';
import { formsText } from '../../localization/forms';
import { queryText } from '../../localization/query';
import { resourcesText } from '../../localization/resources';
import { ajax } from '../../utils/ajax';
import type { RA } from '../../utils/types';
import { keysToLowerCase } from '../../utils/utils';
import { Button } from '../Atoms/Button';
import { Input } from '../Atoms/Form';
import { LoadingContext, ReadOnlyContext } from '../Core/Contexts';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { RecordSelectorFromIds } from '../FormSliders/RecordSelectorFromIds';
import { Dialog } from '../Molecules/Dialog';
import type { ExecutedQuery } from './selection';

type BulkDeleteProps = {
  readonly table: SpecifyTable;
  readonly totalCount: number;
  readonly onDeleted: (recordIds: RA<number>) => void;
  readonly recordIds: RA<number>;
  readonly executedQuery: ExecutedQuery;
};

export function QueryBulkDelete({
  isQueryStale = false,
  ...props
}: BulkDeleteProps & { readonly isQueryStale?: boolean }): JSX.Element {
  const [isOpen, handleOpen, handleClose] = useBooleanState();

  return (
    <>
      <Button.Small
        disabled={props.totalCount === 0 || isQueryStale}
        title={isQueryStale ? queryText.rerunBeforeBulkDelete() : undefined}
        onClick={({ currentTarget }): void => {
          // Invalid filter edits stay in the input until they pass validation.
          if (currentTarget.form?.reportValidity() !== false) handleOpen();
        }}
      >
        {queryText.bulkDelete()}
      </Button.Small>
      {isOpen && !isQueryStale && (
        <BulkDeletionDialog {...props} onClose={handleClose} />
      )}
    </>
  );
}

export function BulkDeletionDialog({
  table,
  onDeleted,
  recordIds: ids,
  onClose,
  executedQuery,
  totalCount,
}: BulkDeleteProps & { readonly onClose: () => void }): JSX.Element {
  const loading = React.useContext(LoadingContext);
  const deleteCount = ids.length === 0 ? totalCount : ids.length;

  const [isWarningOpen, openWarning, closeWarning] = useBooleanState();
  const [isPreviewOpen, openPreview, closePreview] = useBooleanState();
  const [confirmationText, setConfirmationText] = React.useState('');

  const handleConfirm = (): void => {
    closeWarning();
    onClose();
    loading(
      ajax<{ readonly task_id: string }>(
        `/bulk_copy/bulk_delete/${table.name}/`,
        {
          method: 'POST',
          headers: { Accept: 'application/json' },
          // Empty IDs tell the worker to resolve the entire executed query.
          body:
            ids.length === 0
              ? { ids, query: keysToLowerCase(executedQuery) }
              : { ids },
        }
      )
        .then(({ data }) => {
          // The worker will notify the user via notifications when done.
          // Still call onDeleted so the local query-results UI is updated.
          onDeleted(ids);
          return data.task_id;
        })
        .catch(console.error)
    );
  };

  return (
    <>
      <Dialog
        buttons={
          <>
            <Button.Danger disabled={deleteCount === 0} onClick={openWarning}>
              {commonText.delete()}
            </Button.Danger>
            <span className="-ml-2 flex-1" />
            {ids.length > 0 && (
              <Button.Info onClick={openPreview}>
                {resourcesText.preview()}
              </Button.Info>
            )}
            <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
          </>
        }
        className={{ container: ids.length > 0 ? '!max-h-[85vh]' : undefined }}
        header={formsText.bulkDeleteConfirmation({
          count: deleteCount,
          tableName: table.label,
        })}
        onClose={onClose}
      >
        {formsText.deleteConfirmationDescription()}
      </Dialog>
      {isPreviewOpen && (
        <ReadOnlyContext.Provider value>
          <RecordSelectorFromIds
            canRemove={false}
            defaultIndex={0}
            dialog="modal"
            headerButtons={undefined}
            ids={ids}
            isDependent={false}
            newResource={undefined}
            table={table}
            title={queryText.queryResults()}
            onAdd={undefined}
            onClone={undefined}
            onClose={closePreview}
            onDelete={undefined}
            onSaved={(): void => undefined}
            onSlide={undefined}
          />
        </ReadOnlyContext.Provider>
      )}
      {isWarningOpen && (
        <Dialog
          buttons={
            <>
              <Button.Danger
                disabled={confirmationText !== deleteCount.toString()}
                onClick={handleConfirm}
              >
                {formsText.bulkDeleteFinalConfirmationOption({
                  count: deleteCount,
                })}
              </Button.Danger>
              <span className="-ml-2 flex-1" />
              <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
            </>
          }
          header={formsText.bulkDeleteFinalConfirmation()}
          onClose={(): void => {
            setConfirmationText('');
            closeWarning();
          }}
        >
          <div className="flex flex-col gap-4">
            {formsText.bulkDeleteFinalConfirmationDescription()}
            <Input.Text
              value={confirmationText}
              onValueChange={setConfirmationText}
            />
          </div>
        </Dialog>
      )}
    </>
  );
}
