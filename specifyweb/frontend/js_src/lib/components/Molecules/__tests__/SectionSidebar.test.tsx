import React from 'react';

import { statsText } from '../../../localization/stats';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { SectionSidebar } from '../SectionSidebar';

requireContext();

test('search matches table names and captions without navigating', async () => {
  const onSelect = jest.fn();
  const { user, getByRole, queryByRole } = mount(
    <SectionSidebar
      searchable
      label={statsText.statistics()}
      current="taxon"
      groups={[
        {
          title: 'Tables',
          entries: [
            { id: 'taxon', label: 'Taxon', href: '#taxon', onSelect },
            {
              id: 'object',
              label: 'CollectionObject',
              caption: 'Voucher',
              href: '#object',
              onSelect,
            },
          ],
        },
      ]}
    />
  );
  const search = getByRole('searchbox');
  await user.type(search, 'VOUCHER   object');
  expect(getByRole('link')).toHaveAttribute('href', '#object');
  await user.type(search, 'zzz');
  expect(queryByRole('link')).toBeNull();
  await user.keyboard('{Escape}');
  expect(getByRole('link', { name: 'Taxon' })).toHaveAttribute(
    'aria-current',
    'location'
  );
  expect(onSelect).not.toHaveBeenCalled();
});

test('matching page names keep their group in both navigation layouts', async () => {
  const shared = jest.fn();
  const personal = jest.fn();
  const { user, getAllByRole, getByRole } = mount(
    <SectionSidebar
      searchable
      label={statsText.statistics()}
      groups={[
        {
          title: 'Shared',
          entries: [{ id: 's', label: 'Totals', onSelect: shared }],
        },
        {
          title: 'Private',
          entries: [{ id: 'p', label: 'Totals', onSelect: personal }],
        },
      ]}
    />
  );
  await user.type(getByRole('searchbox'), 'total');
  await user.click(getAllByRole('button', { name: 'Totals' })[1]);
  expect(personal).toHaveBeenCalledTimes(1);
  expect(shared).not.toHaveBeenCalled();
  await user.selectOptions(getByRole('combobox'), 's');
  expect(shared).toHaveBeenCalledTimes(1);
});
