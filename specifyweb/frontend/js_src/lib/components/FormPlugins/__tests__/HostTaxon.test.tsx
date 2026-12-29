import { screen, waitFor, within } from '@testing-library/react';
import React from 'react';

import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import type { SpecifyResource } from '../../DataModel/legacyTypes';
import { getResourceApiUrl } from '../../DataModel/resource';
import { tables } from '../../DataModel/tables';
import type { CollectingEventAttribute, Taxon } from '../../DataModel/types';
import { runQuery } from '../../QueryBuilder/ResultsWrapper';
import { TreeDefinitionContext } from '../../QueryComboBox/useTreeData';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import { HostTaxon } from '../HostTaxon';

jest.mock('../../QueryBuilder/ResultsWrapper', () => ({ runQuery: jest.fn() }));
jest.mock('../../Forms/useViewDefinition', () => ({
  useViewDefinition: jest.fn(),
}));
jest.mock('../../Forms/SpecifyForm', () => ({
  SpecifyForm: ({
    resource,
  }: {
    readonly resource: SpecifyResource<Taxon>;
  }): JSX.Element => (
    <input
      aria-label="Common name"
      onChange={(event): void => {
        resource.set('commonName', event.target.value);
      }}
    />
  ),
}));

requireContext();

const portalRoot = document.createElement('div');
beforeAll(() => {
  portalRoot.id = 'portal-root';
  document.body.append(portalRoot);
});
afterAll(() => portalRoot.remove());

function mockRelationship(name: string, id: number, target: number): void {
  overrideAjax(
    `/api/specify/collectionreltype/?limit=1&name=${name}&leftsidecollection=4`,
    {
      meta: { total_count: 1 },
      objects: [
        {
          id,
          resource_uri: getResourceApiUrl('CollectionRelType', id),
          rightsidecollection: getResourceApiUrl('Collection', target),
        },
      ],
    }
  );
}

const hostCollection = 99_999;
const availableCollection = 98_304;
const hostRelationship = 77;
const availableRelationship = 78;
const parentTree = 202;
mockRelationship('Host', hostRelationship, hostCollection);
mockRelationship('Available', availableRelationship, availableCollection);

const lookup = '/express_search/querycbx/taxon/?';
const scope = `&forcecollection=${hostCollection}&hosttaxonrelationship=${hostRelationship}`;
const alba = {
  id: 302,
  fullname: 'Rosa alba',
  name: 'alba',
  commonname: 'Rose',
};
const host = {
  id: 303,
  fullname: 'Rosa host',
  name: 'host',
  commonname: 'Rose',
};
overrideAjax(`${lookup}id=${alba.id}${scope}`, [alba]);
overrideAjax(`${lookup}commonname=Rose${scope}`, [alba]);
overrideAjax(`${lookup}fullname=%22Rosa+h*%22${scope}&offset=0&limit=50`, [
  host,
]);

function renderHostTaxon(
  relationship: string,
  hostTaxon: string | null
): {
  readonly resource: SpecifyResource<CollectingEventAttribute>;
  readonly user: ReturnType<typeof mount>['user'];
} {
  const resource = new tables.CollectingEventAttribute.Resource(
    { hostTaxon },
    { noBusinessRules: true }
  );
  return {
    resource,
    ...mount(
      <UnloadProtectsContext.Provider value={[]}>
        <TreeDefinitionContext.Provider
          value={getResourceApiUrl('TaxonTreeDef', parentTree)}
        >
          <HostTaxon
            formType="form"
            id={undefined}
            isRequired={false}
            relationship={relationship}
            resource={resource}
          />
        </TreeDefinitionContext.Provider>
      </UnloadProtectsContext.Provider>
    ),
  };
}

test('Host Taxon reopens, autocompletes and searches names without target collection access', async () => {
  const { resource, user } = renderHostTaxon(
    'Host',
    getResourceApiUrl('Taxon', alba.id)
  );
  const input = await screen.findByRole('combobox');
  await waitFor(() => expect(input).toHaveValue('Rosa alba'));
  await user.clear(input);
  await user.type(input, 'Rosa h');
  await user.click(
    await screen.findByRole('option', { name: /Rosa h\s*ost/u })
  );
  expect(resource.get('hostTaxon')).toBe(getResourceApiUrl('Taxon', host.id));
  await waitFor(() => expect(input).toHaveValue('Rosa host'));

  await user.click(screen.getByRole('button', { name: /search/iu }));
  const commonName = await screen.findByRole('textbox', {
    name: 'Common name',
  });
  await user.type(commonName, 'Rose');
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: /search/iu })
  );
  await user.click(await screen.findByRole('button', { name: 'Rosa alba' }));
  expect(resource.get('hostTaxon')).toBe(getResourceApiUrl('Taxon', alba.id));
  await waitFor(() => expect(input).toHaveValue('Rosa alba'));
  expect(runQuery).not.toHaveBeenCalled();
});

test('Host Taxon keeps ordinary searches in an accessible collection without the parent tree filter', async () => {
  jest.mocked(runQuery).mockResolvedValue([]);
  const { user } = renderHostTaxon('Available', null);
  const input = await screen.findByRole('combobox');
  await waitFor(() => expect(input).toBeEnabled());
  await user.type(input, 'Rosa');
  await waitFor(() => expect(runQuery).toHaveBeenCalled());
  const [query, options] = jest.mocked(runQuery).mock.calls.at(-1)!;
  expect(options?.collectionId).toBe(availableCollection);
  expect(query.fields).not.toContainEqual(
    expect.objectContaining({ fieldName: 'taxonTreeDefId' })
  );
});
