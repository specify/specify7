import React from 'react';

import { useIsModified } from '../../hooks/useIsModified';
import { attachmentsText } from '../../localization/attachments';
import { commonText } from '../../localization/common';
import type { GetSet } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { className } from '../Atoms/className';
import { Form } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import { toTable } from '../DataModel/helpers';
import type { AnySchema, SerializedResource } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import {
  deserializeResource,
  serializeResource,
} from '../DataModel/serializers';
import type { SpecifyTable } from '../DataModel/specifyTable';
import type { Attachment } from '../DataModel/types';
import { SaveButton } from '../Forms/Save';
import { Dialog, dialogClassNames } from '../Molecules/Dialog';
import { hasTablePermission } from '../Permissions/helpers';
import { AttachmentViewer, useAttachmentForm } from './Viewer';

export function AttachmentDialog({
  attachment,
  related: [related, setRelated],
  onClose: handleClose,
  onChange: handleChange,
  onPrevious: handlePrevious,
  onNext: handleNext,
  onViewRecord: handleViewRecord,
}: {
  readonly attachment: SerializedResource<Attachment>;
  readonly related: GetSet<SpecifyResource<AnySchema> | undefined>;
  readonly onClose: () => void;
  readonly onChange: (attachment: SerializedResource<Attachment>) => void;
  readonly onPrevious: (() => void) | undefined;
  readonly onNext: (() => void) | undefined;
  readonly onViewRecord: (table: SpecifyTable, recordId: number) => void;
}): JSX.Element {
  const resource = React.useMemo(
    () => deserializeResource(attachment),
    [attachment]
  );
  // Share the editable child with Save without mutating the gallery's cached parent.
  const parent = React.useMemo(() => {
    if (
      related === undefined ||
      related.getDependentResource('attachment')?.id !== resource.id
    )
      return undefined;
    return new related.specifyTable.Resource({
      ...related.toJSON(),
      attachment: resource as never,
    });
  }, [related, resource]);

  const [form, setForm] = React.useState<HTMLFormElement | null>(null);

  const isModified = useIsModified(resource);

  const [showMeta, toggleShowMeta] = useAttachmentForm();

  return (
    <Dialog
      buttons={
        <>
          {isModified ? (
            <Button.Danger onClick={handleClose}>
              {commonText.cancel()}
            </Button.Danger>
          ) : (
            <Button.Info onClick={handleClose}>
              {commonText.close()}
            </Button.Info>
          )}
          {form !== null && (
            <SaveButton
              form={form}
              resource={parent ?? resource}
              saveRequired={isModified}
              onAdd={undefined}
              onSaved={(): void => {
                if (parent !== undefined) setRelated(parent);
                const saved =
                  parent?.getDependentResource('attachment') ?? resource;
                handleChange(
                  serializeResource(toTable(saved, 'Attachment') ?? resource)
                );
                handleClose();
              }}
            />
          )}
        </>
      }
      className={{ container: dialogClassNames.wideContainer }}
      dimensionsKey="AttachmentViewer"
      header={attachmentsText.attachments()}
      icon={icons.photos}
      onClose={handleClose}
    >
      <div className="flex flex-1 gap-1 overflow-auto">
        {/* FEATURE: keyboard navigation support */}
        <Button.Icon
          className={className.neutralIcon}
          icon="chevronLeft"
          title={commonText.previous()}
          onClick={handlePrevious}
        />
        <Form
          className="min-w-0 flex-1 [container:gallery/inline-size]"
          forwardRef={setForm}
        >
          <AttachmentViewer
            attachment={resource}
            editable={
              parent === undefined ||
              hasTablePermission(parent.specifyTable.name, 'update')
            }
            related={[parent, setRelated]}
            showMeta={showMeta}
            onToggleSidebar={toggleShowMeta}
            onViewRecord={handleViewRecord}
          />
        </Form>
        <Button.Icon
          className={className.neutralIcon}
          icon="chevronRight"
          title={commonText.next()}
          onClick={handleNext}
        />
      </div>
    </Dialog>
  );
}
