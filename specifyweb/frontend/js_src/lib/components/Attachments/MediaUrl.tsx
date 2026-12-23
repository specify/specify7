import React from 'react';

import { useId } from '../../hooks/useId';
import { attachmentsText } from '../../localization/attachments';
import { Button } from '../Atoms/Button';
import { className } from '../Atoms/className';
import { Input, Label } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import { validateExternalResourceURL } from './attachments';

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
  onChange: handleChange,
}: {
  readonly state: MediaUrlState;
  readonly onApply: (url: URL) => void;
  readonly onChange: (state: MediaUrlState) => void;
}): JSX.Element {
  const id = useId('media-url');
  const { value, error } = state;
  function apply(): void {
    const result = validateExternalResourceURL(withDefaultHttps(value));
    if ('error' in result) handleChange({ value, error: result.error });
    else handleApply(new URL(result.normalizedUrl));
  }

  return (
    <div className="flex min-w-0 grow basis-96 flex-col gap-2">
      <Label.Inline htmlFor={id('url')}>
        {icons.globe}
        {attachmentsText.externalResourceUrl()}
      </Label.Inline>
      <div className="flex flex-wrap items-stretch gap-2">
        <Input.Generic
          aria-describedby={
            error
              ? `${id('url-error')} ${id('url-description')}`
              : id('url-description')
          }
          aria-invalid={error !== undefined}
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
        <Button.Small variant={className.infoButton} onClick={apply}>
          {attachmentsText.addExternalResource()}
        </Button.Small>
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
}
