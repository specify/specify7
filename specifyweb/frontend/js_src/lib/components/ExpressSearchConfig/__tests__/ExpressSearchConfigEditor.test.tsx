import React from 'react';
import { clearIdStore } from '../../../hooks/useId';
import { mount } from '../../../tests/reactUtils';
import { overrideAjax } from '../../../tests/ajax';
import { ExpressSearchConfigEditor } from '../ExpressSearchConfigEditor';
import { act } from '@testing-library/react';

// Mock child components to simplify testing the main editor logic
jest.mock('../SearchFieldsTab', () => ({
  SearchFieldsTab: ({ config, onChangeConfig }: any) => (
    <button type="button" onClick={(): void => onChangeConfig(config)}>
      Search Fields Tab
    </button>
  ),
}));
jest.mock('../RelatedTablesTab', () => ({
  RelatedTablesTab: () => <div>Related Tables Tab</div>,
}));
jest.mock('../ResultsOrderingTab', () => ({
  ResultsOrderingTab: () => <div>Results Ordering Tab</div>,
}));

beforeEach(() => {
  clearIdStore();
});

const mockConfigResponse = {
  config: {
    tables: [
      {
        tableName: 'CollectionObject',
        displayOrder: 0,
        searchFields: [],
        displayFields: [],
      },
    ],
    relatedQueries: [],
  },
  related_queries_definitions: [],
  schema_metadata: [
    {
      name: 'CollectionObject',
      title: 'Collection Object',
      fields: [],
    },
  ],
};

describe('ExpressSearchConfigEditor', () => {
  overrideAjax('/express_search/config/', mockConfigResponse);

  test('uses provided XML data in app-resource mode', async () => {
    const onChangeJSON = jest.fn();
    const xml =
      '<?xml version="1.0" encoding="UTF-8"?><search><tables><searchtable><tableName>Agent</tableName><displayOrder>0</displayOrder><searchFields><searchfield><fieldName>firstName</fieldName><order>0</order><sortDirection>None</sortDirection></searchfield></searchFields><displayFields><displayfield><fieldName>lastName</fieldName></displayfield></displayFields></searchtable></tables><relatedQueries></relatedQueries></search>';

    mount(
      <ExpressSearchConfigEditor
        onChange={jest.fn()}
        onSetCleanup={jest.fn()}
        onChangeJSON={onChangeJSON}
        initialXmlData={xml}
        useResolvedConfig={false}
      />
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(onChangeJSON).toHaveBeenCalled();
    const latestConfig =
      onChangeJSON.mock.calls[onChangeJSON.mock.calls.length - 1][0];
    expect(latestConfig.tables[0].tableName).toBe('Agent');
    expect(latestConfig.tables[0].searchFields[0].fieldName).toBe('firstName');
  });

  test('reads definitions without adding lookup references to the editor', async () => {
    const onChangeJSON = jest.fn();
    const { findByRole } = mount(
      <ExpressSearchConfigEditor
        initialXmlData={`<search>
          <tables><searchtable><tableName>Agent</tableName></searchtable></tables>
          <relatedQueries><relatedquery><id>9</id></relatedquery></relatedQueries>
          <tableIdHash><entry><searchtable reference="../../../tables/searchtable"/></entry></tableIdHash>
          <tableNameHash><entry><searchtable reference="../../../tables/searchtable"/></entry></tableNameHash>
          <relatedQueryIdHash><entry><relatedquery reference="../../../relatedQueries/relatedquery"/></entry></relatedQueryIdHash>
        </search>`}
        onChangeJSON={onChangeJSON}
        useResolvedConfig={false}
      />
    );

    await findByRole('tablist');
    expect(onChangeJSON).toHaveBeenCalledWith({
      tables: [expect.objectContaining({ tableName: 'Agent' })],
      relatedQueries: [expect.objectContaining({ id: '9' })],
    });
  });

  test('renders loading state initially', async () => {
    const { getByText } = mount(
      <ExpressSearchConfigEditor
        onChange={jest.fn()}
        onSetCleanup={jest.fn()}
      />
    );
    expect(getByText('Loading...')).toBeInTheDocument();

    // Wait for it to finish loading to avoid act warnings
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  });

  test('omits blank entries when serializing an edited app resource', async () => {
    const onChange = jest.fn();
    const { findByRole, user } = mount(
      <ExpressSearchConfigEditor
        initialXmlData={`<search>
          <tables>
            <searchtable><tableName/></searchtable>
            <searchtable><tableName> </tableName></searchtable>
            <searchtable>
              <tableName>Agent</tableName>
              <searchFields>
                <searchfield><fieldName/></searchfield>
                <searchfield><fieldName>lastName</fieldName></searchfield>
              </searchFields>
              <displayFields>
                <displayfield><fieldName>firstName</fieldName></displayfield>
                <displayfield/>
              </displayFields>
            </searchtable>
            <searchtable><tableName>Loan</tableName></searchtable>
          </tables>
          <relatedQueries>
            <relatedquery isactive="true"><id/></relatedquery>
            <relatedquery isactive="false"><id>9</id></relatedquery>
          </relatedQueries>
        </search>`}
        onChange={onChange}
        useResolvedConfig={false}
      />
    );

    await user.click(await findByRole('button', { name: 'Search Fields Tab' }));

    const [serialize] = onChange.mock.calls[0];
    const savedXml = new DOMParser().parseFromString(
      serialize(),
      'application/xml'
    );
    const values = (selector: string) =>
      Array.from(
        savedXml.querySelectorAll(selector),
        (node) => node.textContent
      );

    expect(values('searchtable > tableName')).toEqual(['Agent', 'Loan']);
    expect(values('searchfield > fieldName')).toEqual(['lastName']);
    expect(values('displayfield > fieldName')).toEqual(['firstName']);
    expect(values('relatedquery > id')).toEqual(['9']);
  });

  test('renders tabs after data load', async () => {
    const { findByRole } = mount(
      <ExpressSearchConfigEditor
        onChange={jest.fn()}
        onSetCleanup={jest.fn()}
      />
    );

    expect(await findByRole('tablist')).toBeInTheDocument();
  });

  test('switches tabs correctly', async () => {
    const { findByRole, findByText, getByRole, user } = mount(
      <ExpressSearchConfigEditor
        onChange={jest.fn()}
        onSetCleanup={jest.fn()}
      />
    );

    // Initial tab
    expect(
      await findByRole('button', { name: 'Search Fields Tab' })
    ).toBeInTheDocument();

    // Click Related Tables
    const relatedTab = getByRole('tab', { name: /Related Tables/i });
    await act(async () => {
      await user.click(relatedTab);
    });

    expect(await findByText('Related Tables Tab')).toBeInTheDocument();

    // Click Results Ordering
    const resultsTab = getByRole('tab', { name: /Results Ordering/i });
    await act(async () => {
      await user.click(resultsTab);
    });
    expect(await findByText('Results Ordering Tab')).toBeInTheDocument();
  });
});
