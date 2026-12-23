import { act, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

import { attachmentsText } from '../../../localization/attachments';
import { commonText } from '../../../localization/common';
import { overrideAjax } from '../../../tests/ajax';
import attachmentSettings from '../../../tests/ajax/static/context/attachment_settings.json';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { f } from '../../../utils/functools';
import { Http } from '../../../utils/ajax/definitions';
import { LoadingContext } from '../../Core/Contexts';
import { serializeResource } from '../../DataModel/serializers';
import { tables } from '../../DataModel/tables';
import * as Copy from '../../Molecules/Copy';
import type { ExternalPagePreview } from '../attachments';
import {
  attachmentSettingsPromise,
  fetchThumbnail,
  overrideAttachmentServerStatus,
  overrideAttachmentSettings,
  resolveExternalPreview,
} from '../attachments';
import * as Attachments from '../attachments';
import { AttachmentPreview, Thumbnail } from '../Preview';
import { AttachmentViewer } from '../Viewer';
import { testAttachment, testCollectionObjectAttachment } from './utils';

jest.mock('../../Forms/ResourceView', () => ({
  ...jest.requireActual('../../Forms/ResourceView'),
  ResourceView: () => null,
}));

requireContext();

const healthCheckUrl = '/attachment_gw/health/';
const rootRelativeReadUrl = '/mockAssetServer/fileget';
const healthResponse = jest.fn(() => '');
const resolvedThumbnail = 'data:image/png;base64,dGVzdA==';
const firstFrameTime = 0.001;
const thumbnailResponse = jest.fn(
  (): ExternalPagePreview => ({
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
  jest.restoreAllMocks();
});

function loadMetadata(element: HTMLElement): void {
  Object.defineProperties(element, {
    duration: { value: 15 },
    readyState: { value: HTMLMediaElement.HAVE_METADATA },
  });
  fireEvent.loadedMetadata(element);
}

describe('Video previews', () => {
  const videoAttachment = {
    ...testAttachment,
    resourceURL: 'https://media.example/sample-vertical-15s.MP4?v=2#t=3',
    mimeType: null,
    attachmentLocation: null,
    title: 'Field video',
  };

  test('shows a muted, clickable still in the gallery for direct video links', async () => {
    overrideAttachmentServerStatus('unavailable');
    const open = jest.fn();
    const { findByLabelText, getByRole, user } = mount(
      <AttachmentPreview attachment={videoAttachment} onOpen={open} />
    );
    const frame = await findByLabelText(videoAttachment.title, {
      selector: 'video',
    });
    expect(frame).toHaveAttribute('src', videoAttachment.resourceURL);
    expect(frame).toHaveAttribute('preload', 'metadata');
    expect(frame).toHaveProperty('muted', true);
    expect(frame).not.toHaveAttribute('controls');
    expect(frame).not.toHaveAttribute('autoplay');
    await user.click(getByRole('button', { name: videoAttachment.title }));
    expect(open).toHaveBeenCalledTimes(1);
  });

  test('preserves video timestamps and bypasses image and page requests for MP4 links', () => {
    const url = videoAttachment.resourceURL;
    const { getByLabelText, getByRole } = mount(
      <AttachmentViewer
        attachment={new tables.Attachment.Resource(videoAttachment)}
        related={[undefined, jest.fn()]}
        showMeta={false}
        onViewRecord={undefined}
      />
    );
    const player = getByLabelText(videoAttachment.title, { selector: 'video' });
    expect(player).toHaveAttribute('controls');
    expect(player).toHaveAttribute('src', url);
    expect(player).toHaveAttribute('preload', 'metadata');
    expect(player).toHaveAttribute('playsinline');
    expect(player).not.toHaveAttribute('autoplay');
    loadMetadata(player);
    expect(player).toHaveProperty('currentTime', 0);
    expect(getByRole('link')).toHaveAttribute('href', url);
    expect(thumbnailResponse).not.toHaveBeenCalled();
  });

  test('previews videos identified by the server and falls back if decoding fails', async () => {
    thumbnailResponse.mockReturnValueOnce({
      thumbnail: null,
      mediaType: 'video',
    });
    const url = 'https://media.example/recording/7';
    const attachment = {
      ...testAttachment,
      resourceURL: url,
      attachmentLocation: null,
      mimeType: null,
    };
    const size = 78;
    const thumbnail = await fetchThumbnail(attachment, size);
    const { findByLabelText, getByRole } = mount(
      <Thumbnail attachment={attachment} thumbnail={thumbnail} />
    );
    fireEvent.error(getByRole('img'));
    const frame = await findByLabelText(attachment.title, {
      selector: 'video',
    });
    expect(frame).toHaveAttribute('src', url);
    expect(frame).toHaveStyle({ width: '78px', height: '78px' });
    loadMetadata(frame);
    expect(frame).toHaveProperty('currentTime', firstFrameTime);
    fireEvent.error(frame);
    expect(getByRole('img')).toHaveAttribute(
      'src',
      thumbnail?.externalFallback
    );
    expect(healthResponse).not.toHaveBeenCalled();
  });

  test('reuses the managed video URL and restores its icon on decode failure', async () => {
    const url = '/assets/fileget?fileName=recording.mp4';
    const attachment = { ...testAttachment, mimeType: 'video/mp4' };
    const thumbnail = await fetchThumbnail(attachment);
    const { getByLabelText, getByRole } = mount(
      <Thumbnail
        attachment={attachment}
        originalUrl={url}
        thumbnail={thumbnail}
      />
    );
    const frame = getByLabelText(attachment.title, { selector: 'video' });
    expect(frame).toHaveAttribute('src', url);
    fireEvent.error(frame);
    expect(getByRole('img')).toHaveAttribute('src', thumbnail?.src);
    expect(healthResponse).not.toHaveBeenCalled();
    expect(thumbnailResponse).not.toHaveBeenCalled();
  });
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
    fireEvent.load(getByRole('img'));
    expect(thumbnailResponse).not.toHaveBeenCalled();
    expect(getByRole('link', { name: 'Open Media' })).toHaveAttribute(
      'href',
      url
    );
  });

  test('copies the full external URL and keeps the preview when its title changes', async () => {
    const copy = jest.spyOn(Copy, 'copyTextToClipboard').mockResolvedValue();
    const queryLength = 50;
    const url = `https://example.org/images?q=${'abc'.repeat(queryLength)}&size=large`;
    const attachment = new tables.Attachment.Resource({
      ...testAttachment,
      resourceURL: url,
      attachmentLocation: null,
    });
    const { getByRole, getByText, user } = mount(
      <AttachmentViewer
        attachment={attachment}
        related={[undefined, jest.fn()]}
        showMeta={false}
        onToggleSidebar={jest.fn()}
        onViewRecord={undefined}
      />
    );
    const image = getByRole('img');
    expect(getByText(url)).toHaveAttribute('title', url);
    await user.click(
      getByRole('button', { name: commonText.copyToClipboard() })
    );
    expect(copy).toHaveBeenCalledWith(url);
    expect(getByRole('button', { name: commonText.copied() })).toBeVisible();
    await act(() => attachment.set('title', 'Highland cattle'));
    expect(getByText('Highland cattle')).toBeVisible();
    expect(getByRole('img', { name: 'Highland cattle' })).toBe(image);
    expect(getByRole('button', { name: commonText.zoom() })).toBeEnabled();
  });

  test.each(['audio', 'video'] as const)(
    'plays direct %s links on demand and retains the link if playback fails',
    async (mediaType) => {
      const url = `https://example.org/media/${mediaType}/42`;
      thumbnailResponse.mockReturnValueOnce({ thumbnail: null, mediaType });
      const attachment = new tables.Attachment.Resource({
        ...testAttachment,
        attachmentLocation: null,
        resourceURL: url,
        title: 'Field recording',
      });
      const { findByLabelText, getByRole, getByText } = mount(
        <AttachmentViewer
          attachment={attachment}
          related={[undefined, jest.fn()]}
          showMeta={false}
          onViewRecord={undefined}
        />
      );
      fireEvent.error(getByRole('img'));
      const player = await findByLabelText('Field recording', {
        selector: mediaType,
      });
      expect(player).toHaveAttribute('src', url);
      expect(player).toHaveAttribute('controls');
      expect(player).toHaveAttribute(
        'preload',
        mediaType === 'video' ? 'metadata' : 'none'
      );
      expect(player).not.toHaveAttribute('autoplay');
      loadMetadata(player);
      expect(player).toHaveProperty(
        'currentTime',
        mediaType === 'video' ? firstFrameTime : 0
      );
      fireEvent.error(player);
      expect(getByText(attachmentsText.linkedMedia())).toBeVisible();
      expect(
        getByRole('link', { name: attachmentsText.openExternalResource() })
      ).toHaveAttribute('href', url);
    }
  );

  test('keeps the viewer link and media preview in sync when the URL changes', async () => {
    const url = 'https://museum.example/models/7727';
    const page = {
      thumbnail: resolvedThumbnail,
      title: 'Specimen 7727',
      description: '3D scan of a fossil skull.',
      favicon: 'data:image/png;base64,aWNvbg==',
    };
    thumbnailResponse.mockReturnValueOnce(page);
    const attachment = new tables.Attachment.Resource({
      ...testAttachment,
      attachmentLocation: null,
      mimeType: null,
      resourceURL: url,
      title: 'museum.example',
    });
    const { getByRole, getByText, findByRole, queryByText, queryByRole } =
      mount(
        <AttachmentViewer
          attachment={attachment}
          related={[undefined, jest.fn()]}
          showMeta
          onViewRecord={undefined}
        />
      );
    expect(getByText(url)).toBeVisible();
    const link = getByRole('link', { name: 'Open Media' });
    expect(link).toHaveAttribute('href', url);
    expect(link).toHaveAttribute('target', '_blank');
    fireEvent.error(getByRole('img'));
    const preview = await findByRole('img', { name: page.title });
    expect(preview).toHaveAttribute('src', resolvedThumbnail);
    expect(preview).toHaveAttribute('referrerpolicy', 'no-referrer');
    fireEvent.load(preview);
    expect(getByRole('link')).toBe(link);
    expect(getByText(page.title)).toBeVisible();
    expect(getByText(page.description)).toBeVisible();
    expect(getByRole('img', { name: '' })).toHaveAttribute('src', page.favicon);
    expect(attachment.get('title')).toBe('museum.example');

    const newUrl = 'https://external.example/image/42';
    await act(() => attachment.set('resourceURL', newUrl));
    expect(queryByText(url)).not.toBeInTheDocument();
    expect(queryByText(page.title)).not.toBeInTheDocument();
    expect(queryByText(page.description)).not.toBeInTheDocument();
    expect(queryByRole('img', { name: '' })).not.toBeInTheDocument();
    expect(getByRole('img')).toHaveAttribute('src', newUrl);
    expect(getByRole('link')).toHaveAttribute('href', newUrl);
    expect(thumbnailResponse).toHaveBeenCalledTimes(1);
  });

  test('keeps the same toolbar when only page text is available', async () => {
    thumbnailResponse.mockReturnValueOnce({
      thumbnail: null,
      title: 'Page without a photograph',
      description: 'Specimen details',
    });
    const url = 'https://external.example/no-image';
    const attachment = new tables.Attachment.Resource({
      ...testAttachment,
      attachmentLocation: null,
      resourceURL: url,
    });
    const toggle = jest.fn();
    const { getByRole, getByText, findByText, queryByRole, user } = mount(
      <AttachmentViewer
        attachment={attachment}
        related={[undefined, jest.fn()]}
        showMeta
        onToggleSidebar={toggle}
        onViewRecord={undefined}
      />
    );
    const link = getByRole('link');
    const copy = getByRole('button', { name: commonText.copyToClipboard() });
    const hide = getByRole('button', { name: 'Hide Form' });
    hide.focus();
    fireEvent.error(getByRole('img'));
    expect(await findByText('Page without a photograph')).toBeVisible();
    expect(getByText('Specimen details')).toBeVisible();
    expect(getByRole('link')).toBe(link);
    expect(getByRole('button', { name: commonText.copyToClipboard() })).toBe(
      copy
    );
    expect(hide).toHaveFocus();
    expect(queryByRole('img')).not.toBeInTheDocument();
    expect(getByText(url)).toBeVisible();
    expect(getByRole('link')).toHaveAttribute('href', url);
    expect(hide).toHaveAttribute('aria-expanded', 'true');
    await user.click(hide);
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  test('keeps page text and actions when its image and site icon fail to decode', async () => {
    thumbnailResponse.mockReturnValueOnce({
      thumbnail: resolvedThumbnail,
      description: 'Museum collections',
      favicon: 'data:image/x-icon;base64,aWNvbg==',
    });
    const url = 'https://museum.example/media/37';
    const attachment = new tables.Attachment.Resource({
      ...testAttachment,
      attachmentLocation: null,
      resourceURL: url,
      title: 'My reference',
    });
    const { getByRole, findByText, getByText, queryByRole } = mount(
      <AttachmentViewer
        attachment={attachment}
        related={[undefined, jest.fn()]}
        showMeta={false}
        onViewRecord={undefined}
      />
    );
    fireEvent.error(getByRole('img'));
    expect(await findByText('Museum collections')).toBeVisible();
    fireEvent.error(getByRole('img', { name: '' }));
    fireEvent.error(getByRole('img'));
    expect(getByText('My reference')).toBeVisible();
    expect(getByText('Museum collections')).toBeVisible();
    expect(getByText(attachmentsText.linkedMedia())).toBeVisible();
    expect(queryByRole('img', { name: '' })).not.toBeInTheDocument();
    expect(getByRole('link')).toHaveAttribute('href', url);
    expect(thumbnailResponse).toHaveBeenCalledTimes(1);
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

  test('opens the related record for an external attachment', async () => {
    overrideAttachmentServerStatus('unavailable');
    const handleViewRecord = jest.fn();
    const attachment = new tables.Attachment.Resource({
      ...testAttachment,
      attachmentlocation: null,
      resourceurl: 'https://external.example/record.jpg',
    });
    const related = new tables.CollectionObjectAttachment.Resource(
      testCollectionObjectAttachment
    );
    const { getByRole, queryByRole, user } = mount(
      <LoadingContext.Provider value={f.void}>
        <AttachmentViewer
          attachment={attachment}
          related={[related, jest.fn()]}
          showMeta
          onViewRecord={handleViewRecord}
        />
      </LoadingContext.Provider>
    );

    await user.click(getByRole('button', { name: /Collection Object/i }));
    await waitFor(() =>
      expect(handleViewRecord).toHaveBeenCalledWith(
        tables.CollectionObject,
        51_731
      )
    );
    expect(queryByRole('link', { name: /Download/i })).not.toBeInTheDocument();
  });

  test.each([
    [null, true],
    [1, false],
  ])(
    'hides the record action without a table or callback (%s, %s)',
    (tableId, hasCallback) => {
      const attachment = new tables.Attachment.Resource({
        ...testAttachment,
        tableID: tableId,
        attachmentLocation: null,
        resourceURL: 'https://external.example/no-action.jpg',
      });
      const { queryByRole } = mount(
        <AttachmentViewer
          attachment={attachment}
          related={[undefined, jest.fn()]}
          showMeta
          onViewRecord={hasCallback ? jest.fn() : undefined}
        />
      );

      expect(
        queryByRole('button', { name: /Collection Object/i })
      ).not.toBeInTheDocument();
    }
  );

  test('keeps managed file actions and zoom accessible with the form collapsed', async () => {
    const url = '/assets/fileget?filename=image.jpg&downloadname=photo.jpg';
    jest
      .spyOn(Attachments, 'useAttachmentServerStatus')
      .mockReturnValue('available');
    jest.spyOn(Attachments, 'fetchOriginalUrl').mockResolvedValue(url);
    const { findByRole, getByRole, getByText, user } = mount(
      <AttachmentViewer
        attachment={new tables.Attachment.Resource(testAttachment)}
        related={[undefined, jest.fn()]}
        showMeta={false}
        onToggleSidebar={jest.fn()}
        onViewRecord={undefined}
      />
    );
    const image = await findByRole('img');
    fireEvent.load(image);
    const download = getByRole('link', { name: /download/iu });
    expect(download).toHaveAttribute('download', 'photo.jpg');
    expect(download).toHaveAttribute(
      'href',
      '/attachment_gw/proxy/?filename=image.jpg&downloadname=photo.jpg'
    );
    expect(
      getByRole('link', { name: commonText.openInNewTab() })
    ).toHaveAttribute('href', url);
    const scale = getByText('100%');
    // The global transform transition would interpolate every pointer move.
    expect(image.parentElement).toHaveStyle({ transition: 'none' });
    await user.click(getByRole('button', { name: commonText.zoom() }));
    expect(scale).not.toHaveTextContent('100%');
    await user.click(getByRole('button', { name: commonText.reset() }));
    expect(scale).toHaveTextContent('100%');
    await user.dblClick(image.parentElement!);
    expect(scale).not.toHaveTextContent('100%');
  });

  test('keeps managed-file controls alongside the record action', async () => {
    jest
      .spyOn(Attachments, 'useAttachmentServerStatus')
      .mockReturnValue('available');
    overrideAttachmentSettings({
      ...attachmentSettings,
      read: 'https://assets.example/fileget',
      token_required_for_get: false,
    });
    const attachment = new tables.Attachment.Resource(testAttachment);
    const { findByRole, getByRole } = mount(
      <AttachmentViewer
        attachment={attachment}
        related={[undefined, jest.fn()]}
        showMeta
        onViewRecord={jest.fn()}
      />
    );

    expect(await findByRole('link', { name: /Download/i })).toHaveAttribute(
      'href',
      expect.stringContaining('/attachment_gw/proxy/')
    );
    expect(getByRole('link', { name: /Open in new tab/i })).toBeInTheDocument();
    expect(
      getByRole('button', { name: /Collection Object/i })
    ).toBeInTheDocument();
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
    const { getByLabelText, getByRole } = mount(
      <Thumbnail attachment={attachment} thumbnail={thumbnail} />
    );

    fireEvent.error(getByLabelText(attachment.title, { selector: 'video' }));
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
      await resolveExternalPreview(url);
      now.mockReturnValue(1000 + 24 * 60 * 60 * 1000 - 1);
      await resolveExternalPreview(url);
      expect(thumbnailResponse).toHaveBeenCalledTimes(1);
      now.mockReturnValue(1000 + 24 * 60 * 60 * 1000);
      await resolveExternalPreview(url);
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
      resolveExternalPreview(urls[0]),
      resolveExternalPreview(urls[0]),
    ]);
    expect(thumbnailResponse).toHaveBeenCalledTimes(1);
    for (const url of urls.slice(1)) await resolveExternalPreview(url);
    await resolveExternalPreview(urls[100]);
    expect(thumbnailResponse).toHaveBeenCalledTimes(101);
    await resolveExternalPreview(urls[0]);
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
      await expect(resolveExternalPreview(url)).resolves.toEqual({
        thumbnail: resolvedThumbnail,
      });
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
