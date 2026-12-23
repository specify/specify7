import { act, fireEvent, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { attachmentsText } from '../../../localization/attachments';
import { commonText } from '../../../localization/common';
import { formsText } from '../../../localization/forms';
import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { Http } from '../../../utils/ajax/definitions';
import {
  attachmentSettingsPromise,
  overrideAttachmentServerStatus,
} from '../../Attachments/attachments';
import * as attachments from '../../Attachments/attachments';
import * as viewer from '../../Attachments/Viewer';
import { LoadingContext } from '../../Core/Contexts';
import type { Collection } from '../../DataModel/specifyTable';
import { tables } from '../../DataModel/tables';
import type { CollectionObjectAttachment } from '../../DataModel/types';
import { attachmentView } from '../../FormParse/webOnlyViews';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { AttachmentsCollection } from '../AttachmentsCollection';
import { IntegratedRecordSelector } from '../IntegratedRecordSelector';

requireContext();
overrideAjax('/attachment_gw/health/', '', { responseCode: Http.NO_CONTENT });
overrideAjax('/context/view.json?name=CollectionObjectAttachment&quiet=', '', {
  responseCode: Http.NO_CONTENT,
});
overrideAjax('/context/view.json?name=ObjectAttachment&quiet=', '', {
  responseCode: Http.NO_CONTENT,
});

function recordAttachments(id: number, filenames: readonly string[]) {
  const record = new tables.CollectionObject.Resource({ id });
  return new tables.CollectionObjectAttachment.DependentCollection(
    {
      related: record,
      field:
        tables.CollectionObjectAttachment.strictGetRelationship(
          'collectionObject'
        ),
    },
    filenames.map((filename, ordinal) => {
      const join = new tables.CollectionObjectAttachment.Resource({ ordinal });
      join.set(
        'attachment',
        new tables.Attachment.Resource({
          attachmentLocation: filename,
          origFilename: filename,
          title: filename,
          mimeType: 'image/jpeg',
        })
      );
      return join;
    })
  ) as Collection<CollectionObjectAttachment>;
}

beforeEach(async () => {
  await attachmentSettingsPromise;
  overrideAttachmentServerStatus('available');
  // Keep the real gallery and cells; only replace external asset retrieval.
  jest
    .spyOn(attachments, 'fetchThumbnail')
    .mockImplementation(async (attachment) => ({
      src: `/test-assets/${attachment.origFilename}`,
      alt: attachment.origFilename ?? '',
      width: 100,
      height: 100,
    }));
  jest.spyOn(attachments, 'fetchOriginalUrl').mockResolvedValue(undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function mountScrolledAttachments(
  collection: Collection<CollectionObjectAttachment>
) {
  jest
    .spyOn(viewer, 'AttachmentViewer')
    .mockImplementation(({ attachment }) => (
      <span>{attachment.get('origFilename')}</span>
    ));
  const result = mount(
    <LoadingContext.Provider value={jest.fn()}>
      <MemoryRouter>
        <UnloadProtectsContext.Provider value={[]}>
          <form aria-label="Collection object">
            <IntegratedRecordSelector
              collection={collection}
              dialog={false}
              formType="form"
              relationship={tables.CollectionObject.strictGetRelationship(
                'collectionObjectAttachments'
              )}
              sortField={undefined}
              viewName={attachmentView}
              onClose={jest.fn()}
            />
          </form>
        </UnloadProtectsContext.Provider>
      </MemoryRouter>
    </LoadingContext.Provider>
  );
  const { getByRole, findByText } = result;
  const first = await findByText('first.jpg');
  const form = getByRole('form');
  const body = first.closest('fieldset')!.lastElementChild!;
  Object.defineProperties(form, {
    clientHeight: { value: 600 },
    scrollHeight: { value: 1600 },
  });
  form.scrollTop = 950;
  Object.defineProperty(body, 'offsetHeight', { value: 550 });
  return { ...result, first, form, body };
}

test('keeps the inline attachment paginator focused and reserves space while paging', async () => {
  const collection = recordAttachments(101, [
    'first.jpg',
    'second.jpg',
    'third.jpg',
  ]);
  const second = collection.models[1];
  const attachment = await second.rgetPromise('attachment');
  let finishLoading!: () => void;
  const delay = new Promise<void>((resolve) => {
    finishLoading = resolve;
  });
  jest.spyOn(second, 'rgetPromise').mockImplementationOnce(async () => {
    await delay;
    return attachment;
  });
  const { first, form, body, findByText, getByRole, user } =
    await mountScrolledAttachments(collection);
  const next = getByRole('button', { name: formsText.goToNextRecord() });
  await user.click(next);
  expect(first).not.toBeInTheDocument();
  expect(next).toHaveFocus();
  expect(body).toHaveStyle({ minHeight: '500px' });
  await act(async () => finishLoading());
  const preview = await findByText('second.jpg');
  expect(body).toContainElement(preview);
  expect(preview.closest('.border')).toHaveProperty('style.minHeight', '');
  expect(body).toHaveStyle({ minHeight: '500px' });
  expect(next).toHaveFocus();

  form.scrollTop = 200;
  fireEvent.scroll(form);
  expect(body).toHaveProperty('style.minHeight', '');
  const number = getByRole('spinbutton');
  await user.click(number);
  await user.clear(number);
  await user.keyboard('3');
  await findByText('third.jpg');
  expect(number).toHaveFocus();
  expect(body).toHaveProperty('style.minHeight', '');
});

test('sizes the empty uploader to its contents when adding and revisiting it', async () => {
  const { body, findByRole, findByText, getByRole, user } =
    await mountScrolledAttachments(
      recordAttachments(101, ['first.jpg', 'second.jpg'])
    );
  const next = getByRole('button', { name: formsText.goToNextRecord() });
  await user.click(next);
  await findByText('second.jpg');
  expect(body).toHaveStyle({ minHeight: '500px' });

  const mediaUrl = { name: attachmentsText.externalResourceUrl() };
  await user.click(getByRole('button', { name: commonText.add() }));
  await findByRole('textbox', mediaUrl);
  expect(body).toHaveProperty('style.minHeight', '');

  await user.click(
    getByRole('button', { name: formsText.goToPreviousRecord() })
  );
  await findByText('second.jpg');
  await user.click(next);
  await findByRole('textbox', mediaUrl);
  expect(body).toHaveProperty('style.minHeight', '');
});

test('opens the CO gallery with all its attachments and excludes another CO', async () => {
  const selected = recordAttachments(101, ['first.jpg', 'second.jpg']);
  const other = recordAttachments(102, ['unrelated.jpg']);
  const { getAllByRole, queryByRole, findByRole, user } = mount(
    <UnloadProtectsContext.Provider value={[]}>
      <AttachmentsCollection collection={selected} />
      <AttachmentsCollection collection={other} />
    </UnloadProtectsContext.Provider>
  );

  expect(queryByRole('dialog')).not.toBeInTheDocument();
  await user.click(
    getAllByRole('button', { name: attachmentsText.attachments() })[0]
  );

  const dialog = await findByRole('dialog');
  const gallery = within(dialog);
  await gallery.findByRole('img', { name: 'first.jpg' });
  await gallery.findByRole('img', { name: 'second.jpg' });
  expect(gallery.getAllByRole('img')).toHaveLength(2);
  expect(
    gallery.queryByRole('img', { name: 'unrelated.jpg' })
  ).not.toBeInTheDocument();

  await user.click(gallery.getByRole('button', { name: commonText.close() }));
  expect(queryByRole('dialog')).not.toBeInTheDocument();

  await user.click(
    getAllByRole('button', { name: attachmentsText.attachments() })[1]
  );
  const otherGallery = within(await findByRole('dialog'));
  await otherGallery.findByRole('img', { name: 'unrelated.jpg' });
  expect(otherGallery.getAllByRole('img')).toHaveLength(1);
  expect(
    otherGallery.queryByRole('img', { name: 'first.jpg' })
  ).not.toBeInTheDocument();
});
