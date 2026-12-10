import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import { requireContext } from '../../../tests/helpers';
import { formsText } from '../../../localization/forms';
import * as ajaxModule from '../../../utils/ajax';
import { tables } from '../../DataModel/tables';
import type { LiteralField } from '../../DataModel/specifyField';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { useBulkCarryForward } from '../BulkCarryForward';

requireContext();

const getCatalogNumber = (): LiteralField =>
  tables.CollectionObject.strictGetLiteralField('catalogNumber');

const formatter = {
  canAutoIncrement: (): boolean => true,
  canAutonumber: (): boolean => true,
  canonicalize: (values: ReadonlyArray<string>): string => values.join(''),
  defaultValue: '000000001',
  format: (value: string): string | undefined =>
    /^\d{9}$/u.test(value) ? value : undefined,
  name: 'CatalogNumberNumeric',
  parse: (value: string): ReadonlyArray<string> | undefined =>
    /^(\d{9})$/u.exec(value)?.slice(1),
  parts: [
    {
      autoIncrement: true,
      canAutonumber: (): boolean => true,
      type: 'numeric',
    },
  ],
  placeholder: '000000001',
  regex: /^(\d{9})$/u,
};

beforeEach(() => {
  jest
    .spyOn(getCatalogNumber(), 'getUiFormatter')
    .mockReturnValue(formatter as never);
});

afterEach(() => jest.restoreAllMocks());

function Harness({
  mode,
  start = '000000010',
  onResult,
}: {
  readonly mode: 'count' | 'range';
  readonly start?: string | null;
  readonly onResult: (count: number) => void;
}): JSX.Element {
  const resource = React.useMemo(
    () =>
      new tables.CollectionObject.Resource(
        start === null ? {} : { catalogNumber: start }
      ),
    [start]
  );
  const { BulkCarryForward, handleBulkCarryForward, dialogs } =
    useBulkCarryForward({
      resource,
      showBulkCarryCount: mode === 'count',
      showBulkCarryRange: mode === 'range',
    });

  return (
    <UnloadProtectsContext.Provider value={[]}>
      {BulkCarryForward}
      {dialogs}
      <button
        onClick={(): void => {
          void handleBulkCarryForward?.().then((resources) =>
            onResult(resources?.length ?? 0)
          );
        }}
      >
        Carry forward
      </button>
    </UnloadProtectsContext.Provider>
  );
}

const emptyCollection = {
  data: { meta: { limit: 0, offset: 0, total_count: 0 }, objects: [] },
  status: 200,
} as never;

const mockBulkCopy = (): jest.SpyInstance =>
  jest.spyOn(ajaxModule, 'ajax').mockImplementation(async (url) =>
    url === '/bulk_copy/bulk/collectionobject/'
      ? ({ data: [], status: 200 } as never)
      : url.startsWith('/api/specify/collectionobject/?')
        ? emptyCollection
        : (() => {
            throw new Error(`Unexpected request: ${url}`);
          })()
  );

const getBody = (spy: jest.SpyInstance, url: string): unknown => {
  const call = spy.mock.calls.find(([requestUrl]) => requestUrl === url);
  if (call === undefined) throw new Error(`No request to ${url}`);
  return call[1]?.body;
};

// [BulkCarryForward] Clone the catalog number once per bulk count
test('clones the catalog number once per bulk count', async () => {
  const ajaxSpy = mockBulkCopy();
  const onResult = jest.fn();
  render(<Harness mode="count" onResult={onResult} />);

  fireEvent.change(
    screen.getByRole('spinbutton', {
      name: formsText.bulkCarryForwardCount(),
    }),
    { target: { value: '3' } }
  );
  fireEvent.click(screen.getByRole('button', { name: 'Carry forward' }));

  await waitFor(() => expect(onResult).toHaveBeenCalledWith(1));
  const body = getBody(
    ajaxSpy,
    '/bulk_copy/bulk/collectionobject/'
  ) as ReadonlyArray<unknown>;
  expect(body).toHaveLength(3);
  expect(
    (
      JSON.parse(JSON.stringify(body)) as ReadonlyArray<{
        readonly catalognumber: string;
      }>
    ).map(({ catalognumber: value }) => value)
  ).toEqual(['000000001', '000000001', '000000001']);
  expect(
    ajaxSpy.mock.calls.filter(
      ([url]) => url === '/bulk_copy/bulk/collectionobject/'
    )
  ).toHaveLength(1);
});

// [BulkCarryForward] Do not carry forward a single copy
test('does not carry forward a single copy', async () => {
  const ajaxSpy = mockBulkCopy();
  const onResult = jest.fn();
  render(<Harness mode="count" onResult={onResult} />);

  fireEvent.click(screen.getByRole('button', { name: 'Carry forward' }));

  expect(onResult).not.toHaveBeenCalled();
  expect(ajaxSpy).not.toHaveBeenCalled();
});

// [BulkCarryForward] Use every value returned for a bulk range
test('uses every value returned for a bulk range', async () => {
  const ajaxSpy = jest
    .spyOn(ajaxModule, 'ajax')
    .mockImplementation(async (url) => {
      if (url === '/series/series_autonumber_range/')
        return {
          data: { values: ['000000011', '000000012'] },
          status: 200,
        } as never;
      if (url === '/bulk_copy/bulk/collectionobject/')
        return { data: [], status: 200 } as never;
      if (url.startsWith('/api/specify/collectionobject/?'))
        return {
          data: { meta: { limit: 0, offset: 0, total_count: 0 }, objects: [] },
          status: 200,
        } as never;
      throw new Error(`Unexpected request: ${url}`);
    });
  render(<Harness mode="range" onResult={jest.fn()} />);

  fireEvent.change(
    screen.getByRole('textbox', {
      name: formsText.bulkCarryForwardRangeEnd(),
    }),
    { target: { value: '000000020' } }
  );
  fireEvent.click(screen.getByRole('button', { name: 'Carry forward' }));

  await waitFor(() =>
    expect(getBody(ajaxSpy, '/series/series_autonumber_range/')).toEqual({
      rangestart: '000000010',
      rangeend: '000000020',
      tablename: 'collectionobject',
      fieldname: 'catalognumber',
      formattername: 'CatalogNumberNumeric',
      skipstartnumber: true,
    })
  );
  await waitFor(() =>
    expect(
      (
        JSON.parse(
          JSON.stringify(getBody(ajaxSpy, '/bulk_copy/bulk/collectionobject/'))
        ) as ReadonlyArray<{ readonly catalognumber: string }>
      ).map(({ catalognumber: value }) => value)
    ).toEqual(['000000011', '000000012'])
  );
  expect(
    ajaxSpy.mock.calls.filter(
      ([url]) => url === '/series/series_autonumber_range/'
    )
  ).toHaveLength(1);
  expect(
    ajaxSpy.mock.calls.filter(
      ([url]) => url === '/bulk_copy/bulk/collectionobject/'
    )
  ).toHaveLength(1);
});

// [BulkCarryForward] Block a bulk range that does not move forward
test.each(['000000005', '000000010', 'abc'])(
  'blocks an invalid bulk range: %s',
  async (end) => {
    const ajaxSpy = mockBulkCopy();
    render(<Harness mode="range" onResult={jest.fn()} />);

    fireEvent.change(
      screen.getByRole('textbox', {
        name: formsText.bulkCarryForwardRangeEnd(),
      }),
      { target: { value: end } }
    );
    fireEvent.click(screen.getByRole('button', { name: 'Carry forward' }));

    expect(
      await screen.findByText(
        formsText.bulkCarryForwardRangeErrorDescription({
          field: getCatalogNumber().label,
        })
      )
    ).toBeInTheDocument();
    expect(ajaxSpy).not.toHaveBeenCalled();
  }
);

// [BulkCarryForward] Block a bulk range without a start number
test('blocks a bulk range without a start number', async () => {
  const ajaxSpy = mockBulkCopy();
  render(<Harness mode="range" start={null} onResult={jest.fn()} />);

  fireEvent.change(
    screen.getByRole('textbox', {
      name: formsText.bulkCarryForwardRangeEnd(),
    }),
    { target: { value: '000000020' } }
  );
  fireEvent.click(screen.getByRole('button', { name: 'Carry forward' }));

  expect(
    await screen.findByText(
      formsText.bulkCarryForwardRangeErrorDescription({
        field: getCatalogNumber().label,
      })
    )
  ).toBeInTheDocument();
  expect(ajaxSpy).not.toHaveBeenCalled();
});
