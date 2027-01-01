import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

import { requireContext } from '../../../tests/helpers';
import { queryText } from '../../../localization/query';
import {
  QueryFieldFormatSelection,
  QueryFieldRecordFormatter,
} from '../Formatter';
import { tables } from '../../DataModel/tables';
import * as fieldFormatters from '../../FieldFormatters';
import { fieldFormattersSpec } from '../../FieldFormatters/spec';
import { xmlToSpec } from '../../Syncer/xmlUtils';
import { IsQueryBasicContext } from '../Context';
import { unParseQueryFields } from '../helpers';

jest.mock('../../Formatters/formatters', () => ({
  fetchFormatters: Promise.resolve({
    formatters: [
      { table: { name: 'Locality' }, name: 'A', title: 'A', isDefault: false },
      { table: { name: 'Locality' }, name: 'B', title: 'B', isDefault: false },
      {
        table: { name: 'Agent' },
        name: 'Default',
        title: 'Default',
        isDefault: true,
      },
      {
        table: { name: 'Agent' },
        name: 'Alternate',
        title: 'Alternate',
        isDefault: false,
      },
      {
        table: { name: 'Address' },
        name: 'Only',
        title: 'Only',
        isDefault: true,
      },
    ],
    aggregators: [
      {
        table: { name: 'Agent' },
        name: 'Default',
        title: 'Default',
        isDefault: true,
      },
      {
        table: { name: 'Agent' },
        name: 'Alternate',
        title: 'Alternate',
        isDefault: false,
      },
      {
        table: { name: 'Collector' },
        name: 'Collector',
        title: 'Collector',
        isDefault: true,
      },
      {
        table: { name: 'Collector' },
        name: 'Collector Identifiers',
        title: 'Collector Identifiers',
        isDefault: false,
      },
    ],
  }),
}));

requireContext();

test('disables the Schema Config default when an unnamed column already uses it', async () => {
  jest.spyOn(tables.Locality, 'getFormat').mockReturnValue('B');
  render(
    <QueryFieldRecordFormatter
      type="formatter"
      tableName="Locality"
      formatter={undefined}
      usedFormats={new Set([''])}
      onChange={jest.fn()}
    />
  );
  fireEvent.click(
    await screen.findByRole('button', { name: queryText.chooseFormatter() })
  );
  expect(screen.getByRole('option', { name: /^B/ })).toBeDisabled();
  expect(screen.getByRole('option', { name: 'A' })).toBeEnabled();
});

test('recognizes the backstop aggregation in a DwC-A mapping', async () => {
  render(
    <QueryFieldRecordFormatter
      formatter="Collector Identifiers"
      tableName="Collector"
      type="aggregator"
      onChange={jest.fn()}
    />
  );

  fireEvent.click(
    await screen.findByRole('button', { name: queryText.chooseFormatter() })
  );
  expect(
    screen.getByRole('combobox', { name: queryText.chooseFormatter() })
  ).toHaveValue('Collector Identifiers');
  expect(
    screen.queryByRole('option', { name: /current, invalid value/i })
  ).not.toBeInTheDocument();
});

test.each(['formatter', 'aggregator'] as const)(
  'opens the %s selection when a newly added field has multiple choices',
  async (type) => {
    const props = {
      type,
      tableName: 'Agent' as const,
      formatter: 'Alternate',
      usedFormats: new Set(['Default']),
      onChange: jest.fn(),
    };
    const { rerender } = render(<QueryFieldRecordFormatter {...props} />);

    expect(
      await screen.findByRole('button', { name: queryText.chooseFormatter() })
    ).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

    rerender(
      <QueryFieldRecordFormatter {...props} formatSelectionRequest={1} />
    );
    expect(
      await screen.findByRole('combobox', { name: queryText.chooseFormatter() })
    ).toHaveValue('Alternate');

    expect(
      screen.getByRole('option', { name: /Alternate/ })
    ).toBeInTheDocument();
  }
);

test('does not show a format selection when there is only one choice', async () => {
  await act(async () => {
    render(
      <QueryFieldRecordFormatter
        formatSelectionRequest={1}
        formatter={undefined}
        tableName="Address"
        type="formatter"
        onChange={jest.fn()}
      />
    );
  });

  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: queryText.chooseFormatter() })
  ).not.toBeInTheDocument();
});

test.each(['formatter', 'aggregator'] as const)(
  'keeps the first %s selection closed and accepts an empty default format',
  async (type) => {
    render(
      <QueryFieldRecordFormatter
        formatter=""
        tableName="Agent"
        type={type}
        usedFormats={new Set()}
        onChange={jest.fn()}
      />
    );

    const button = await screen.findByRole('button', {
      name: queryText.chooseFormatter(),
    });
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

    fireEvent.click(button);
    expect(
      screen.getByRole('combobox', { name: queryText.chooseFormatter() })
    ).toHaveValue('');
    expect(
      screen.queryByText(queryText.invalidPicklistValue({ value: '' }))
    ).not.toBeInTheDocument();
  }
);

test('query inputs offer only formatters for their field', () => {
  const onChange = jest.fn();
  render(
    <QueryFieldFormatSelection
      field={tables.Accession.strictGetLiteralField('accessionNumber')}
      formatter={undefined}
      variant={0}
      onChange={onChange}
    />
  );
  fireEvent.click(
    screen.getByRole('button', { name: queryText.chooseFormatter() })
  );
  const option = screen.getByRole<HTMLOptionElement>('option', {
    name: 'YEAR-AA-AAA',
  });
  expect(screen.getByRole('combobox')).not.toHaveTextContent('AccessionNumber');
  fireEvent.change(screen.getByRole('combobox'), {
    target: { value: option.value },
  });
  expect(onChange).toHaveBeenCalledWith('AccessionNumberByYear', 0);
});

test('only Basic View constrains the catalogue format picker and keeps the full label accessible', () => {
  const picker = (
    <QueryFieldFormatSelection
      field={tables.CollectionObject.strictGetLiteralField('catalogNumber')}
      formatter="CatalogNumberNumericRegex"
      variant={0}
      onChange={jest.fn()}
    />
  );
  const { rerender } = render(
    <IsQueryBasicContext.Provider value>{picker}</IsQueryBasicContext.Provider>
  );
  fireEvent.click(
    screen.getByRole('button', { name: queryText.chooseFormatter() })
  );
  const select = screen.getByRole('combobox');
  expect(select.parentElement).toHaveClass('min-w-0', 'max-w-[min(45%,22rem)]');
  expect(select).toHaveClass('truncate');
  expect(select).toHaveAttribute('title', '####[-A] (Tissue)');
  expect(select).toHaveDisplayValue('####[-A] (Tissue)');
  expect(
    screen.getByRole('option', { name: '######### (Voucher) (default)' })
  ).toBeEnabled();
  expect(screen.getAllByRole('option')).toHaveLength(4);
  rerender(
    <IsQueryBasicContext.Provider value={false}>
      {picker}
    </IsQueryBasicContext.Provider>
  );
  const expanded = screen.getByRole('combobox');
  expect(expanded.parentElement).not.toHaveClass('max-w-[min(45%,22rem)]');
  expect(expanded).toHaveDisplayValue('####[-A] (Tissue)');
});

test('alternative inputs save the shared formatter name', () => {
  const xml = new DOMParser().parseFromString(
    `<formats><format name="GiftNumber" system="false" class="Gift" fieldname="giftNumber">
      <field type="constant" size="2" value="G-"/><field type="numeric" size="3"/>
      <alternative><field type="regex" value="^MNHN[0-9]{8}$" inc="true"/></alternative>
    </format></formats>`,
    'text/xml'
  );
  const [definition] = xmlToSpec(
    xml.documentElement,
    fieldFormattersSpec()
  ).fieldFormatters;
  const mock = jest.spyOn(fieldFormatters, 'getUiFormatters').mockReturnValue({
    GiftNumber: fieldFormatters.resolveFieldFormatter(definition, 0)!,
    'GiftNumber:1': fieldFormatters.resolveFieldFormatter(
      { ...definition, parts: definition.parts.slice(1), alternatives: [] },
      1
    )!,
  });
  try {
    const onChange = jest.fn();
    render(
      <QueryFieldFormatSelection
        field={tables.Gift.strictGetLiteralField('giftNumber')}
        formatter="GiftNumber"
        variant={0}
        onChange={onChange}
      />
    );
    fireEvent.click(
      screen.getByRole('button', { name: queryText.chooseFormatter() })
    );
    const option = screen.getByRole<HTMLOptionElement>('option', {
      name: 'MNHN########',
    });
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: option.value },
    });
    expect(onChange).toHaveBeenCalledWith('GiftNumber', 1);
    const other = screen.getByRole<HTMLOptionElement>('option', {
      name: '###',
    });
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: other.value },
    });
    expect(onChange).toHaveBeenLastCalledWith('GiftNumber:1', 0);
    const [fieldFormat, fieldFormatIndex] = onChange.mock.calls[0];
    const [saved] = unParseQueryFields('Gift', [
      {
        id: 0,
        mappingPath: ['giftNumber'],
        sortType: undefined,
        isDisplay: true,
        filters: [
          {
            type: 'equal',
            startValue: 'MNHN00000001',
            isNot: false,
            isStrict: false,
            fieldFormat,
            fieldFormatIndex,
          },
        ],
      },
    ]);
    expect(saved.formatName).toBe('GiftNumber');
    expect(saved.startValue).toBe('MNHN00000001');
  } finally {
    mock.mockRestore();
  }
});
