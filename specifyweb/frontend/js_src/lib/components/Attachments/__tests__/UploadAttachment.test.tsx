import { fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

import { clearIdStore } from '../../../hooks/useId';
import { attachmentsText } from '../../../localization/attachments';
import { overrideAjax } from '../../../tests/ajax';
import attachmentSettings from '../../../tests/ajax/static/context/attachment_settings.json';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { f } from '../../../utils/functools';
import { LoadingContext } from '../../Core/Contexts';
import type { SpecifyResource } from '../../DataModel/legacyTypes';
import { deserializeResource } from '../../DataModel/serializers';
import type { Attachment } from '../../DataModel/types';
import { overrideAttachmentSettings } from '../attachments';
import * as Attachments from '../attachments';
import { collectionPreferences } from '../../Preferences/collectionPreferences';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { UploadAttachment } from '../Plugin';
import { testAttachment } from './utils';

requireContext();

const mountAttachment = (ui: React.ReactElement) =>
  mount(ui, {
    wrapper: ({ children }) => (
      <UnloadProtectsContext.Provider value={[]}>
        {children}
      </UnloadProtectsContext.Provider>
    ),
  });

async function uploadFileMock(): Promise<SpecifyResource<Attachment>> {
  return deserializeResource(testAttachment);
}

beforeEach(() => {
  clearIdStore();
});

let originalPreferences: ReturnType<typeof collectionPreferences.getRaw>;

beforeEach(() => {
  originalPreferences = collectionPreferences.getRaw();
});

afterEach(() => {
  jest.restoreAllMocks();
  collectionPreferences.setRaw(originalPreferences);
});

describe('UploadAttachment', () => {
  const testToken = 'testToken';
  const testAttachmentLocation = 'testLocation';

  overrideAjax(
    `/attachment_gw/get_upload_params/`,
    [{ token: testToken, attachmentLocation: testAttachmentLocation }],
    { method: 'POST' }
  );

  test('simple render', async () => {
    jest.spyOn(Attachments, 'uploadFile').mockImplementation(uploadFileMock);
    jest.spyOn(console, 'warn').mockImplementation();
    const handleUploaded = jest.fn();

    overrideAttachmentSettings(attachmentSettings);
    const { container, getByRole, queryByText, user } = mountAttachment(
      <LoadingContext.Provider value={f.void}>
        <UploadAttachment
          attachmentServerAvailable
          onUploaded={handleUploaded}
        />
      </LoadingContext.Provider>
    );
    expect(container.querySelector('input[type="file"]')).not.toBeNull();
    expect(
      queryByText(attachmentsText.attachmentServerUnavailable())
    ).not.toBeInTheDocument();
    expect(
      getByRole('textbox', { name: 'External resource URL' })
    ).toBeInTheDocument();

    const input = Array.from(container.getElementsByTagName('input'))[0];
    const testFile = new File(['Some Text Contents'], 'testName', {
      type: 'text/plain',
    });

    await user.upload(input, testFile);
    fireEvent.change(input, { target: { files: [testFile] } });

    await waitFor(() => {
      expect(handleUploaded).toHaveBeenCalled();
    });
  });

  test('creates external URL attachments without the asset server', async () => {
    const handleUploaded = jest.fn();
    const { container, getByRole, getByText, user } = mountAttachment(
      <LoadingContext.Provider value={f.void}>
        <UploadAttachment
          attachmentServerAvailable={false}
          onUploaded={handleUploaded}
        />
      </LoadingContext.Provider>
    );

    expect(
      getByText(attachmentsText.attachmentServerUnavailable())
    ).toBeInTheDocument();
    expect(container.querySelector('input[type="file"]')).toBeNull();
    await user.type(
      getByRole('textbox', { name: 'External resource URL' }),
      'https://example.org/specimen/123'
    );
    await user.click(getByRole('button', { name: 'Add external URL' }));

    expect(handleUploaded).toHaveBeenCalledTimes(1);
    const [attachment] = handleUploaded.mock.calls[0];
    expect(attachment.get('resourceURL')).toBe(
      'https://example.org/specimen/123'
    );
    expect(attachment.get('origFilename')).toBe('example.org');
  });

  test('adds HTTPS when leaving a bare address and preserves the entire destination', async () => {
    const handleUploaded = jest.fn();
    const { getByRole, user } = mountAttachment(
      <UploadAttachment onUploaded={handleUploaded} />
    );
    const input = getByRole('textbox', { name: 'External resource URL' });
    const address = 'github.com/specify/specify7/issues/7727?view=full#issue';
    await user.click(input);
    await user.paste(address);
    await user.tab();
    expect(input).toHaveValue(`https://${address}`);
    expect(input).toBeValid();
    expect(handleUploaded).not.toHaveBeenCalled();
    await user.click(getByRole('button', { name: 'Add external URL' }));
    expect(handleUploaded.mock.calls[0][0].get('resourceURL')).toBe(
      `https://${address}`
    );
  });

  test.each([
    ['example.org', 'https://example.org/'],
    ['example.org:8443/image.jpg', 'https://example.org:8443/image.jpg'],
    ['//example.org/record', 'https://example.org/record'],
    ['http://example.org/page', 'http://example.org/page'],
  ])(
    'completes %s on Enter without waiting for blur',
    async (value, expected) => {
      const handleUploaded = jest.fn();
      const { getByRole, user } = mountAttachment(
        <UploadAttachment onUploaded={handleUploaded} />
      );
      const input = getByRole('textbox', { name: 'External resource URL' });
      await user.type(input, `${value}{Enter}`);
      expect(handleUploaded).toHaveBeenCalledTimes(1);
      expect(handleUploaded.mock.calls[0][0].get('resourceURL')).toBe(expected);
    }
  );

  test.each([
    ['https://example.org/', 'example.org'],
    ['https://example.org/articles/vision.html?campaign=1#top', 'vision.html'],
    ['https://example.org/photo%201.jpg?size=full', 'photo 1.jpg'],
    ['https://example.org/100%.png', '100%.png'],
  ])('uses a short filename for %s', (url, filename) => {
    expect(Attachments.externalFileName(new URL(url))).toBe(filename);
  });

  test('shows the server-unavailable message after a failed upload', async () => {
    jest.spyOn(Attachments, 'uploadFile').mockResolvedValue(undefined);
    const { container, findByText, user } = mountAttachment(
      <LoadingContext.Provider value={f.void}>
        <UploadAttachment attachmentServerAvailable onUploaded={jest.fn()} />
      </LoadingContext.Provider>
    );
    const fileInput =
      container.querySelector<HTMLInputElement>('input[type="file"]')!;

    await user.upload(fileInput, new File(['image'], 'image.jpg'));

    expect(
      await findByText(attachmentsText.attachmentServerUnavailable())
    ).toBeInTheDocument();
    expect(container.querySelector('input[type="file"]')).not.toBeNull();
  });

  test.each([
    'javascript:alert(1)',
    'ftp://example.org/file',
    '/relative/path',
    'name@example.org',
    'invalid',
  ])('rejects invalid external address %s', async (value) => {
    const handleUploaded = jest.fn();
    const { getByRole, user } = mountAttachment(
      <LoadingContext.Provider value={f.void}>
        <UploadAttachment
          attachmentServerAvailable={false}
          onUploaded={handleUploaded}
        />
      </LoadingContext.Provider>
    );

    await user.type(
      getByRole('textbox', { name: 'External resource URL' }),
      value
    );
    await user.click(getByRole('button', { name: 'Add external URL' }));

    expect(handleUploaded).not.toHaveBeenCalled();
    expect(getByRole('alert')).toHaveTextContent(
      'Enter a valid HTTP or HTTPS URL.'
    );
  });

  test.each(['https://example.org/', 'example.org/'])(
    'rejects normalized URLs starting with %s that exceed the field limit',
    async (prefix) => {
      const handleUploaded = jest.fn();
      const { getByRole, user } = mountAttachment(
        <LoadingContext.Provider value={f.void}>
          <UploadAttachment
            attachmentServerAvailable={false}
            onUploaded={handleUploaded}
          />
        </LoadingContext.Provider>
      );

      const input = `${prefix}${'a '.repeat(502)}`;
      const urlInput = getByRole('textbox', { name: 'External resource URL' });
      fireEvent.change(urlInput, { target: { value: input } });
      await user.click(getByRole('button', { name: 'Add external URL' }));

      expect(handleUploaded).not.toHaveBeenCalled();
      expect(getByRole('alert')).toHaveTextContent(
        'URL must be 1,024 characters or fewer.'
      );
    }
  );

  test('preserves and rejects an overlong pasted URL', async () => {
    const handleUploaded = jest.fn();
    const { getByRole, user } = mountAttachment(
      <LoadingContext.Provider value={f.void}>
        <UploadAttachment onUploaded={handleUploaded} />
      </LoadingContext.Provider>
    );
    const urlInput = getByRole('textbox', { name: 'External resource URL' });
    const prefix = 'https://example.org/';
    const url = `${prefix}${'a'.repeat(1025 - prefix.length)}`;

    await user.click(urlInput);
    await user.paste(url);
    expect(urlInput).toHaveValue(url);
    await user.click(getByRole('button', { name: 'Add external URL' }));

    expect(handleUploaded).not.toHaveBeenCalled();
    expect(getByRole('alert')).toHaveTextContent(
      'URL must be 1,024 characters or fewer.'
    );

    const validUrl = url.slice(0, -1);
    await user.clear(urlInput);
    await user.paste(validUrl);
    await user.click(getByRole('button', { name: 'Add external URL' }));
    expect(handleUploaded).toHaveBeenCalledTimes(1);
    expect(handleUploaded.mock.calls[0][0].get('resourceURL')).toBe(validUrl);
  });

  test.each(['choose', 'drop'])(
    'preserves a pending URL when a file is selected by %s',
    async (method) => {
      const uploadFile = jest
        .spyOn(Attachments, 'uploadFile')
        .mockImplementation(uploadFileMock);
      const handleUploaded = jest.fn();
      const { container, getByRole, queryByText, user } = mountAttachment(
        <LoadingContext.Provider value={f.void}>
          <UploadAttachment onUploaded={handleUploaded} />
        </LoadingContext.Provider>
      );
      const url = 'https://example.org/specimen/123';
      const urlInput = getByRole('textbox', { name: 'External resource URL' });
      const fileInput =
        container.querySelector<HTMLInputElement>('input[type="file"]')!;
      const testFile = new File(['image'], 'image.jpg', {
        type: 'image/jpeg',
      });

      await user.type(urlInput, url);
      if (method === 'choose') {
        await user.upload(fileInput, testFile);
      } else {
        fireEvent.drop(fileInput.closest('label')!, {
          dataTransfer: { files: [testFile] },
        });
      }

      expect(urlInput).toHaveValue(url);
      expect(getByRole('alert')).toHaveTextContent(
        'Clear the external URL before uploading a file.'
      );
      expect(uploadFile).not.toHaveBeenCalled();
      expect(handleUploaded).not.toHaveBeenCalled();
      expect(queryByText(/image\.jpg/u)).not.toBeInTheDocument();

      await user.clear(urlInput);
      expect(urlInput).not.toHaveAttribute('aria-invalid', 'true');
      await user.upload(fileInput, testFile);
      await waitFor(() => expect(handleUploaded).toHaveBeenCalledTimes(1));
      expect(uploadFile).toHaveBeenCalledTimes(1);
    }
  );

  test('does not allow entering a URL while a file upload is pending', async () => {
    let finishUpload!: (attachment: SpecifyResource<Attachment>) => void;
    jest.spyOn(Attachments, 'uploadFile').mockReturnValue(
      new Promise((resolve) => {
        finishUpload = resolve;
      })
    );
    const handleUploaded = jest.fn();
    const { container, getByRole, queryByRole, user } = mountAttachment(
      <LoadingContext.Provider value={f.void}>
        <UploadAttachment onUploaded={handleUploaded} />
      </LoadingContext.Provider>
    );
    const fileInput =
      container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(fileInput, new File(['image'], 'image.jpg'));

    expect(getByRole('dialog')).toBeInTheDocument();
    expect(
      queryByRole('textbox', { name: 'External resource URL' })
    ).not.toBeInTheDocument();

    finishUpload(await uploadFileMock());
    await waitFor(() => expect(handleUploaded).toHaveBeenCalledTimes(1));
  });

  test('can add the pending URL after rejecting a file', async () => {
    const uploadFile = jest.spyOn(Attachments, 'uploadFile');
    const handleUploaded = jest.fn();
    const { container, getByRole, user } = mountAttachment(
      <LoadingContext.Provider value={f.void}>
        <UploadAttachment onUploaded={handleUploaded} />
      </LoadingContext.Provider>
    );
    const url = 'https://example.org/specimen/123';
    await user.type(
      getByRole('textbox', { name: 'External resource URL' }),
      url
    );
    await user.upload(
      container.querySelector<HTMLInputElement>('input[type="file"]')!,
      new File(['image'], 'image.jpg')
    );
    await user.click(getByRole('button', { name: 'Add external URL' }));

    expect(uploadFile).not.toHaveBeenCalled();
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
      const uploadFile = jest
        .spyOn(Attachments, 'uploadFile')
        .mockImplementation(uploadFileMock);
      const handleUploaded = jest.fn();

      overrideAttachmentSettings(attachmentSettings);
      const { container, user } = mountAttachment(
        <LoadingContext.Provider value={f.void}>
          <UploadAttachment onUploaded={handleUploaded} />
        </LoadingContext.Provider>
      );

      const input = Array.from(container.getElementsByTagName('input'))[0];
      const testFile = new File(['Some Text Contents'], 'testName', {
        type: 'text/plain',
      });

      await user.upload(input, testFile);

      await waitFor(() => {
        expect(uploadFile).toHaveBeenCalledWith(
          expect.objectContaining({ attachmentIsPublicDefault: isPublic })
        );
      });
    }
  );
});
