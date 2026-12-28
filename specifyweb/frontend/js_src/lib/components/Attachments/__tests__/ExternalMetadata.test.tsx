import { fireEvent } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { attachmentsText } from '../../../localization/attachments';
import { commonText } from '../../../localization/common';
import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { Http } from '../../../utils/ajax/definitions';
import { f } from '../../../utils/functools';
import { LoadingContext } from '../../Core/Contexts';
import { tables } from '../../DataModel/tables';
import * as crash from '../../Errors/Crash';
import {
  SetUnloadProtectsContext,
  UnloadProtectsContext,
} from '../../Router/UnloadProtect';
import {
  attachmentSettingsPromise,
  overrideAttachmentServerStatus,
} from '../attachments';
import { AttachmentDialog } from '../Dialog';
import { AttachmentViewer } from '../Viewer';
import { testAttachment, testCollectionObjectAttachment } from './utils';

requireContext();
overrideAjax('/attachment_gw/health/', '', { responseCode: Http.NO_CONTENT });
overrideAjax(
  '/attachment_gw/external_thumbnail/',
  { thumbnail: null },
  { method: 'POST' }
);
const url = 'https://example.org/articles/field-guide.html?ref=collection';

beforeEach(async () => {
  await attachmentSettingsPromise;
  overrideAttachmentServerStatus('available');
});

afterEach(() => jest.restoreAllMocks());

// Exercise the real form parser and its check that the view matches the record.
for (const name of ['ObjectAttachment', 'CollectionObjectAttachment']) {
  const generic = name === 'ObjectAttachment';
  const fields = generic
    ? ['title']
    : ['origFilename', 'title', 'attachmentLocation', 'credit'];
  overrideAjax(`/context/view.json?name=${name}&quiet=`, {
    name,
    altviews: { edit: { name, viewdef: name, mode: 'edit' } },
    viewdefs: {
      [name]: `<viewdef type="form" class="edu.ku.brc.specify.datamodel.${generic ? 'Attachment' : name}">
        <columnDef>p,5dlu,p:g</columnDef>
        <rows>${fields
          .map(
            (field) => `
          <row>
            <cell type="label" labelfor="${field}"/>
            <cell type="field" name="${generic ? '' : 'attachment.'}${field}" id="${field}" uitype="text"/>
          </row>`
          )
          .join('')}</rows>
      </viewdef>`,
    },
  });
}

function mountMetadata(filename: string) {
  const attachment = new tables.Attachment.Resource({
    title: 'Field guide',
    resourceURL: url,
    tableID: tables.CollectionObject.tableId,
    origFilename: filename,
    credit: 'Curator',
  });
  const related = new tables.CollectionObjectAttachment.Resource();
  related.set('attachment', attachment);
  const result = mount(
    <LoadingContext.Provider value={f.void}>
      <MemoryRouter>
        <UnloadProtectsContext.Provider value={[]}>
          <form>
            <AttachmentViewer
              attachment={attachment}
              editable
              related={[related, jest.fn()]}
              showMeta
              onViewRecord={undefined}
            />
          </form>
        </UnloadProtectsContext.Provider>
      </MemoryRouter>
    </LoadingContext.Provider>
  );
  return { ...result, attachment, related };
}

test('shows the link without repeating a legacy URL as a filename', async () => {
  const { attachment, getByRole, findByRole, queryByRole, findByText } =
    mountMetadata(url);
  fireEvent.error(getByRole('img'));
  expect(await findByText(attachmentsText.linkedMedia())).toBeVisible();
  expect(
    getByRole('link', { name: attachmentsText.openExternalResource() })
  ).toHaveAttribute('href', url);
  expect(await findByRole('textbox', { name: /title/iu })).toHaveValue(
    'Field guide'
  );
  expect(await findByRole('textbox', { name: /credit/iu })).toHaveValue(
    'Curator'
  );
  expect(queryByRole('textbox', { name: /filename/iu })).toBeNull();
  expect(queryByRole('textbox', { name: /attachment location/iu })).toBeNull();
  expect(attachment.get('origFilename')).toBe(url);
});

test('retains a distinct filename on a linked attachment', async () => {
  const { attachment, related, findByRole, user } =
    mountMetadata('catalogue.pdf');
  expect(await findByRole('textbox', { name: /filename/iu })).toHaveValue(
    'catalogue.pdf'
  );
  await user.click(
    await findByRole('button', { name: attachmentsText.editMediaUrl() })
  );
  const input = await findByRole('textbox', {
    name: attachmentsText.externalResourceUrl(),
  });
  await user.clear(input);
  await user.type(input, 'http://archive.example/revised.pdf{Enter}');
  expect(attachment.get('resourceURL')).toBe(
    'http://archive.example/revised.pdf'
  );
  expect(attachment.get('origFilename')).toBe('catalogue.pdf');
  expect(attachment.get('title')).toBe('Field guide');
  expect(related.needsSaved).toBe(true);
});

const nextUrl = 'https://museum.example/scan.jpg';
overrideAjax(
  testCollectionObjectAttachment.resource_uri,
  {
    ...testCollectionObjectAttachment,
    attachment: {
      ...testAttachment,
      resourceURL: nextUrl,
      attachmentLocation: null,
      version: 1,
    },
  },
  { method: 'PUT', body: expect.stringContaining(`"resourceurl":"${nextUrl}"`) }
);

test('opens the gallery before the relationship loads and saves through it once available', async () => {
  const softFail = jest.spyOn(crash, 'softFail');
  const attachment = {
    ...testAttachment,
    resourceURL: url,
    attachmentLocation: null,
  };
  const data = { ...testCollectionObjectAttachment, attachment };
  const related = new tables.CollectionObjectAttachment.Resource(data);
  const handleChange = jest.fn();
  const dialog = (parent?: typeof related) => (
    <LoadingContext.Provider value={f.void}>
      <MemoryRouter>
        <UnloadProtectsContext.Provider value={[]}>
          <SetUnloadProtectsContext.Provider value={f.void}>
            <AttachmentDialog
              attachment={attachment}
              related={[parent, jest.fn()]}
              onChange={handleChange}
              onClose={jest.fn()}
              onNext={undefined}
              onPrevious={undefined}
              onViewRecord={jest.fn()}
            />
          </SetUnloadProtectsContext.Provider>
        </UnloadProtectsContext.Provider>
      </MemoryRouter>
    </LoadingContext.Provider>
  );
  const { user, findByRole, getByRole, rerender } = mount(dialog());
  expect(await findByRole('textbox', { name: /title/iu })).toHaveValue(
    attachment.title
  );
  rerender(dialog(related));
  expect(await findByRole('textbox', { name: /credit/iu })).toBeVisible();
  expect(softFail).not.toHaveBeenCalled();
  await user.click(
    await findByRole('button', { name: attachmentsText.editMediaUrl() })
  );
  const input = getByRole('textbox', {
    name: attachmentsText.externalResourceUrl(),
  });
  await user.clear(input);
  await user.type(input, `${nextUrl}{Enter}`);
  expect(related.getDependentResource('attachment')?.get('resourceURL')).toBe(
    url
  );
  await user.click(getByRole('button', { name: commonText.save() }));
  expect(handleChange).toHaveBeenCalledWith(
    expect.objectContaining({ resourceURL: nextUrl, version: 1 })
  );
});
