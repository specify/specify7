import { fireEvent } from '@testing-library/react';
import React from 'react';

import { attachmentsText } from '../../../localization/attachments';
import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { Http } from '../../../utils/ajax/definitions';
import { f } from '../../../utils/functools';
import { LoadingContext } from '../../Core/Contexts';
import { tables } from '../../DataModel/tables';
import { userPreferences } from '../../Preferences/userPreferences';
import {
  attachmentSettingsPromise,
  overrideAttachmentServerStatus,
} from '../attachments';
import { AttachmentsPlugin } from '../Plugin';

jest.mock('../../Forms/ResourceView', () => ({
  ...jest.requireActual('../../Forms/ResourceView'),
  ResourceView: (): JSX.Element => <input aria-label="Attachment title" />,
}));

requireContext();
overrideAjax('/attachment_gw/health/', '', { responseCode: Http.NO_CONTENT });

let originalPreferences: ReturnType<typeof userPreferences.getRaw>;
beforeEach(async () => {
  await attachmentSettingsPromise;
  overrideAttachmentServerStatus('available');
  originalPreferences = userPreferences.getRaw();
});
afterEach(() => userPreferences.setRaw(originalPreferences));

function attachmentPage(name: string, id?: number): JSX.Element {
  const resource = new tables.Attachment.Resource({
    id,
    title: name,
    resourceURL: `https://example.org/${name}`,
  });
  return (
    <LoadingContext.Provider value={f.void}>
      <AttachmentsPlugin resource={resource} />
    </LoadingContext.Provider>
  );
}

test.each([false, true])(
  'keeps the chosen metadata visibility when paging (collapse by default: %s)',
  async (initiallyCollapsed) => {
    userPreferences.setRaw({
      attachments: { behavior: { collapseFormByDefault: initiallyCollapsed } },
    });
    const { findByRole, findByText, getByRole, rerender, user } = mount(
      attachmentPage('first', 1)
    );
    const toggle = await findByRole('button', {
      name: initiallyCollapsed
        ? attachmentsText.showForm()
        : attachmentsText.hideForm(),
    });
    await user.click(toggle);
    rerender(attachmentPage('second', 2));
    await findByText('https://example.org/second');
    const action = initiallyCollapsed
      ? attachmentsText.hideForm()
      : attachmentsText.showForm();
    expect(getByRole('button', { name: action })).toHaveAttribute(
      'aria-expanded',
      String(initiallyCollapsed)
    );
  }
);

test('keeps focus and the same preview when toggling metadata', async () => {
  const { findByRole, getByRole, user } = mount(attachmentPage('image', 1));
  const toggle = await findByRole('button', {
    name: attachmentsText.hideForm(),
  });
  const image = getByRole('img');
  expect(toggle).toHaveTextContent(/^$/u);
  await user.click(toggle);
  expect(
    getByRole('button', { name: attachmentsText.showForm(), expanded: false })
  ).toBe(toggle);
  expect(toggle).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(
    getByRole('button', { name: attachmentsText.hideForm(), expanded: true })
  ).toHaveFocus();
  expect(getByRole('img')).toBe(image);
});

test('keeps the scroll position when hiding metadata near the end of a form', async () => {
  const { findByRole, getByRole, user } = mount(
    <form aria-label="Collection object">{attachmentPage('image', 1)}</form>
  );
  const toggle = await findByRole('button', {
    name: attachmentsText.hideForm(),
  });
  const form = getByRole('form');
  const viewer = getByRole('group', { name: 'image' });
  Object.defineProperties(form, {
    clientHeight: { value: 600 },
    scrollHeight: { value: 1600 },
  });
  form.scrollTop = 950;
  Object.defineProperty(viewer, 'offsetHeight', { value: 550 });
  await user.click(toggle);
  expect(viewer).toHaveStyle({ minHeight: '500px' });
  form.scrollTop = 200;
  fireEvent.scroll(form);
  expect(viewer).toHaveProperty('style.minHeight', '');
});

test('keeps metadata accessible when viewer controls are disabled', async () => {
  userPreferences.setRaw({
    attachments: {
      behavior: { showControls: false, collapseFormByDefault: true },
    },
  });
  const { findByRole, queryByRole } = mount(attachmentPage('image', 1));
  expect(
    await findByRole('textbox', { name: 'Attachment title' })
  ).toBeVisible();
  expect(
    queryByRole('button', { name: attachmentsText.hideForm() })
  ).not.toBeInTheDocument();
  expect(
    queryByRole('button', { name: attachmentsText.showForm() })
  ).not.toBeInTheDocument();
});

test('shows metadata for a new attachment without changing the saved attachment choice', async () => {
  const saved = attachmentPage('existing', 1);
  const { findByRole, findByText, queryByRole, rerender, user } = mount(saved);
  await user.click(
    await findByRole('button', { name: attachmentsText.hideForm() })
  );
  rerender(attachmentPage('new'));
  expect(
    await findByRole('textbox', { name: 'Attachment title' })
  ).toBeVisible();
  rerender(saved);
  await findByText('https://example.org/existing');
  expect(
    queryByRole('textbox', { name: 'Attachment title' })
  ).not.toBeInTheDocument();
});
