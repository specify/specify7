import { fireEvent, screen, waitFor } from '@testing-library/react';
import React from 'react';

import { clearIdStore } from '../../../hooks/useId';
import { attachmentsText } from '../../../localization/attachments';
import { commonText } from '../../../localization/common';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { f } from '../../../utils/functools';
import { LoadingContext } from '../../Core/Contexts';
import type { SpecifyResource } from '../../DataModel/legacyTypes';
import { deserializeResource } from '../../DataModel/serializers';
import type { Attachment } from '../../DataModel/types';
import { collectionPreferences } from '../../Preferences/collectionPreferences';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import * as Attachments from '../attachments';
import { UploadAttachment } from '../Plugin';
import { testAttachment } from './utils';

requireContext();

const mediaUrlField = { name: 'Media URL' };
const fileLabel = commonText.filePickerMessage();
const testFile = new File(['image'], 'image.jpg', { type: 'image/jpeg' });

function mountUpload(attachmentServerAvailable = true) {
  const handleUploaded = jest.fn(
    (_attachment: SpecifyResource<Attachment>) => undefined
  );
  const { user } = mount(
    <UnloadProtectsContext.Provider value={[]}>
      <LoadingContext.Provider value={f.void}>
        <UploadAttachment
          attachmentServerAvailable={attachmentServerAvailable}
          onUploaded={handleUploaded}
        />
      </LoadingContext.Provider>
    </UnloadProtectsContext.Provider>
  );
  return {
    user,
    handleUploaded,
    urlInput: screen.getByRole('textbox', mediaUrlField),
    linkMedia: screen.getByRole('button', { name: 'Link Media' }),
  };
}

let originalPreferences: ReturnType<typeof collectionPreferences.getRaw>;

beforeEach(() => {
  clearIdStore();
  originalPreferences = collectionPreferences.getRaw();
  jest
    .spyOn(Attachments, 'uploadFile')
    .mockResolvedValue(deserializeResource(testAttachment));
});

afterEach(() => {
  jest.restoreAllMocks();
  collectionPreferences.setRaw(originalPreferences);
});

describe('UploadAttachment', () => {
  test('offers file upload alongside the media URL', () => {
    const { urlInput } = mountUpload();
    expect(screen.getByLabelText(fileLabel)).toBeEnabled();
    expect(
      screen.queryByText(attachmentsText.attachmentServerUnavailable())
    ).not.toBeInTheDocument();
    expect(urlInput).toHaveAccessibleDescription(
      attachmentsText.mediaUrlDescription()
    );
  });

  test('links media without the asset server', async () => {
    const { user, urlInput, linkMedia, handleUploaded } = mountUpload(false);

    expect(
      screen.getByText(attachmentsText.attachmentServerUnavailable())
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(fileLabel)).not.toBeInTheDocument();
    await user.type(urlInput, 'https://example.org/media/123');
    await user.click(linkMedia);

    expect(handleUploaded).toHaveBeenCalledTimes(1);
    const [attachment] = handleUploaded.mock.calls[0];
    expect(attachment.get('resourceURL')).toBe('https://example.org/media/123');
    expect(attachment.get('origFilename')).toBe('example.org');
  });

  test('adds HTTPS when leaving a bare address and preserves the entire destination', async () => {
    const { user, urlInput, linkMedia, handleUploaded } = mountUpload();
    const address = 'example.org/models/7727?view=full#model';
    await user.click(urlInput);
    await user.paste(address);
    await user.tab();
    expect(urlInput).toHaveValue(`https://${address}`);
    expect(urlInput).toBeValid();
    expect(handleUploaded).not.toHaveBeenCalled();
    await user.click(linkMedia);
    expect(handleUploaded.mock.calls[0][0].get('resourceURL')).toBe(
      `https://${address}`
    );
  });

  test.each([
    ['example.org', 'https://example.org/'],
    ['example.org:8443/image.jpg', 'https://example.org:8443/image.jpg'],
    ['//example.org/media/12', 'https://example.org/media/12'],
    ['http://example.org/audio/42', 'http://example.org/audio/42'],
  ])(
    'completes %s on Enter without waiting for blur',
    async (value, expected) => {
      const { user, urlInput, handleUploaded } = mountUpload();
      await user.type(urlInput, `${value}{Enter}`);
      expect(handleUploaded).toHaveBeenCalledTimes(1);
      expect(handleUploaded.mock.calls[0][0].get('resourceURL')).toBe(expected);
    }
  );

  test.each([
    ['https://example.org/', 'example.org'],
    ['https://example.org/media/vision.html?campaign=1#top', 'vision.html'],
    ['https://example.org/photo%201.jpg?size=full', 'photo 1.jpg'],
    ['https://example.org/100%.png', '100%.png'],
  ])('uses a short filename for %s', (url, filename) => {
    expect(Attachments.externalFileName(new URL(url))).toBe(filename);
  });

  test('shows the server-unavailable message after a failed upload', async () => {
    jest.mocked(Attachments.uploadFile).mockResolvedValueOnce(undefined);
    const { user } = mountUpload();
    await user.upload(screen.getByLabelText(fileLabel), testFile);

    expect(
      await screen.findByText(attachmentsText.attachmentServerUnavailable())
    ).toBeInTheDocument();
    expect(screen.getByLabelText(fileLabel)).toBeEnabled();
  });

  test.each([
    'javascript:alert(1)',
    'ftp://example.org/file',
    '/relative/path',
    'name@example.org',
    'invalid',
  ])('rejects invalid external address %s', async (value) => {
    const { user, urlInput, linkMedia, handleUploaded } = mountUpload(false);
    await user.type(urlInput, value);
    await user.click(linkMedia);

    expect(handleUploaded).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a valid HTTP or HTTPS media URL.'
    );
  });

  test.each(['https://example.org/', 'example.org/'])(
    'rejects normalized URLs starting with %s that exceed the field limit',
    async (prefix) => {
      const { user, urlInput, linkMedia, handleUploaded } = mountUpload(false);
      const input = `${prefix}${'a '.repeat(502)}`;
      fireEvent.change(urlInput, { target: { value: input } });
      await user.click(linkMedia);

      expect(handleUploaded).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Media URL must be 1,024 characters or fewer.'
      );
    }
  );

  test('preserves and rejects an overlong pasted URL', async () => {
    const { user, urlInput, linkMedia, handleUploaded } = mountUpload();
    const prefix = 'https://example.org/';
    const url = `${prefix}${'a'.repeat(1025 - prefix.length)}`;

    await user.click(urlInput);
    await user.paste(url);
    expect(urlInput).toHaveValue(url);
    await user.click(linkMedia);

    expect(handleUploaded).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Media URL must be 1,024 characters or fewer.'
    );

    const validUrl = url.slice(0, -1);
    await user.clear(urlInput);
    await user.paste(validUrl);
    await user.click(linkMedia);
    expect(handleUploaded).toHaveBeenCalledTimes(1);
    expect(handleUploaded.mock.calls[0][0].get('resourceURL')).toBe(validUrl);
  });

  test.each(['choose', 'drop'])(
    'preserves a pending URL when a file is selected by %s',
    async (method) => {
      const { user, urlInput, handleUploaded } = mountUpload();
      const url = 'https://example.org/media/123';
      const fileInput = screen.getByLabelText(fileLabel);

      await user.type(urlInput, url);
      if (method === 'choose') {
        await user.upload(fileInput, testFile);
      } else {
        fireEvent.drop(fileInput, { dataTransfer: { files: [testFile] } });
      }

      expect(urlInput).toHaveValue(url);
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Clear the media URL before uploading a file.'
      );
      expect(Attachments.uploadFile).not.toHaveBeenCalled();
      expect(handleUploaded).not.toHaveBeenCalled();
      expect(screen.queryByText(/image\.jpg/u)).not.toBeInTheDocument();

      await user.clear(urlInput);
      expect(urlInput).not.toHaveAttribute('aria-invalid', 'true');
      await user.upload(fileInput, testFile);
      await waitFor(() => expect(handleUploaded).toHaveBeenCalledTimes(1));
      expect(Attachments.uploadFile).toHaveBeenCalledTimes(1);
    }
  );

  test('does not allow entering a URL while a file upload is pending', async () => {
    let finishUpload!: (attachment: SpecifyResource<Attachment>) => void;
    jest.mocked(Attachments.uploadFile).mockReturnValueOnce(
      new Promise((resolve) => {
        finishUpload = resolve;
      })
    );
    const { user, handleUploaded } = mountUpload();
    await user.upload(screen.getByLabelText(fileLabel), testFile);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(
      screen.queryByRole('textbox', mediaUrlField)
    ).not.toBeInTheDocument();

    finishUpload(deserializeResource(testAttachment));
    await waitFor(() => expect(handleUploaded).toHaveBeenCalledTimes(1));
  });

  test('can add the pending URL after rejecting a file', async () => {
    const { user, urlInput, linkMedia, handleUploaded } = mountUpload();
    const url = 'https://example.org/media/123';
    await user.type(urlInput, url);
    await user.upload(screen.getByLabelText(fileLabel), testFile);
    await user.click(linkMedia);

    expect(Attachments.uploadFile).not.toHaveBeenCalled();
    expect(handleUploaded).toHaveBeenCalledTimes(1);
    expect(handleUploaded.mock.calls[0][0].get('resourceURL')).toBe(url);
  });

  test.each([false, true])(
    'uses the collection public attachment preference (%s)',
    async (isPublic) => {
      collectionPreferences.setRaw({
        general: {
          attachments: { 'attachment.is_public_default': isPublic },
        },
      });
      const { user, handleUploaded } = mountUpload();
      await user.upload(screen.getByLabelText(fileLabel), testFile);
      await waitFor(() => expect(handleUploaded).toHaveBeenCalledTimes(1));
      expect(Attachments.uploadFile).toHaveBeenCalledWith(
        expect.objectContaining({ attachmentIsPublicDefault: isPublic })
      );
    }
  );
});
