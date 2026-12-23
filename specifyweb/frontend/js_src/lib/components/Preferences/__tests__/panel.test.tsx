import React from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { preferencesText } from '../../../localization/preferences';
import { resourcesText } from '../../../localization/resources';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { PreferencesPanel } from '../index';

requireContext();

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: jest.fn(),
  });
});
afterAll(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
});

function CurrentLocation(): JSX.Element {
  const { pathname, hash } = useLocation();
  return (
    <output aria-label="Current URL">
      {pathname}
      {hash}
    </output>
  );
}

const page = '/specify/global-preferences/';
const formatLink = { name: preferencesText.formatting() };

test('search narrows settings and sections without submitting or losing the current link', async () => {
  const submit = jest.fn();
  const { getByRole, queryByRole, user } = mount(
    <MemoryRouter initialEntries={[`${page}#general.formatting`]}>
      <CurrentLocation />
      <form onSubmit={submit}>
        <PreferencesPanel
          action={<button type="submit">{commonText.save()}</button>}
          prefType="global"
        />
      </form>
    </MemoryRouter>
  );
  const searchLabel = commonText.searchFor({
    resource: resourcesText.globalPreferences(),
  });
  const search = getByRole('searchbox', { name: searchLabel });
  expect(search).toHaveAttribute('placeholder', searchLabel);
  const url = getByRole('status', { name: 'Current URL' });
  expect(getByRole('link', formatLink)).toHaveAttribute(
    'aria-current',
    'location'
  );
  await user.type(search, `${preferencesText.enableAuditLog()}{Enter}`);
  expect(submit).not.toHaveBeenCalled();
  expect(getByRole('checkbox')).toBeInTheDocument();
  expect(queryByRole('link', formatLink)).not.toBeInTheDocument();
  await user.type(search, 'xyz');
  expect(
    getByRole('heading', { name: commonText.noResults() })
  ).toBeInTheDocument();
  await user.keyboard('{Escape}');
  expect(search).toHaveValue('');
  expect(getByRole('link', formatLink)).toHaveAttribute(
    'aria-current',
    'location'
  );
  expect(url).toHaveTextContent(`${page}#general.formatting`);
  await user.click(
    getByRole('link', { name: preferencesText.globalAuditing() })
  );
  expect(url).toHaveTextContent(`${page}#general.auditing`);
});

test('embedded navigation selects a section without leaving App Resources', async () => {
  const resource = '/specify/resources/app-resource/42/';
  const { getByRole, user } = mount(
    <MemoryRouter initialEntries={[resource]}>
      <CurrentLocation />
      <PreferencesPanel prefType="global" />
    </MemoryRouter>
  );
  const link = getByRole('link', formatLink);
  await user.click(link);
  expect(link).toHaveAttribute('aria-current', 'location');
  const picker = getByRole('combobox', { name: preferencesText.categories() });
  expect(picker).toHaveDisplayValue(preferencesText.formatting());
  await user.selectOptions(picker, preferencesText.globalAuditing());
  expect(
    getByRole('link', { name: preferencesText.globalAuditing() })
  ).toHaveAttribute('aria-current', 'location');
  expect(getByRole('status', { name: 'Current URL' })).toHaveTextContent(
    /^\/specify\/resources\/app-resource\/42\/$/u
  );
});
