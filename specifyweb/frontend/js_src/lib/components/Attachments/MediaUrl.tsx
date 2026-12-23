import React from 'react';

import { useId } from '../../hooks/useId';
import { attachmentsText } from '../../localization/attachments';
import { commonText } from '../../localization/common';
import { Button } from '../Atoms/Button';
import { className } from '../Atoms/className';
import { Input, Label } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import { ReadOnlyContext, SearchDialogContext } from '../Core/Contexts';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import type { Attachment } from '../DataModel/types';
import { InFormEditorContext } from '../FormEditor/Context';
import { Dialog } from '../Molecules/Dialog';
import { hasTablePermission } from '../Permissions/helpers';
import {
  externalFileName,
  normalizeExternalResourceURL,
  validateExternalResourceURL,
} from './attachments';

/** Complete bare web addresses without turning a path, email, or other scheme into a link. */
function withDefaultHttps(value: string): string {
  const trimmed = value.trim();
  const address = trimmed.replace(/^\/\//u, '');
  const host = address.split(/[#/?]/u, 1)[0].replace(/:\d+$/u, '');
  const startsWithHost =
    /^(?:localhost|\[[\d:a-f]+\])$/iu.test(host) ||
    (host.includes('.') &&
      host.split('.').every((label) => /^[\d\p{L}-]+$/u.test(label)));
  return startsWithHost ? `https://${address}` : trimmed;
}

export type MediaUrlState = {
  readonly value: string;
  readonly error?: 'fileConflict' | 'invalid' | 'tooLong';
};

export function MediaUrlInput({
  state,
  onApply: handleApply,
  onCancel: handleCancel,
  onChange: handleChange,
}: {
  readonly state: MediaUrlState;
  readonly onApply: (url: URL) => void;
  readonly onCancel?: () => void;
  readonly onChange: (state: MediaUrlState) => void;
}): JSX.Element {
  const id = useId('media-url');
  const { value, error } = state;
  const editing = handleCancel !== undefined;
  function apply(): void {
    const result = validateExternalResourceURL(withDefaultHttps(value));
    if ('error' in result) handleChange({ value, error: result.error });
    else handleApply(new URL(result.normalizedUrl));
  }

  const input = (
    <div
      className={`flex min-w-0 flex-col gap-2 ${editing ? '' : 'grow basis-96'}`}
    >
      {!editing && (
        <Label.Inline htmlFor={id('url')}>
          {icons.globe}
          {attachmentsText.externalResourceUrl()}
        </Label.Inline>
      )}
      <div className="flex flex-wrap items-stretch gap-2">
        <Input.Generic
          aria-describedby={
            error
              ? `${id('url-error')} ${id('url-description')}`
              : id('url-description')
          }
          aria-invalid={error !== undefined}
          aria-label={
            editing ? attachmentsText.externalResourceUrl() : undefined
          }
          autoComplete="url"
          className="min-w-0 grow basis-48"
          dir="ltr"
          id={id('url')}
          placeholder="https://…"
          type="url"
          value={value}
          onBlur={(): void =>
            handleChange({ ...state, value: withDefaultHttps(value) })
          }
          onKeyDown={(event): void => {
            if (event.key === 'Enter') {
              event.preventDefault();
              apply();
            }
          }}
          onValueChange={(value): void => handleChange({ value })}
        />
        {!editing && (
          <Button.Small variant={className.infoButton} onClick={apply}>
            {attachmentsText.addExternalResource()}
          </Button.Small>
        )}
      </div>
      <p
        className={`text-pretty text-sm ${className.headerGray}`}
        id={id('url-description')}
      >
        {attachmentsText.mediaUrlDescription()}
      </p>
      {error && (
        <p
          className="text-sm text-red-700 dark:text-red-300"
          id={id('url-error')}
          role="alert"
        >
          {error === 'tooLong'
            ? attachmentsText.externalResourceUrlTooLong()
            : error === 'fileConflict'
              ? attachmentsText.clearExternalUrlBeforeUpload()
              : attachmentsText.invalidExternalResourceUrl()}
        </p>
      )}
    </div>
  );
  return editing ? (
    <Dialog
      buttons={
        <>
          <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
          <Button.Info onClick={apply}>{commonText.apply()}</Button.Info>
        </>
      }
      header={attachmentsText.editMediaUrl()}
      icon={icons.globe}
      onClose={handleCancel}
    >
      {input}
    </Dialog>
  ) : (
    input
  );
}

export function EditMediaUrl({
  attachment,
  url,
}: {
  readonly attachment: SpecifyResource<Attachment>;
  readonly url: string;
}): JSX.Element | null {
  const [draft, setDraft] = React.useState<MediaUrlState>();
  const readOnly = React.useContext(ReadOnlyContext);
  const searching = React.useContext(SearchDialogContext);
  const designing = React.useContext(InFormEditorContext);
  const table = attachment.specifyTable;
  if (
    searching ||
    designing ||
    readOnly ||
    !hasTablePermission(table.name, attachment.isNew() ? 'create' : 'update') ||
    table.strictGetLiteralField('resourceURL').overrides.isReadOnly
  )
    return null;

  function update(next: URL): void {
    if (next.href !== url) {
      const previous = new URL(url);
      const filename = attachment.get('origFilename');
      const generated =
        filename === previous.hostname ||
        filename === externalFileName(previous) ||
        normalizeExternalResourceURL(filename ?? '') === url;
      // Keep curator-supplied metadata when changing the linked media.
      attachment.bulkSet({
        resourceURL: next.href,
        ...(generated &&
        !table.strictGetLiteralField('origFilename').overrides.isReadOnly
          ? { origFilename: externalFileName(next) }
          : {}),
        ...(attachment.get('title') === previous.hostname &&
        !table.strictGetLiteralField('title').overrides.isReadOnly
          ? { title: next.hostname }
          : {}),
      });
    }
    setDraft(undefined);
  }

  return (
    <>
      <Button.Icon
        className={className.neutralIcon}
        icon="pencil"
        title={attachmentsText.editMediaUrl()}
        onClick={(): void => setDraft({ value: url })}
      />
      {draft !== undefined && (
        <MediaUrlInput
          state={draft}
          onApply={update}
          onCancel={(): void => setDraft(undefined)}
          onChange={setDraft}
        />
      )}
    </>
  );
}
