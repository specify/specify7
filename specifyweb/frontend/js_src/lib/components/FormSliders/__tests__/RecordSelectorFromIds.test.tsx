import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

import { formsText } from '../../../localization/forms';
import { queryText } from '../../../localization/query';
import { requireContext } from '../../../tests/helpers';
import * as ajaxModule from '../../../utils/ajax';
import { Http } from '../../../utils/ajax/definitions';
import { localized } from '../../../utils/types';
import { ReadOnlyContext } from '../../Core/Contexts';
import { serializeResource } from '../../DataModel/serializers';
import { tables } from '../../DataModel/tables';
import {
  defaultDataViewQuery,
  makeDataViewQuery,
} from '../../DataViews/queries';
import { SelectedQueryForms } from '../../QueryBuilder/SelectedQueryForms';
import { SetUnloadProtectsContext } from '../../Router/UnloadProtect';
import { RecordSelectorFromIds } from '../RecordSelectorFromIds';

jest.mock('../../Forms/ResourceView', () => ({
  ResourceView: ({
    headerButtons,
    isLoading,
    resource,
  }: {
    readonly headerButtons: (
      specifyNetworkBadge: JSX.Element,
      showParentResource: JSX.Element
    ) => JSX.Element;
    readonly isLoading: boolean;
    readonly resource?: { readonly id: number };
  }) => (
    <>
      {headerButtons(<span />, <span />)}
      {isLoading && <span>Loading form</span>}
      {resource !== undefined && <span>Record ID: {resource.id}</span>}
    </>
  ),
}));

jest.mock('../../Permissions/helpers', () => ({
  ...jest.requireActual('../../Permissions/helpers'),
  hasTablePermission: () => true,
}));

requireContext();
afterEach(() => jest.restoreAllMocks());

// [FormSliders] Show attachment gallery button in form browser
test('shows the attachment gallery for collection objects', async () => {
  await act(async () => {
    render(
      <ReadOnlyContext.Provider value={false}>
        <SetUnloadProtectsContext.Provider value={jest.fn()}>
          <RecordSelectorFromIds
            dialog={false}
            ids={[101]}
            isDependent={false}
            newResource={undefined}
            table={tables.CollectionObject}
            title={localized('Collection Object')}
            onAdd={undefined}
            onClone={undefined}
            onClose={jest.fn()}
            onDelete={undefined}
            onSaved={jest.fn()}
            onSlide={undefined}
          />
        </SetUnloadProtectsContext.Provider>
      </ReadOnlyContext.Provider>
    );
  });

  expect(
    screen.getByRole('button', { name: 'attachments' })
  ).toBeInTheDocument();
});

// [FormSliders] Load the clamped row when Last goes past the results
test('recovers when Last goes past the results', async () => {
  const ids = Array.from({ length: 80 }, (_, index) => 1001 + index);
  const rows = ids.map((id) => [id]);
  const ajax = jest
    .spyOn(ajaxModule, 'ajax')
    .mockImplementation(async (_, options) => {
      const { offset, limit } = options?.body as {
        readonly offset: number;
        readonly limit: number;
      };
      return {
        data: { results: rows.slice(offset, offset + limit) },
        status: Http.OK,
        response: new Response('', { status: Http.OK }),
      };
    });
  render(
    <ReadOnlyContext.Provider value={false}>
      <SetUnloadProtectsContext.Provider value={jest.fn()}>
        <SelectedQueryForms
          table={tables.Agent}
          selectedQuery={{
            query: serializeResource(
              makeDataViewQuery('Agent', defaultDataViewQuery('Agent'))
            ),
            selection: { mode: 'include', ids: new Set(ids) },
          }}
          selectedCount={200}
          onDelete={jest.fn()}
        />
      </SetUnloadProtectsContext.Provider>
    </ReadOnlyContext.Provider>
  );
  fireEvent.click(
    screen.getByRole('button', { name: queryText.browseInForms() })
  );
  const last = await screen.findByRole('button', {
    name: formsText.goToLastRecord(),
  });
  await act(async () => {
    fireEvent.click(last);
  });

  await waitFor(() =>
    expect(screen.queryByText('Loading form')).not.toBeInTheDocument()
  );
  const position = screen.getByRole('spinbutton', {
    name: formsText.currentRecord({ total: 80 }),
  });
  expect(position).toHaveValue(41);
  expect(screen.getByText('Record ID: 1041')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: formsText.goToNextRecord() })
  ).toBeEnabled();
  fireEvent.click(last);
  expect(position).toHaveValue(80);
  expect(screen.getByText('Record ID: 1080')).toBeInTheDocument();
  expect(screen.queryByText('Loading form')).not.toBeInTheDocument();
  expect(ajax.mock.calls.map(([, options]) => options?.body)).toEqual(
    [0, 160, 40].map((offset) =>
      expect.objectContaining({ countonly: false, limit: 41, offset })
    )
  );
});
