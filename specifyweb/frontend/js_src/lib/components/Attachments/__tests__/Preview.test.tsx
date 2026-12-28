import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import React from 'react';

import { attachmentsText } from '../../../localization/attachments';
import { commonText } from '../../../localization/common';
import { overrideAjax } from '../../../tests/ajax';
import attachmentSettings from '../../../tests/ajax/static/context/attachment_settings.json';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { Http } from '../../../utils/ajax/definitions';
import { f } from '../../../utils/functools';
import { LoadingContext } from '../../Core/Contexts';
import type { SerializedResource } from '../../DataModel/helperTypes';
import { tables } from '../../DataModel/tables';
import type { Attachment } from '../../DataModel/types';
import * as Copy from '../../Molecules/Copy';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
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
  ResourceView: (): null => null,
}));

requireContext();

const healthCheckUrl = '/attachment_gw/health/';
const rootRelativeReadUrl = '/mockAssetServer/fileget';
const healthResponse = jest.fn(() => '');
const resolvedThumbnail = 'data:image/png;base64,dGVzdA==';
const firstFrameTime = 0.001;
const thumbnailSize = 78;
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

function linkedMedia(resourceURL: string, title = 'Field recording') {
  return {
    ...testAttachment,
    attachmentLocation: null,
    mimeType: null,
    resourceURL,
    title,
  };
}

type ViewerProps = React.ComponentProps<typeof AttachmentViewer>;

function mountViewer(
  data: SerializedResource<Attachment>,
  props: Partial<Omit<ViewerProps, 'attachment'>> = {}
): {
  readonly user: ReturnType<typeof mount>['user'];
  readonly attachment: ViewerProps['attachment'];
} {
  // The health endpoint in this suite simulates an unavailable asset server.
  if (data.attachmentLocation !== null)
    jest
      .spyOn(Attachments, 'useAttachmentServerStatus')
      .mockReturnValue('available');
  const attachment = new tables.Attachment.Resource(data);
  const { user } = mount(
    <LoadingContext.Provider value={f.void}>
      <UnloadProtectsContext.Provider value={[]}>
        <AttachmentViewer
          attachment={attachment}
          related={[undefined, jest.fn()]}
          showMeta={false}
          onViewRecord={undefined}
          {...props}
        />
      </UnloadProtectsContext.Provider>
    </LoadingContext.Provider>
  );
  return { user, attachment };
}

async function mountThumbnail(
  attachment: SerializedResource<Attachment>,
  originalUrl?: string
): ReturnType<typeof fetchThumbnail> {
  const thumbnail = await fetchThumbnail(attachment, thumbnailSize);
  mount(
    <Thumbnail
      attachment={attachment}
      originalUrl={originalUrl}
      thumbnail={thumbnail}
    />
  );
  return thumbnail;
}

function loadMetadata(element: HTMLElement): void {
  Object.defineProperties(element, {
    duration: { value: 15 },
    readyState: { value: HTMLMediaElement.HAVE_METADATA },
  });
  fireEvent.loadedMetadata(element);
}

describe('Video previews', () => {
  const videoAttachment = linkedMedia(
    'https://media.example/sample-vertical-15s.MP4?v=2#t=3',
    'Field video'
  );

  test('shows a muted, clickable still in the gallery for direct video links', async () => {
    overrideAttachmentServerStatus('unavailable');
    const open = jest.fn();
    const { user } = mount(
      <AttachmentPreview attachment={videoAttachment} onOpen={open} />
    );
    const frame = await screen.findByLabelText(videoAttachment.title, {
      selector: 'video',
    });
    expect(frame).toHaveAttribute('src', videoAttachment.resourceURL);
    expect(frame).toHaveAttribute('preload', 'metadata');
    expect(frame).toHaveProperty('muted', true);
    expect(frame).not.toHaveAttribute('controls');
    expect(frame).not.toHaveAttribute('autoplay');
    await user.click(
      screen.getByRole('button', { name: videoAttachment.title })
    );
    expect(open).toHaveBeenCalledTimes(1);
  });

  test('preserves video timestamps and bypasses image and page requests for MP4 links', () => {
    const url = videoAttachment.resourceURL;
    mountViewer(videoAttachment);
    const player = screen.getByLabelText(videoAttachment.title, {
      selector: 'video',
    });
    expect(player).toHaveAttribute('src', url);
    expect(player).toHaveAttribute('playsinline');
    loadMetadata(player);
    expect(player).toHaveProperty('currentTime', 0);
    expect(screen.getByRole('link')).toHaveAttribute('href', url);
    expect(thumbnailResponse).not.toHaveBeenCalled();
  });

  test('previews videos identified by the server and falls back if decoding fails', async () => {
    thumbnailResponse.mockReturnValueOnce({
      thumbnail: null,
      mediaType: 'video',
    });
    const url = 'https://media.example/recording/7';
    const attachment = linkedMedia(url);
    const thumbnail = await mountThumbnail(attachment);
    fireEvent.error(screen.getByRole('img'));
    const frame = await screen.findByLabelText(attachment.title, {
      selector: 'video',
    });
    expect(frame).toHaveAttribute('src', url);
    expect(frame).toHaveStyle({ width: '78px', height: '78px' });
    loadMetadata(frame);
    expect(frame).toHaveProperty('currentTime', firstFrameTime);
    fireEvent.error(frame);
    expect(screen.getByRole('img')).toHaveAttribute(
      'src',
      thumbnail?.externalFallback
    );
    expect(healthResponse).not.toHaveBeenCalled();
  });

  test('reuses the managed video URL and restores its icon on decode failure', async () => {
    const url = '/assets/fileget?fileName=recording.mp4';
    const attachment = { ...testAttachment, mimeType: 'video/mp4' };
    const thumbnail = await mountThumbnail(attachment, url);
    const frame = screen.getByLabelText(attachment.title, {
      selector: 'video',
    });
    expect(frame).toHaveAttribute('src', url);
    fireEvent.error(frame);
    expect(screen.getByRole('img')).toHaveAttribute('src', thumbnail?.src);
    expect(healthResponse).not.toHaveBeenCalled();
    expect(thumbnailResponse).not.toHaveBeenCalled();
  });
});

describe('Thumbnail', () => {
  test('shows an external image in the gallery when the asset server is unavailable', async () => {
    overrideAttachmentServerStatus('unavailable');
    const url = 'https://external.example/gallery-image.jpg';
    mount(
      <AttachmentPreview attachment={linkedMedia(url)} onOpen={jest.fn()} />
    );
    await waitFor(() =>
      expect(screen.getByRole('img')).toHaveAttribute('src', url)
    );
    expect(screen.getByRole('button')).toBeInTheDocument();
  });

  test('shows an external image and its link in the viewer without an asset server', () => {
    overrideAttachmentServerStatus('unavailable');
    const url = 'https://external.example/viewer-image.jpg';
    mountViewer(linkedMedia(url));
    expect(screen.getByRole('img')).toHaveAttribute('src', url);
    fireEvent.load(screen.getByRole('img'));
    expect(thumbnailResponse).not.toHaveBeenCalled();
    const link = screen.getByRole('link', { name: 'Open Media' });
    expect(link).toHaveAttribute('href', url);
    expect(link).toHaveAttribute('target', '_blank');
  });

  test('copies the full external URL and keeps the preview when its title changes', async () => {
    const copy = jest.spyOn(Copy, 'copyTextToClipboard').mockResolvedValue();
    const queryLength = 50;
    const url = `https://example.org/images?q=${'abc'.repeat(queryLength)}&size=large`;
    const { attachment, user } = mountViewer(linkedMedia(url));
    const image = screen.getByRole('img');
    expect(screen.getByText(url)).toHaveAttribute('title', url);
    await user.click(
      screen.getByRole('button', { name: commonText.copyToClipboard() })
    );
    expect(copy).toHaveBeenCalledWith(url);
    expect(
      screen.getByRole('button', { name: commonText.copied() })
    ).toBeVisible();
    await act(() => attachment.set('title', 'Highland cattle'));
    expect(screen.getByText('Highland cattle')).toBeVisible();
    expect(screen.getByRole('img', { name: 'Highland cattle' })).toBe(image);
    expect(
      screen.getByRole('button', { name: commonText.zoom() })
    ).toBeEnabled();
  });

  test.each(['audio', 'video'] as const)(
    'plays direct %s links on demand and retains the link if playback fails',
    async (mediaType) => {
      const url = `https://example.org/media/${mediaType}/42`;
      thumbnailResponse.mockReturnValueOnce({ thumbnail: null, mediaType });
      mountViewer(linkedMedia(url));
      fireEvent.error(screen.getByRole('img'));
      const player = await screen.findByLabelText('Field recording', {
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
      expect(screen.getByText(attachmentsText.linkedMedia())).toBeVisible();
      expect(
        screen.getByRole('link', {
          name: attachmentsText.openExternalResource(),
        })
      ).toHaveAttribute('href', url);
    }
  );

  const page = {
    thumbnail: resolvedThumbnail,
    title: 'Specimen 7727',
    description: '3D scan of a fossil skull.',
    favicon: 'data:image/png;base64,aWNvbg==',
  };

  test('shows rich page details without exposing editing in a read-only viewer', async () => {
    thumbnailResponse.mockReturnValueOnce(page);
    const { attachment } = mountViewer(
      linkedMedia('https://museum.example/records/7727', 'museum.example')
    );
    fireEvent.error(screen.getByRole('img'));
    const preview = await screen.findByRole('img', { name: page.title });
    expect(preview).toHaveAttribute('src', resolvedThumbnail);
    expect(preview).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(screen.getByText(page.title)).toBeVisible();
    expect(screen.getByText(page.description)).toBeVisible();
    expect(screen.getByRole('img', { name: '' })).toHaveAttribute(
      'src',
      page.favicon
    );
    expect(attachment.get('title')).toBe('museum.example');
    expect(
      screen.queryByRole('button', { name: attachmentsText.editMediaUrl() })
    ).not.toBeInTheDocument();
  });

  test('keeps the viewer link and media preview in sync when the URL changes', async () => {
    const url = 'https://museum.example/models/7727';
    thumbnailResponse.mockReturnValueOnce(page);
    const { attachment, user } = mountViewer(
      { ...linkedMedia(url, 'museum.example'), origFilename: url },
      { editable: true }
    );
    fireEvent.error(screen.getByRole('img'));
    await screen.findByText(page.title);
    const address = 'external.example/image/fossil.jpg?view=1#top';
    await user.click(
      screen.getByRole('button', { name: attachmentsText.editMediaUrl() })
    );
    const input = screen.getByRole('textbox', {
      name: attachmentsText.externalResourceUrl(),
    });
    expect(input).toHaveValue(url);
    await user.clear(input);
    await user.paste(address);
    await user.click(screen.getByRole('button', { name: commonText.apply() }));
    expect(attachment.get('title')).toBe('external.example');
    expect(attachment.get('origFilename')).toBe('fossil.jpg');
    expect(screen.queryByText(url)).not.toBeInTheDocument();
    expect(screen.queryByText(page.title)).not.toBeInTheDocument();
    expect(screen.queryByText(page.description)).not.toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAttribute(
      'src',
      `https://${address}`
    );
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      `https://${address}`
    );
    expect(thumbnailResponse).toHaveBeenCalledTimes(1);
  });

  test('keeps the original URL and preview when an invalid edit is canceled', async () => {
    const url = 'https://museum.example/image.jpg';
    const { attachment, user } = mountViewer(linkedMedia(url), {
      editable: true,
    });
    const image = screen.getByRole('img');
    const [edit, copy] = screen.getAllByRole('button');
    expect(edit).toHaveAccessibleName(attachmentsText.editMediaUrl());
    expect(copy).toHaveAccessibleName(commonText.copyToClipboard());
    await user.click(edit);
    const input = screen.getByRole('textbox', {
      name: attachmentsText.externalResourceUrl(),
    });
    await user.clear(input);
    await user.type(input, 'ftp://example.org/file{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(
      attachmentsText.invalidExternalResourceUrl()
    );
    await user.click(screen.getByRole('button', { name: commonText.cancel() }));
    expect(attachment.get('resourceURL')).toBe(url);
    expect(attachment.needsSaved).toBe(false);
    expect(screen.getByRole('img')).toBe(image);
  });

  test('keeps the same toolbar when only page text is available', async () => {
    thumbnailResponse.mockReturnValueOnce({
      thumbnail: null,
      title: 'Page without a photograph',
      description: 'Specimen details',
    });
    const url = 'https://external.example/no-image';
    mountViewer(linkedMedia(url), {
      showMeta: true,
      onToggleSidebar: jest.fn(),
    });
    const link = screen.getByRole('link');
    const copy = screen.getByRole('button', {
      name: commonText.copyToClipboard(),
    });
    const hide = screen.getByRole('button', { name: 'Hide Form' });
    hide.focus();
    fireEvent.error(screen.getByRole('img'));
    expect(await screen.findByText('Page without a photograph')).toBeVisible();
    expect(screen.getByText('Specimen details')).toBeVisible();
    expect(screen.getByRole('link')).toBe(link);
    expect(
      screen.getByRole('button', { name: commonText.copyToClipboard() })
    ).toBe(copy);
    expect(hide).toHaveFocus();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  test('keeps page text and actions when its image and site icon fail to decode', async () => {
    thumbnailResponse.mockReturnValueOnce({
      thumbnail: resolvedThumbnail,
      description: 'Museum collections',
      favicon: 'data:image/x-icon;base64,aWNvbg==',
    });
    const url = 'https://museum.example/media/37';
    mountViewer(linkedMedia(url, 'My reference'));
    fireEvent.error(screen.getByRole('img'));
    expect(await screen.findByText('Museum collections')).toBeVisible();
    fireEvent.error(screen.getByRole('img', { name: '' }));
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByText('My reference')).toBeVisible();
    expect(screen.getByText('Museum collections')).toBeVisible();
    expect(screen.getByText(attachmentsText.linkedMedia())).toBeVisible();
    expect(screen.queryByRole('img', { name: '' })).not.toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', url);
    expect(thumbnailResponse).toHaveBeenCalledTimes(1);
  });

  test('opens the related record for an external attachment', async () => {
    overrideAttachmentServerStatus('unavailable');
    const handleViewRecord = jest.fn();
    const related = new tables.CollectionObjectAttachment.Resource(
      testCollectionObjectAttachment
    );
    const { user } = mountViewer(
      linkedMedia('https://external.example/record.jpg'),
      {
        related: [related, jest.fn()],
        showMeta: true,
        onViewRecord: handleViewRecord,
      }
    );

    await user.click(
      screen.getByRole('button', { name: /collection object/iu })
    );
    await waitFor(() =>
      expect(handleViewRecord).toHaveBeenCalledWith(
        tables.CollectionObject,
        51_731
      )
    );
    expect(
      screen.queryByRole('link', { name: /download/iu })
    ).not.toBeInTheDocument();
  });

  test.each([
    [null, true],
    [1, false],
  ])(
    'hides the record action without a table or callback (%s, %s)',
    (tableId, hasCallback) => {
      mountViewer(
        {
          ...linkedMedia('https://external.example/no-action.jpg'),
          tableID: tableId,
        },
        { showMeta: true, onViewRecord: hasCallback ? jest.fn() : undefined }
      );

      expect(
        screen.queryByRole('button', { name: /collection object/iu })
      ).not.toBeInTheDocument();
    }
  );

  test('keeps managed file actions and zoom accessible with the form collapsed', async () => {
    const url = '/assets/fileget?filename=image.jpg&downloadname=photo.jpg';
    jest.spyOn(Attachments, 'fetchOriginalUrl').mockResolvedValue(url);
    const { user } = mountViewer(testAttachment, {
      onToggleSidebar: jest.fn(),
    });
    const image = await screen.findByRole('img');
    fireEvent.load(image);
    const download = screen.getByRole('link', { name: /download/iu });
    expect(download).toHaveAttribute('download', 'photo.jpg');
    expect(download).toHaveAttribute(
      'href',
      '/attachment_gw/proxy/?filename=image.jpg&downloadname=photo.jpg'
    );
    expect(
      screen.getByRole('link', { name: commonText.openInNewTab() })
    ).toHaveAttribute('href', url);
    const scale = screen.getByText('100%');
    // The global transform transition would interpolate every pointer move.
    expect(image.parentElement).toHaveStyle({ transition: 'none' });
    await user.click(screen.getByRole('button', { name: commonText.zoom() }));
    expect(scale).not.toHaveTextContent('100%');
    await user.click(screen.getByRole('button', { name: commonText.reset() }));
    expect(scale).toHaveTextContent('100%');
    await user.dblClick(image.parentElement!);
    expect(scale).not.toHaveTextContent('100%');
  });

  test('keeps managed-file controls alongside the record action', async () => {
    overrideAttachmentSettings({
      ...attachmentSettings,
      read: 'https://assets.example/fileget',
      token_required_for_get: false,
    });
    mountViewer(testAttachment, {
      showMeta: true,
      onViewRecord: jest.fn(),
    });

    expect(
      await screen.findByRole('link', { name: /download/iu })
    ).toHaveAttribute('href', expect.stringContaining('/attachment_gw/proxy/'));
    expect(
      screen.getByRole('link', { name: commonText.openInNewTab() })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /collection object/iu })
    ).toBeInTheDocument();
  });

  test('falls back to the media icon if a resolved thumbnail fails', async () => {
    const thumbnail = await mountThumbnail(
      linkedMedia('https://external.example/landing-page-unique')
    );
    fireEvent.error(screen.getByRole('img'));
    await waitFor(() =>
      expect(screen.getByRole('img')).toHaveAttribute('src', resolvedThumbnail)
    );
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByRole('img')).toHaveAttribute(
      'src',
      thumbnail?.externalFallback
    );
  });

  test('falls back to the icon if a direct video has no alternative preview', async () => {
    thumbnailResponse.mockReturnValueOnce({ thumbnail: null });
    const attachment = linkedMedia('https://external.example/no-preview.mp4');
    const thumbnail = await mountThumbnail(attachment);
    fireEvent.error(
      screen.getByLabelText(attachment.title, { selector: 'video' })
    );
    await waitFor(() => expect(thumbnailResponse).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('img')).toHaveAttribute(
      'src',
      thumbnail?.externalFallback
    );
  });

  test('expires resolved thumbnails after 24 hours', async () => {
    const day = 86_400_000;
    const now = jest.spyOn(Date, 'now').mockReturnValue(0);
    const url = 'https://external.example/cache-expiry';
    await resolveExternalPreview(url);
    now.mockReturnValue(day - 1);
    await resolveExternalPreview(url);
    expect(thumbnailResponse).toHaveBeenCalledTimes(1);
    now.mockReturnValue(day);
    await resolveExternalPreview(url);
    expect(thumbnailResponse).toHaveBeenCalledTimes(2);
  });

  test('evicts old thumbnail cache entries and reuses recent requests', async () => {
    const capacity = 100;
    const urls = Array.from(
      { length: capacity + 1 },
      (_, index) => `https://external.example/bounded-cache-${index}`
    );
    await Promise.all([
      resolveExternalPreview(urls[0]),
      resolveExternalPreview(urls[0]),
    ]);
    expect(thumbnailResponse).toHaveBeenCalledTimes(1);
    await Promise.all(urls.slice(1).map(resolveExternalPreview));
    await resolveExternalPreview(urls[capacity]);
    expect(thumbnailResponse).toHaveBeenCalledTimes(urls.length);
    await resolveExternalPreview(urls[0]);
    expect(thumbnailResponse).toHaveBeenCalledTimes(urls.length + 1);
  });

  test('uses the icon when resolution fails and retries on a later request', async () => {
    thumbnailResponse.mockImplementationOnce(() => {
      throw new Error('unavailable');
    });
    const warning = jest
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    const url = 'https://external.example/retry-preview';
    const thumbnail = await mountThumbnail(linkedMedia(url));
    fireEvent.error(screen.getByRole('img'));
    await waitFor(() => expect(warning).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('img')).toHaveAttribute(
      'src',
      thumbnail?.externalFallback
    );
    await expect(resolveExternalPreview(url)).resolves.toEqual({
      thumbnail: resolvedThumbnail,
    });
    expect(thumbnailResponse).toHaveBeenCalledTimes(2);
  });

  test('reports failed root-relative asset server thumbnails', async () => {
    const thumbnail = await mountThumbnail(testAttachment);
    expect(thumbnail?.src.startsWith(rootRelativeReadUrl)).toBe(true);
    fireEvent.error(screen.getByRole('img'));

    await waitFor(() => expect(healthResponse).toHaveBeenCalledTimes(1));
    expect(consoleError).toHaveBeenCalledTimes(1);
  });
});
