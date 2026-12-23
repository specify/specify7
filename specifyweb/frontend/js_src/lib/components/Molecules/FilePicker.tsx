import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';

import { attachmentsText } from '../../localization/attachments';
import { commonText } from '../../localization/common';
import { wbText } from '../../localization/workbench';
import type { GetOrSet, RA } from '../../utils/types';
import { SET } from '../../utils/utils';
import { H3 } from '../Atoms';
import { Button } from '../Atoms/Button';
import { Input } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import type { TagProps } from '../Atoms/wrapper';
import { extractHeader } from '../WbImport/helpers';
import { loadingGif } from '.';
import { useDragDropFiles } from './useDragDropFiles';

export function FilePicker({
  acceptedFormats,
  id,
  name,
  showFileNames = true,
  containerClassName = 'h-44 w-full',
  disabled,
  ...rest
}: Pick<TagProps<'input'>, 'disabled'> & {
  readonly acceptedFormats: RA<string> | undefined;
  // Whether to automatically click on the file input as soon as rendered
  readonly id?: string;
  readonly name?: string;
  readonly showFileNames?: boolean;
  readonly containerClassName?: string;
} & (
    | { readonly onFileSelected: (file: File) => void | false | Promise<void> }
    | { readonly onFilesSelected: (files: FileList) => void }
  )): JSX.Element {
  const allowMultiple = 'onFilesSelected' in rest;
  const dropArea = React.useRef<HTMLSpanElement>(null);
  function handleFileSelected(
    event: React.ChangeEvent<HTMLInputElement>
  ): void {
    if (handleFileChange(event.target.files ?? undefined))
      event.target.value = '';
  }

  function handleFileChange(files: FileList | undefined): boolean {
    if (files !== undefined && files.length > 0) {
      if (allowMultiple) {
        rest.onFilesSelected(files);
        setFileName(attachmentsText.multipleFilesSelected());
      } else {
        const accepted = rest.onFileSelected(files[0]);
        setFileName(accepted === false ? undefined : files[0].name);
      }

      return true;
    } else {
      setFileName(undefined);
      return false;
    }
  }

  const [fileName, setFileName] = React.useState<string | undefined>(undefined);
  const { isDragging, callbacks } = useDragDropFiles(
    disabled === true ? undefined : handleFileChange,
    dropArea
  );
  return (
    <label className="contents" {...callbacks}>
      <input
        accept={acceptedFormats?.join(',')}
        className="peer sr-only"
        disabled={disabled}
        id={id}
        multiple={allowMultiple}
        name={name}
        required
        type="file"
        onChange={handleFileSelected}
      />
      <span
        className={`
          inline-flex items-center justify-center gap-2 rounded border-2
          border-dashed px-2 py-1 text-center text-sm font-medium normal-case
          text-gray-800 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500
          dark:text-gray-100
          ${containerClassName}
          ${
            isDragging
              ? 'border-brand-400 bg-brand-100 ring-2 ring-brand-400 dark:border-brand-200 dark:bg-neutral-700 dark:ring-brand-200'
              : 'border-gray-400 bg-gray-50 dark:border-neutral-500 dark:bg-neutral-800'
          }
          ${
            disabled === true
              ? 'cursor-not-allowed opacity-50'
              : 'cursor-pointer hover:border-brand-400 dark:hover:border-brand-200'
          }
        `}
        ref={dropArea}
      >
        <span className="pointer-events-none text-brand-400 dark:text-brand-200">
          {icons.upload}
        </span>
        <span className="pointer-events-none min-w-0 [overflow-wrap:anywhere]">
          {allowMultiple
            ? commonText.multipleFilePickerMessage()
            : commonText.filePickerMessage()}
          {showFileNames && typeof fileName === 'string' && (
            <b className="mt-1 block">
              {commonText.colonLine({
                label: commonText.selectedFileName(),
                value: fileName,
              })}
            </b>
          )}
        </span>
      </span>
    </label>
  );
}

/**
 * A hacky way to download a file on the front-end
 * May stop working in the future
 *
 * @remarks
 * This method worked before 2019:
 * https://ourcodeworld.com/articles/read/189/how-to-create-a-file-and-generate-a-download-with-javascript-in-the-browser-without-a-server
 * Now, it only works if link is inside the iframe, which is achieved with
 * help from this code:
 * https://stackoverflow.com/a/10433550/8584605
 *
 */
export const downloadFile = async (
  fileName: string,
  data: Blob | string
): Promise<void> =>
  new Promise((resolve) => {
    let fileDownloaded = false;
    const iframe = document.createElement('iframe');
    iframe.classList.add('absolute', 'hidden');
    iframe.addEventListener('load', () => {
      if (iframe.contentWindow === null || fileDownloaded) return;
      let dataUrl: string | undefined;
      const element = iframe.contentWindow.document.createElement('a');
      if (typeof data === 'string') {
        element.setAttribute(
          'href',
          `data:text/plain;charset=utf-8,${encodeURIComponent(data)}`
        );
        element.setAttribute('download', fileName);
      } else if (data instanceof Blob) {
        dataUrl = URL.createObjectURL(data);
        element.setAttribute('href', dataUrl);
        element.setAttribute('download', fileName);
      }

      element.style.display = 'none';
      iframe.contentWindow.document.body.append(element);

      element.click();
      fileDownloaded = true;
      if (dataUrl !== undefined) URL.revokeObjectURL(dataUrl);
      globalThis.setTimeout(() => {
        iframe.remove();
        resolve();
      }, 100);
    });
    const html = '<body></body>';
    document.body.append(iframe);
    iframe.contentWindow?.document.open();
    iframe.contentWindow?.document.write(html);
    iframe.contentWindow?.document.close();
  });

export const fileToText = async (
  file: File,
  encoding = 'utf-8'
): Promise<string> =>
  new Promise((resolve, reject) => {
    const fileReader = new FileReader();
    fileReader.addEventListener('load', ({ target }) =>
      typeof target?.result === 'string'
        ? resolve(target.result)
        : reject(new Error('File is not a text file'))
    );
    fileReader.addEventListener('error', () => reject(fileReader.error));
    fileReader.readAsText(file, encoding);
  });

export function Layout({
  preview,
  getSetHasHeader,
  children,
  onFileImport: handleFileImport,
}: {
  readonly preview: LocalizedString | RA<RA<string>> | undefined;
  readonly getSetHasHeader?: GetOrSet<boolean | undefined>;
  readonly children?: JSX.Element | RA<JSX.Element>;
  readonly onFileImport: (hasHeader: boolean) => void;
}): JSX.Element {
  const [hasHeader = true] =
    getSetHasHeader === undefined ? [undefined] : getSetHasHeader;

  return (
    <>
      <div className="grid w-96 grid-cols-2 items-center gap-2">
        {children}
        {getSetHasHeader !== undefined && (
          <ToggleHeader
            hasHeader={hasHeader}
            isDisabled={preview === undefined}
            onChange={getSetHasHeader[SET]}
          />
        )}
        <Button.Secondary
          className="col-span-full justify-center text-center"
          disabled={preview === undefined}
          onClick={(): void => handleFileImport(hasHeader)}
        >
          {wbText.importFile()}
        </Button.Secondary>
      </div>
      {typeof preview === 'string' ? (
        <BadImport error={preview} />
      ) : Array.isArray(preview) ? (
        <Preview hasHeader={hasHeader} preview={preview} />
      ) : (
        loadingGif
      )}
    </>
  );
}

function ToggleHeader({
  hasHeader,
  isDisabled,
  onChange: handleChange,
}: {
  readonly hasHeader: boolean;
  readonly isDisabled: boolean;
  readonly onChange: (hasHeader: boolean) => void;
}): JSX.Element {
  return (
    <label className="contents">
      {wbText.firstRowIsHeader()}
      <span>
        <Input.Checkbox
          checked={hasHeader}
          disabled={isDisabled}
          onChange={(): void => handleChange(!hasHeader)}
        />
      </span>
    </label>
  );
}

export function Preview({
  preview,
  hasHeader,
}: {
  readonly preview: RA<RA<string>>;
  readonly hasHeader: boolean;
}): JSX.Element {
  const { rows, header } = extractHeader(preview, hasHeader);

  return (
    <div>
      <H3>{wbText.previewDataSet()}</H3>
      <div className="overflow-auto">
        <table>
          <thead>
            <tr className="bg-gray-200 text-center dark:bg-neutral-700">
              {header.map((cell, index) => (
                <th
                  className="border border-gray-700 p-1 dark:border-gray-500"
                  key={index}
                  scope="col"
                >
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {row.map((cell, index) => (
                  <td className="border border-gray-500" key={index}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BadImport({
  error,
}: {
  readonly error: LocalizedString;
}): JSX.Element {
  return (
    <p role="alert">
      {wbText.errorImporting()}
      <br />
      {error}
    </p>
  );
}
