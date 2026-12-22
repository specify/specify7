import { fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

import { overrideAjax } from '../../../tests/ajax';
import attachmentSettings from '../../../tests/ajax/static/context/attachment_settings.json';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { Http } from '../../../utils/ajax/definitions';
import { serializeResource } from '../../DataModel/serializers';
import { tables } from '../../DataModel/tables';
import {
  attachmentSettingsPromise,
  fetchThumbnail,
  overrideAttachmentServerStatus,
  overrideAttachmentSettings,
  resolveExternalThumbnail,
} from '../attachments';
import { AttachmentPreview, Thumbnail } from '../Preview';
import { AttachmentViewer } from '../Viewer';
import { testAttachment } from './utils';

requireContext();

const healthCheckUrl = '/attachment_gw/health/';
const rootRelativeReadUrl = '/mockAssetServer/fileget';
const healthResponse = jest.fn(() => '');
const resolvedThumbnail = 'data:image/png;base64,dGVzdA==';
const thumbnailResponse = jest.fn(
  (): { readonly thumbnail: string | null } => ({
    thumbnail: resolvedThumbnail,
  })
);
let consoleError: jest.SpiedFunction<typeof console.error>;

overrideAjax(healthCheckUrl, healthResponse, {
  responseCode: Http.SERVER_ERROR,
});
overrideAjax('/attachment_gw/external_thumbnail/', thumbnailResponse, {
  method: 'POST',
});

beforeEach(async () => {
  await attachmentSettingsPromise;
  healthResponse.mockClear();
  thumbnailResponse.mockClear();
  consoleError = jest
    .spyOn(console, 'error')
    .mockImplementation(() => undefined);
  overrideAttachmentServerStatus('available');
  overrideAttachmentSettings({
    ...attachmentSettings,
    read: rootRelativeReadUrl,
  });
});

afterEach(() => {
  overrideAttachmentSettings(undefined);
  consoleError.mockRestore();
});

describe('Thumbnail', () => {
  test('shows an external image in the gallery when the asset server is unavailable', async () => {
    overrideAttachmentServerStatus('unavailable');
    const url = 'https://external.example/gallery-image.jpg';
    const { getByRole } = mount(
      <AttachmentPreview
        attachment={{
          ...testAttachment,
          attachmentLocation: null,
          resourceURL: url,
        }}
        onOpen={jest.fn()}
      />
    );
    await waitFor(() => expect(getByRole('img')).toHaveAttribute('src', url));
    expect(getByRole('button')).toBeInTheDocument();
  });

  test('shows an external image and its link in the viewer without an asset server', async () => {
    overrideAttachmentServerStatus('unavailable');
    const url = 'https://external.example/viewer-image.jpg';
    const attachment = new tables.Attachment.Resource({
      ...testAttachment,
      attachmentlocation: null,
      resourceurl: url,
    });
    const { getByRole } = mount(
      <AttachmentViewer
        attachment={attachment}
        related={[undefined, jest.fn()]}
        showMeta={false}
        onViewRecord={undefined}
      />
    );
    await waitFor(() => expect(getByRole('img')).toHaveAttribute('src', url));
    expect(
      getByRole('link', { name: /Open external resource/ })
    ).toHaveAttribute('href', url);
  });

  test('allows reopening the metadata form for an external attachment', () => {
    const toggle = jest.fn();
    const attachment = new tables.Attachment.Resource({
      ...testAttachment,
      attachmentlocation: null,
      resourceurl: 'https://external.example/sidebar.jpg',
    });
    const { getByRole } = mount(
      <AttachmentViewer
        attachment={attachment}
        related={[undefined, jest.fn()]}
        showMeta={false}
        onToggleSidebar={toggle}
        onViewRecord={undefined}
      />
    );
    fireEvent.click(getByRole('button', { name: /Show form/i }));
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  test('resolves and caches landing-page thumbnails, then falls back if the image fails', async () => {
    const url = 'https://external.example/landing-page-unique';
    const attachment = {
      ...testAttachment,
      attachmentLocation: null,
      resourceURL: url,
    };
    const thumbnail = await fetchThumbnail(attachment, 78);
    const first = mount(
      <Thumbnail attachment={attachment} thumbnail={thumbnail} />
    );
    fireEvent.error(first.getByRole('img'));
    await waitFor(() =>
      expect(first.getByRole('img')).toHaveAttribute('src', resolvedThumbnail)
    );
    expect(thumbnailResponse).toHaveBeenCalledTimes(1);

    first.unmount();
    const second = mount(
      <Thumbnail attachment={attachment} thumbnail={thumbnail} />
    );
    fireEvent.error(second.getByRole('img'));
    await waitFor(() =>
      expect(second.getByRole('img')).toHaveAttribute('src', resolvedThumbnail)
    );
    expect(thumbnailResponse).toHaveBeenCalledTimes(1);

    fireEvent.error(second.getByRole('img'));
    expect(second.getByRole('img')).toHaveAttribute(
      'src',
      thumbnail?.externalFallback
    );
  });

  test('uses the media icon when a landing page has no thumbnail', async () => {
    thumbnailResponse.mockImplementationOnce(() => ({ thumbnail: null }));
    const url = 'https://external.example/no-preview.mp4';
    const attachment = {
      ...testAttachment,
      attachmentLocation: null,
      resourceURL: url,
      mimeType: null,
    };
    const thumbnail = await fetchThumbnail(attachment, 78);
    const { getByRole } = mount(
      <Thumbnail attachment={attachment} thumbnail={thumbnail} />
    );

    fireEvent.error(getByRole('img'));
    await waitFor(() =>
      expect(getByRole('img')).toHaveAttribute(
        'src',
        thumbnail?.externalFallback
      )
    );
    expect(thumbnailResponse).toHaveBeenCalledTimes(1);
  });

  test('expires resolved thumbnails after 24 hours', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    try {
      const url = 'https://external.example/cache-expiry';
      await resolveExternalThumbnail(url);
      now.mockReturnValue(1000 + 24 * 60 * 60 * 1000 - 1);
      await resolveExternalThumbnail(url);
      expect(thumbnailResponse).toHaveBeenCalledTimes(1);
      now.mockReturnValue(1000 + 24 * 60 * 60 * 1000);
      await resolveExternalThumbnail(url);
      expect(thumbnailResponse).toHaveBeenCalledTimes(2);
    } finally {
      now.mockRestore();
    }
  });

  test('evicts old thumbnail cache entries and reuses recent requests', async () => {
    const urls = Array.from(
      { length: 101 },
      (_, index) => `https://external.example/bounded-cache-${index}`
    );
    await Promise.all([
      resolveExternalThumbnail(urls[0]),
      resolveExternalThumbnail(urls[0]),
    ]);
    expect(thumbnailResponse).toHaveBeenCalledTimes(1);
    for (const url of urls.slice(1)) await resolveExternalThumbnail(url);
    await resolveExternalThumbnail(urls[100]);
    expect(thumbnailResponse).toHaveBeenCalledTimes(101);
    await resolveExternalThumbnail(urls[0]);
    expect(thumbnailResponse).toHaveBeenCalledTimes(102);
  });

  test('uses the icon when resolution fails and retries on a later request', async () => {
    thumbnailResponse.mockImplementationOnce(() => {
      throw new Error('unavailable');
    });
    const warning = jest
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    try {
      const url = 'https://external.example/retry-preview';
      const attachment = {
        ...testAttachment,
        attachmentLocation: null,
        resourceURL: url,
      };
      const thumbnail = await fetchThumbnail(attachment, 78);
      const { getByRole } = mount(
        <Thumbnail attachment={attachment} thumbnail={thumbnail} />
      );
      fireEvent.error(getByRole('img'));
      await waitFor(() => expect(warning).toHaveBeenCalledTimes(1));
      expect(getByRole('img')).toHaveAttribute(
        'src',
        thumbnail?.externalFallback
      );
      await expect(resolveExternalThumbnail(url)).resolves.toBe(
        resolvedThumbnail
      );
      expect(thumbnailResponse).toHaveBeenCalledTimes(2);
    } finally {
      warning.mockRestore();
    }
  });

  test('reports failed root-relative asset server thumbnails', async () => {
    const attachment = new tables.Attachment.Resource({
      attachmentlocation: 'testLocation',
      mimetype: 'image/jpeg',
      origfilename: 'testFile.jpg',
      title: 'testFile.jpg',
      isPublic: true,
    });
    const thumbnail = await fetchThumbnail(serializeResource(attachment), 78);

    expect(thumbnail?.src.startsWith(rootRelativeReadUrl)).toBe(true);

    const { getByRole } = mount(
      <Thumbnail
        attachment={serializeResource(attachment)}
        thumbnail={thumbnail}
      />
    );

    fireEvent.error(getByRole('img'));

    await waitFor(() => expect(healthResponse).toHaveBeenCalledTimes(1));
    expect(consoleError).toHaveBeenCalledTimes(1);
  });
});
