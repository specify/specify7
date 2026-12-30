import { act, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';

import { commonText } from '../../../localization/common';
import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import * as ajaxModule from '../../../utils/ajax';
import { Http } from '../../../utils/ajax/definitions';
import { LoadingContext } from '../../Core/Contexts';
import { addMissingFields } from '../../DataModel/addMissingFields';
import { DEFAULT_FETCH_LIMIT } from '../../DataModel/collection';
import type { AnySchema } from '../../DataModel/helperTypes';
import type { SpecifyResource } from '../../DataModel/legacyTypes';
import type { Relationship } from '../../DataModel/specifyField';
import { tables } from '../../DataModel/tables';
import type { Locality } from '../../DataModel/types';
import { SetMenuContext } from '../../Header/MenuContext';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import type * as generators from '../generateFormDefinition';
import { SubView, SubViewContext } from '../SubView';
import type * as viewDefinitions from '../useViewDefinition';

const mockLocalityId = 123;
const mockSave = jest.fn(
  async (
    resource: SpecifyResource<Locality>
  ): Promise<SpecifyResource<Locality>> => {
    await Promise.resolve();
    return resource;
  }
);

const MemoryRouterWithFuture = MemoryRouter as unknown as React.ComponentType<
  React.ComponentProps<typeof MemoryRouter> & {
    readonly future: {
      readonly v7_startTransition: boolean;
      readonly v7_relativeSplatPath: boolean;
    };
  }
>;

jest.mock('../../Permissions/helpers', () => ({
  ...jest.requireActual('../../Permissions/helpers'),
  hasTablePermission: (): boolean => true,
  hasPermission: (): boolean => true,
}));

jest.mock('../useViewDefinition', () => {
  const mockActual = jest.requireActual<typeof viewDefinitions>(
    '../useViewDefinition'
  );
  const mockGenerate = jest.requireActual<typeof generators>(
    '../generateFormDefinition'
  ).autoGenerateViewDefinition;
  return {
    ...mockActual,
    useViewDefinition: ({
      table,
      formType,
      mode,
    }: Parameters<typeof viewDefinitions.useViewDefinition>['0']): ReturnType<
      typeof viewDefinitions.useViewDefinition
    > =>
      table === undefined
        ? undefined
        : mockGenerate(table, formType, mode, [
            table.name === 'CollectionObject'
              ? 'catalogNumber'
              : table.name === 'RepositoryAgreement'
                ? 'repositoryAgreementNumber'
                : 'localityName',
          ] as never),
  };
});

jest.mock('../Save', () => {
  const mockReact = jest.requireActual<typeof React>('react');
  return {
    SaveButton: ({
      resource,
      onSaved,
    }: {
      readonly resource: SpecifyResource<Locality>;
      readonly onSaved?: () => void;
    }): React.ReactElement => {
      jest
        .spyOn(resource, 'save')
        .mockImplementation(async () => mockSave(resource));
      return mockReact.createElement(
        'button',
        {
          type: 'button',
          onClick: async () => {
            await resource.save();
            onSaved?.();
          },
        },
        'Save locality'
      );
    },
  };
});

requireContext();
overrideAjax('/api/specify/locality/123/', () =>
  addMissingFields('Locality', {
    id: 123,
    localityName: 'Lawrence',
    resource_uri: '/api/specify/locality/123/',
  })
);

const portalRoot = document.createElement('div');
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: jest.fn(),
  });
  portalRoot.id = 'portal-root';
  document.body.append(portalRoot);
});
beforeEach(() => mockSave.mockClear());
afterEach(() => jest.restoreAllMocks());
afterAll(() => {
  portalRoot.remove();
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
});

function renderIndependentSubview(
  collectingEvent: SpecifyResource<AnySchema>,
  relationship: Relationship = tables.CollectingEvent.strictGetRelationship(
    'locality'
  ),
  subviewContext: React.ContextType<typeof SubViewContext> = undefined
): ReturnType<typeof mount> {
  return mount(
    <MemoryRouterWithFuture
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <SetMenuContext.Provider value={jest.fn()}>
        <UnloadProtectsContext.Provider value={[]}>
          <LoadingContext.Provider value={(promise) => void promise}>
            <SubViewContext.Provider value={subviewContext}>
              <SubView
                formType="form"
                icon={undefined}
                isButton={false}
                parentFormType="form"
                parentResource={collectingEvent}
                relationship={relationship}
                sortField={undefined}
                viewName="IndependentLocalityTest"
              />
            </SubViewContext.Provider>
          </LoadingContext.Provider>
        </UnloadProtectsContext.Provider>
      </SetMenuContext.Provider>
    </MemoryRouterWithFuture>
  );
}

test('creates and links a saved Locality through an independent subview', async () => {
  const collectingEvent = new tables.CollectingEvent.Resource(
    {},
    { noBusinessRules: true }
  );
  const relationship = tables.CollectingEvent.strictGetRelationship('locality');
  mockSave.mockImplementation(async (resource: SpecifyResource<Locality>) => {
    await Promise.resolve();
    resource.set('id', mockLocalityId);
    return resource;
  });
  const { user } = renderIndependentSubview(collectingEvent);
  expect(relationship.isDependent()).toBe(false);
  await user.click(await screen.findByRole('button', { name: 'Add' }));
  await user.type(
    await screen.findByRole('textbox', { name: 'Locality Name' }),
    'Lawrence'
  );
  await expect(collectingEvent.rgetPromise('locality')).resolves.toBeNull();
  expect(mockSave).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Save locality' }));
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
  const locality = await collectingEvent.rgetPromise('locality');
  expect({
    id: locality?.id,
    name: locality?.get('localityName'),
    isNew: locality?.isNew(),
  }).toEqual({ id: 123, name: 'Lawrence', isNew: false });
  await expect(
    screen.findByRole('textbox', { name: 'Locality Name' })
  ).resolves.toHaveValue('Lawrence');
});

overrideAjax('/express_search/querycbx/locality/?localityname=Lawrence', () => [
  addMissingFields('Locality', {
    id: mockLocalityId,
    localityName: 'Lawrence',
    resource_uri: '/api/specify/locality/123/',
  }),
]);

test('links an existing Locality selected through independent subview search', async () => {
  const collectingEvent = new tables.CollectingEvent.Resource(
    {},
    { noBusinessRules: true }
  );
  const { user } = renderIndependentSubview(collectingEvent);
  await user.click(await screen.findByRole('button', { name: 'Search' }));
  const searchDialog = await screen.findByRole('dialog', { name: 'Search' });
  await user.type(
    within(searchDialog).getByRole('textbox', { name: 'Locality Name' }),
    'Lawrence'
  );
  await user.click(
    within(searchDialog).getByRole('button', { name: 'Search' })
  );
  const result = await within(searchDialog).findByRole('link', {
    name: 'Lawrence',
  });
  await expect(collectingEvent.rgetPromise('locality')).resolves.toBeNull();
  await user.click(result);
  const locality = await collectingEvent.rgetPromise('locality');
  expect({
    id: locality?.id,
    name: locality?.get('localityName'),
    isNew: locality?.isNew(),
  }).toEqual({ id: mockLocalityId, name: 'Lawrence', isNew: false });
  expect(mockSave).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('dialog', { name: 'Search' })
  ).not.toBeInTheDocument();
  await expect(
    screen.findByRole('textbox', { name: 'Locality Name' })
  ).resolves.toHaveValue('Lawrence');
});

const collectionObjectIds = [{ id: 101 }, { id: 102 }, { id: 103 }].map(
  ({ id }) => id
);
const catalogNumberLength = 9;
collectionObjectIds.forEach((id) => {
  overrideAjax(`/api/specify/collectionobject/${id}/`, () =>
    addMissingFields('CollectionObject', {
      id,
      catalogNumber: id.toString().padStart(catalogNumberLength, '0'),
      resource_uri: `/api/specify/collectionobject/${id}/`,
    })
  );
});
overrideAjax(
  '/stored_query/ephemeral/',
  {
    count: collectionObjectIds.length,
    results: collectionObjectIds.map((id) => [
      id,
      id.toString().padStart(catalogNumberLength, '0'),
    ]),
  },
  { method: 'POST' }
);

async function openSubviewQueryResults(
  user: ReturnType<typeof mount>['user'],
  fieldLabel: string
): Promise<HTMLElement> {
  await user.click(await screen.findByRole('button', { name: 'Search' }));
  await user.click(screen.getByRole('button', { name: 'Query Builder' }));
  const dialog = await screen.findByRole('dialog', { name: 'Query Builder' });
  await user.click(
    await within(dialog).findByText(fieldLabel, { exact: true })
  );
  await user.click(
    within(dialog).getByRole('button', { name: 'Add', exact: true })
  );
  await user.click(
    await within(dialog).findByRole('button', { name: 'Query', exact: true })
  );
  return dialog;
}

test('adds both selected existing records to an independent to-many subview', async () => {
  const accession = new tables.Accession.Resource(
    {},
    { noBusinessRules: true }
  );
  const relationship =
    tables.Accession.strictGetRelationship('collectionObjects');
  const { user } = renderIndependentSubview(accession, relationship);
  const dialog = await openSubviewQueryResults(user, 'Cat #');
  const checkboxes = await within(dialog).findAllByRole('checkbox', {
    name: 'Select',
    exact: true,
  });
  await user.click(checkboxes[0]);
  await user.click(checkboxes[2]);
  expect(checkboxes[1]).not.toBeChecked();
  await user.click(
    within(dialog).getByRole('button', { name: 'Select', exact: true })
  );
  const collection = await accession.rgetCollection('collectionObjects');
  expect(collection.models.map(({ id }) => id)).toEqual([
    collectionObjectIds[0],
    collectionObjectIds[2],
  ]);
  expect(collection.models.every((resource) => !resource.isNew())).toBe(true);
  expect(mockSave).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('dialog', { name: 'Query Builder' })
  ).not.toBeInTheDocument();
});

overrideAjax(
  '/api/specify/recordset/?specifyuser=2&type=0&limit=0&offset=0&dbtableid=1&collectionmemberid=4',
  () => ({
    meta: { total_count: 2 },
    objects: [
      { id: 51, name: 'Selected collection objects', dbTableId: 1, type: 0 },
      { id: 52, name: 'Other collection objects', dbTableId: 1, type: 0 },
    ].map((recordSet) =>
      addMissingFields('RecordSet', {
        ...recordSet,
        resource_uri: `/api/specify/recordset/${recordSet.id}/`,
      })
    ),
  })
);

overrideAjax('/api/specify/recordsetitem/?recordset=51&limit=2000', () => ({
  meta: { total_count: 2 },
  objects: [collectionObjectIds[0], collectionObjectIds[2]].map(
    (recordId, index) =>
      addMissingFields('RecordSetItem', {
        id: index + 1,
        recordId,
        resource_uri: `/api/specify/recordsetitem/${index + 1}/`,
      })
  ),
}));

test('adds all members of a selected record set to an independent to-many subview', async () => {
  const accession = new tables.Accession.Resource(
    {},
    { noBusinessRules: true }
  );
  const relationship =
    tables.Accession.strictGetRelationship('collectionObjects');
  const { user } = renderIndependentSubview(accession, relationship);
  await user.click(await screen.findByRole('button', { name: 'Search' }));
  const searchDialog = await screen.findByRole('dialog', { name: 'Search' });
  await user.click(
    within(searchDialog).getByRole('button', { name: 'Record Sets' })
  );
  const recordSetDialog = await screen.findByRole('dialog', {
    name: 'Add',
    exact: true,
  });
  await user.click(
    await within(recordSetDialog).findByRole('checkbox', {
      name: /Selected collection objects/u,
    })
  );
  expect(
    within(recordSetDialog).getByRole('checkbox', {
      name: /Other collection objects/u,
    })
  ).not.toBeChecked();
  await user.click(
    within(recordSetDialog).getByRole('button', { name: 'Add', exact: true })
  );
  const collection = await accession.rgetCollection('collectionObjects');
  await waitFor(() =>
    expect(collection.models.map(({ id }) => id)).toEqual([
      collectionObjectIds[0],
      collectionObjectIds[2],
    ])
  );
  expect(collection.models.every((resource) => !resource.isNew())).toBe(true);
  expect(mockSave).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

describe('independent to-one subview query selection', () => {
  const localities = [
    { id: 201, localityName: 'Topeka' },
    { id: 202, localityName: 'Ottawa' },
  ];
  localities.forEach((locality) => {
    overrideAjax(`/api/specify/locality/${locality.id}/`, () =>
      addMissingFields('Locality', {
        ...locality,
        resource_uri: `/api/specify/locality/${locality.id}/`,
      })
    );
  });
  overrideAjax(
    '/stored_query/ephemeral/',
    {
      count: localities.length,
      results: localities.map(({ id, localityName }) => [id, localityName]),
    },
    { method: 'POST' },
    true
  );

  test('allows confirming exactly one existing record, but not multiple records', async () => {
    const collectingEvent = new tables.CollectingEvent.Resource(
      {},
      { noBusinessRules: true }
    );
    const { user } = renderIndependentSubview(collectingEvent);
    const dialog = await openSubviewQueryResults(user, 'Locality Name');
    const select = within(dialog).getByRole('button', {
      name: 'Select',
      exact: true,
    });
    const checkboxes = await within(dialog).findAllByRole('checkbox', {
      name: 'Select',
      exact: true,
    });
    expect(select).toBeDisabled();
    await user.click(checkboxes[0]);
    expect(select).toBeEnabled();
    await user.click(checkboxes[1]);
    expect(select).toBeDisabled();
    await user.click(select);
    await expect(collectingEvent.rgetPromise('locality')).resolves.toBeNull();
    await user.click(checkboxes[0]);
    expect(select).toBeEnabled();
    await user.click(select);
    const locality = await collectingEvent.rgetPromise('locality');
    expect({
      id: locality?.id,
      localityName: locality?.get('localityName'),
    }).toEqual(localities[1]);
    expect(mockSave).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('dialog', { name: 'Query Builder' })
    ).not.toBeInTheDocument();
  });
});

const loadingAccessionId = 501;
overrideAjax(`/api/specify/accession/${loadingAccessionId}/`, () =>
  addMissingFields('Accession', {
    id: loadingAccessionId,
    resource_uri: `/api/specify/accession/${loadingAccessionId}/`,
  })
);

test('shows loading while fetching the first page of a large independent subview', async () => {
  const totalCount = 81;
  const accession = new tables.Accession.Resource(
    { id: loadingAccessionId },
    { noBusinessRules: true }
  );
  const response = {
    data: {
      meta: { total_count: totalCount, limit: DEFAULT_FETCH_LIMIT, offset: 0 },
      objects: Array.from({ length: DEFAULT_FETCH_LIMIT }, (_, index) =>
        addMissingFields('CollectionObject', {
          id: collectionObjectIds[0] + index,
          catalogNumber: (collectionObjectIds[0] + index)
            .toString()
            .padStart(catalogNumberLength, '0'),
          resource_uri: `/api/specify/collectionobject/${collectionObjectIds[0] + index}/`,
        })
      ),
    },
    status: Http.OK,
    response: new Response('', { status: Http.OK }),
  };
  let resolveResponse!: (value: typeof response) => void;
  const pendingResponse = new Promise<typeof response>((resolve) => {
    resolveResponse = resolve;
  });
  const relatedUrl = `/api/specify/collectionobject/?domainfilter=false&accession=${loadingAccessionId}&offset=0`;
  const originalAjax = ajaxModule.ajax;
  const ajax = jest
    .spyOn(ajaxModule, 'ajax')
    .mockImplementation(async (url, options) =>
      url === relatedUrl ? pendingResponse : originalAjax(url, options)
    );
  renderIndependentSubview(
    accession,
    tables.Accession.strictGetRelationship('collectionObjects')
  );
  await waitFor(() =>
    expect(ajax).toHaveBeenCalledWith(relatedUrl, expect.anything())
  );
  expect(
    screen.getByRole('group', { name: /^Collection Objects/u })
  ).toHaveTextContent(commonText.loading());
  expect(
    screen.queryByRole('textbox', { name: 'Cat #' })
  ).not.toBeInTheDocument();
  await act(async () => {
    resolveResponse(response);
    await pendingResponse;
  });
  await expect(
    screen.findByRole('textbox', { name: 'Cat #' })
  ).resolves.toHaveValue('000000101');
  expect(
    screen.getByRole('group', { name: /^Collection Objects/u })
  ).not.toHaveTextContent(commonText.loading());
  expect(screen.getByText(totalCount.toString())).toBeVisible();
  expect(
    ajax.mock.calls.filter(([url]) =>
      url.startsWith('/api/specify/collectionobject/?')
    )
  ).toHaveLength(1);
});

const gridAccessionId = 502;
const gridRecordCount = 81;
const firstGridRecordId = 1001;
const gridRecords = Array.from({ length: gridRecordCount }, (_, index) => ({
  id: firstGridRecordId + index,
  catalogNumber: (firstGridRecordId + index)
    .toString()
    .padStart(catalogNumberLength, '0'),
  resource_uri: `/api/specify/collectionobject/${firstGridRecordId + index}/`,
}));
overrideAjax(`/api/specify/accession/${gridAccessionId}/`, () =>
  addMissingFields('Accession', {
    id: gridAccessionId,
    resource_uri: `/api/specify/accession/${gridAccessionId}/`,
  })
);
gridRecords.forEach((record) => {
  overrideAjax(record.resource_uri, () =>
    addMissingFields('CollectionObject', record)
  );
});
Array.from(
  { length: Math.ceil(gridRecordCount / DEFAULT_FETCH_LIMIT) },
  (_, page) => page * DEFAULT_FETCH_LIMIT
).forEach((offset) => {
  overrideAjax(
    `/api/specify/collectionobject/?domainfilter=false&accession=${gridAccessionId}&offset=${offset}`,
    () => ({
      meta: {
        total_count: gridRecordCount,
        limit: DEFAULT_FETCH_LIMIT,
        offset,
      },
      objects: gridRecords
        .slice(offset, offset + DEFAULT_FETCH_LIMIT)
        .map((record) => addMissingFields('CollectionObject', record)),
    })
  );
});

test('switches an independent subview to grid mode and loads all related pages', async () => {
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const accession = new tables.Accession.Resource(
    { id: gridAccessionId },
    { noBusinessRules: true }
  );
  const { user } = renderIndependentSubview(
    accession,
    tables.Accession.strictGetRelationship('collectionObjects')
  );
  await screen.findByRole('textbox', { name: 'Cat #' });
  await user.click(screen.getByRole('button', { name: 'Form Meta' }));
  const metadata = await screen.findByRole('dialog', {
    name: tables.CollectionObject.label,
  });
  await user.selectOptions(
    within(metadata).getByRole('combobox', { name: 'Type' }),
    'formTable'
  );
  const grid = await screen.findByRole('table');
  // eslint-disable-next-line testing-library/no-node-access -- The scroll viewport has no accessible role or label.
  const viewport = grid.parentElement!;
  await Array.from(
    { length: Math.ceil(gridRecordCount / DEFAULT_FETCH_LIMIT) - 1 },
    (_, page) => Math.min((page + 2) * DEFAULT_FETCH_LIMIT, gridRecordCount)
  ).reduce(async (previous, expectedCount) => {
    await previous;
    await act(async () => {
      viewport.dispatchEvent(new Event('scroll'));
      await Promise.resolve();
    });
    await waitFor(() =>
      expect(
        within(grid).getAllByRole('textbox').length
      ).toBeGreaterThanOrEqual(expectedCount)
    );
  }, Promise.resolve());
  expect(
    within(grid)
      .getAllByRole<HTMLInputElement>('textbox')
      .map((input) => input.value)
  ).toEqual(gridRecords.map(({ catalogNumber }) => catalogNumber));
  expect(
    screen.queryByRole('dialog', { name: tables.CollectionObject.label })
  ).not.toBeInTheDocument();
});

const sortingAccessionId = 503;
const sortingRecords = [gridRecords[2], gridRecords[0], gridRecords[1]];
overrideAjax(`/api/specify/accession/${sortingAccessionId}/`, () =>
  addMissingFields('Accession', {
    id: sortingAccessionId,
    resource_uri: `/api/specify/accession/${sortingAccessionId}/`,
  })
);
overrideAjax(
  `/api/specify/collectionobject/?domainfilter=false&accession=${sortingAccessionId}&offset=0`,
  () => ({
    meta: {
      total_count: sortingRecords.length,
      limit: DEFAULT_FETCH_LIMIT,
      offset: 0,
    },
    objects: sortingRecords.map((record) =>
      addMissingFields('CollectionObject', record)
    ),
  })
);

test('sorts independent subview grid records in ascending and descending order', async () => {
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const accession = new tables.Accession.Resource(
    { id: sortingAccessionId },
    { noBusinessRules: true }
  );
  const { user } = renderIndependentSubview(
    accession,
    tables.Accession.strictGetRelationship('collectionObjects')
  );
  await screen.findByRole('textbox', { name: 'Cat #' });
  await user.click(screen.getByRole('button', { name: 'Form Meta' }));
  const metadata = await screen.findByRole('dialog', {
    name: tables.CollectionObject.label,
  });
  await user.selectOptions(
    within(metadata).getByRole('combobox', { name: 'Type' }),
    'formTable'
  );
  const grid = await screen.findByRole('table');
  const values = (): readonly string[] =>
    within(grid)
      .getAllByRole<HTMLInputElement>('textbox')
      .map((input) => input.value);
  expect(values()).toEqual(
    sortingRecords.map(({ catalogNumber }) => catalogNumber)
  );
  // The generated view has one data column; its sort button has no label.
  const sortButton = within(grid).getByRole('button', {
    name: '',
    exact: true,
  });
  await user.click(sortButton);
  expect(values()).toEqual(
    gridRecords
      .slice(0, sortingRecords.length)
      .map(({ catalogNumber }) => catalogNumber)
  );
  await user.click(sortButton);
  expect(values()).toEqual(
    gridRecords
      .slice(0, sortingRecords.length)
      .reverse()
      .map(({ catalogNumber }) => catalogNumber)
  );
});

const baseAgreementId = 601;
const otherAgreementId = 602;
[baseAgreementId, otherAgreementId].forEach((id) => {
  overrideAjax(`/api/specify/repositoryagreement/${id}/`, () =>
    addMissingFields('RepositoryAgreement', {
      id,
      repositoryAgreementNumber: `RA-${id}`,
      resource_uri: `/api/specify/repositoryagreement/${id}/`,
    })
  );
});

test.each([
  { agreementId: baseAgreementId, readOnly: true },
  { agreementId: otherAgreementId, readOnly: false },
])(
  'renders a referenced agreement $agreementId with readOnly=$readOnly',
  async ({ agreementId, readOnly }) => {
    const baseAgreement = new tables.RepositoryAgreement.Resource(
      { id: baseAgreementId },
      { noBusinessRules: true }
    );
    const accession = new tables.Accession.Resource(
      {},
      { noBusinessRules: true }
    );
    accession.set(
      'repositoryAgreement',
      `/api/specify/repositoryagreement/${agreementId}/`
    );
    const { user } = renderIndependentSubview(
      accession,
      tables.Accession.strictGetRelationship('repositoryAgreement'),
      {
        relationship:
          tables.RepositoryAgreement.strictGetRelationship('accessions'),
        formType: 'form',
        sortField: undefined,
        parentContext: [
          {
            relationship:
              tables.RepositoryAgreement.strictGetRelationship('accessions'),
            parentResource: baseAgreement,
          },
        ],
        handleChangeFormType: jest.fn(),
        handleChangeSortField: jest.fn(),
      }
    );
    const field = await screen.findByRole<HTMLInputElement>('textbox', {
      name: tables.RepositoryAgreement.strictGetField(
        'repositoryAgreementNumber'
      ).label,
    });
    expect(field).toHaveValue(`RA-${agreementId}`);
    expect(field.readOnly).toBe(readOnly);
    if (readOnly) await user.type(field, 'changed');
    expect(field).toHaveValue(`RA-${agreementId}`);
  }
);

test.each([
  { order: 'catalogNumber', expected: ['000001001', '000001002', '000001003'] },
  {
    order: '-catalogNumber',
    expected: ['000001003', '000001002', '000001001'],
  },
])(
  'applies Form Meta Order By $order to independent subview records',
  async ({ order, expected }) => {
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const accession = new tables.Accession.Resource(
      { id: sortingAccessionId },
      { noBusinessRules: true }
    );
    const { user } = renderIndependentSubview(
      accession,
      tables.Accession.strictGetRelationship('collectionObjects')
    );
    await expect(
      screen.findByRole('textbox', { name: 'Cat #' })
    ).resolves.toHaveValue(sortingRecords[0].catalogNumber);
    await user.click(screen.getByRole('button', { name: 'Form Meta' }));
    const metadata = await screen.findByRole('dialog', {
      name: tables.CollectionObject.label,
    });
    const orderBy = within(metadata).getByRole('combobox', {
      name: 'Order By',
    });
    await user.selectOptions(orderBy, order);
    expect(orderBy).toHaveValue(order);
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Cat #' })).toHaveValue(
        expected[0]
      )
    );
    await user.click(
      within(metadata).getByRole('button', {
        name: commonText.close(),
        exact: true,
      })
    );
    await user.click(screen.getByRole('button', { name: 'Form Meta' }));
    const updatedMetadata = await screen.findByRole('dialog', {
      name: tables.CollectionObject.label,
    });
    expect(
      within(updatedMetadata).getByRole('combobox', { name: 'Order By' })
    ).toHaveValue(order);
    await user.selectOptions(
      within(updatedMetadata).getByRole('combobox', { name: 'Type' }),
      'formTable'
    );
    const grid = await screen.findByRole('table');
    await waitFor(() =>
      expect(
        within(grid)
          .getAllByRole<HTMLInputElement>('textbox')
          .map((input) => input.value)
      ).toEqual(expected)
    );
  }
);
