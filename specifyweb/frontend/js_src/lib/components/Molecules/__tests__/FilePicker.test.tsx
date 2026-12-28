import { fireEvent } from '@testing-library/react';
import React from 'react';

import { commonText } from '../../../localization/common';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { FilePicker } from '../FilePicker';

requireContext();

test('keeps the drop area keyboard accessible and accepts the same file twice', async () => {
  const handleFile = jest.fn();
  const { getByLabelText, getByText, user } = mount(
    <FilePicker acceptedFormats={['.txt']} onFileSelected={handleFile} />
  );
  const input = getByLabelText(commonText.filePickerMessage());
  expect(input).toHaveAttribute('accept', '.txt');
  await user.tab();
  expect(input).toHaveFocus();

  const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
  await user.upload(input, file);
  expect(getByText(/notes\.txt/u)).toBeVisible();
  await user.upload(input, file);
  expect(handleFile).toHaveBeenCalledTimes(2);
  expect(handleFile).toHaveBeenLastCalledWith(file);
});

test('compact pickers share the drop styling and clear the drag highlight on drop', () => {
  const handleFiles = jest.fn();
  const { getByLabelText } = mount(
    <FilePicker
      acceptedFormats={undefined}
      containerClassName="h-8"
      showFileNames={false}
      onFilesSelected={handleFiles}
    />
  );
  const input = getByLabelText(commonText.multipleFilePickerMessage());
  expect(input).toHaveAttribute('multiple');
  const area = input.nextElementSibling!;
  expect(area).toHaveClass('h-8', 'border-dashed');
  const files = [new File([], 'a.jpg'), new File([], 'b.jpg')];
  fireEvent.dragEnter(area, { dataTransfer: { files } });
  expect(area).toHaveClass('ring-2');
  fireEvent.drop(area, { dataTransfer: { files } });
  expect(area).not.toHaveClass('ring-2');
  expect(handleFiles).toHaveBeenCalledWith(files);
  expect(area.textContent).toBe(commonText.multipleFilePickerMessage());
});

test('a disabled picker rejects drops as well as file selection', () => {
  const handleFile = jest.fn();
  const { getByLabelText } = mount(
    <FilePicker
      acceptedFormats={undefined}
      disabled
      onFileSelected={handleFile}
    />
  );
  const input = getByLabelText(commonText.filePickerMessage());
  expect(input).toBeDisabled();
  fireEvent.drop(input, { dataTransfer: { files: [new File([], 'a.jpg')] } });
  expect(handleFile).not.toHaveBeenCalled();
});
