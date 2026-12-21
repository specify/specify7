import React from 'react';

import { useBooleanState } from '../../hooks/useBooleanState';
import { commonText } from '../../localization/common';
import { wbPlanText } from '../../localization/wbPlan';
import { ajax } from '../../utils/ajax';
import type { RA } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { LoadingContext } from '../Core/Contexts';
import type { Tables } from '../DataModel/types';
import { Dialog, dialogClassNames } from '../Molecules/Dialog';
import { GenericDataSetsDialog } from '../Toolbar/WbsDialog';
import { ATTACHMENTS_COLUMN } from '../WorkBench/attachmentHelpers';
import { ListOfBaseTables } from './Components';
import { getDatasetUserHeaders } from './helpers';
import type { UploadPlan } from './uploadPlanParser';
import type { Dataset } from './Wrapped';

export function TemplateSelection({
  headers,
  onClose: handleClose,
  onSelect: handleSelect,
}: {
  readonly headers: RA<string>;
  readonly onClose: () => void;
  readonly onSelect: (uploadPlan: UploadPlan, headers: RA<string>) => void;
}): JSX.Element {
  const loading = React.useContext(LoadingContext);

  const [isInvalid, handleInvalid, handleValid] = useBooleanState();

  return (
    <>
      {isInvalid && (
        <Dialog
          buttons={commonText.close()}
          header={wbPlanText.noUploadPlan()}
          onClose={handleValid}
        >
          {wbPlanText.invalidTemplatePlan()}
        </Dialog>
      )}
      <GenericDataSetsDialog
        wbVariant="workbenchChoosePlan"
        onClose={handleClose}
        onDataSetSelect={(id: number): void =>
          loading(
            ajax<Dataset>(`/api/workbench/dataset/${id}/`, {
              headers: { Accept: 'application/json' },
            }).then(({ data: { uploadplan, columns, visualorder } }) =>
              uploadplan === null
                ? handleInvalid()
                : handleSelect(
                    uploadplan,
                    // A dataset with only attachments can inherit user headers.
                    headers.every((header) => header === ATTACHMENTS_COLUMN)
                      ? getDatasetUserHeaders({ columns, visualorder })
                      : headers
                  )
            )
          )
        }
      />
    </>
  );
}

export function BaseTableSelection({
  onClose: handleClose,
  onSelectTemplate: handleSelectTemplate,
  onSelected: handleSelected,
  headers,
  onlyAttachmentTables = false,
}: {
  readonly onClose: () => void;
  readonly onSelectTemplate: (
    uploadPlan: UploadPlan,
    headers: RA<string>
  ) => void;
  readonly onSelected: (baseTableName: keyof Tables) => void;
  readonly headers: RA<string>;
  readonly onlyAttachmentTables?: boolean;
}): JSX.Element {
  const [useTemplate, handleUseTemplate, handleDontUseTemplate] =
    useBooleanState();

  return useTemplate ? (
    <TemplateSelection
      headers={headers}
      onClose={handleDontUseTemplate}
      onSelect={handleSelectTemplate}
    />
  ) : (
    <Dialog
      buttons={
        <>
          <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
          <Button.Info onClick={handleUseTemplate}>
            {wbPlanText.chooseExistingPlan()}
          </Button.Info>
        </>
      }
      className={{
        container: `${dialogClassNames.normalContainer} !w-1/3 max-h-[90%]`,
      }}
      header={
        onlyAttachmentTables
          ? wbPlanText.selectBaseTableWithAttachments()
          : wbPlanText.selectBaseTable()
      }
      onClose={handleClose}
    >
      <p className="text-wrap mb-4">
        {onlyAttachmentTables
          ? wbPlanText.baseTableWithAttachmentsDescription()
          : wbPlanText.baseTableDescription()}
      </p>
      <ListOfBaseTables
        onlyAttachmentTables={onlyAttachmentTables}
        onClick={handleSelected}
      />
    </Dialog>
  );
}
