import { renderHook, waitFor } from '@testing-library/react';

import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { getAppResourceUrl } from '../../../utils/ajax/helpers';
import { getResourceApiUrl } from '../../DataModel/resource';
import { serializeResource } from '../../DataModel/serializers';
import { tables } from '../../DataModel/tables';
import { exportsForTests } from '../EditorWrapper';
import { appResourceSubTypes } from '../types';
import { staticAppResources } from './staticAppResources';

requireContext();

const { useInitialData } = exportsForTests;

describe('useInitialData', () => {
  const resource = staticAppResources.appResources[0];
  const spAppResourceDataId = 1;
  const spAppResourceData = {
    id: 1,
    data: 'This is sp app resource data',
    _tableName: 'spappresourcedata',
  };

  overrideAjax(
    getResourceApiUrl('SpAppResourceData', spAppResourceDataId),
    spAppResourceData
  );

  test('case: spAppResourceData', async () => {
    const { result } = renderHook(() =>
      useInitialData(resource, spAppResourceDataId, undefined)
    );

    await waitFor(() => {
      expect(result.current).toBe(spAppResourceData.data);
    });
  });

  test('case: using static template file', async () => {
    const templateFile = 'icons_disciplines.xml';

    const { result } = renderHook(() =>
      useInitialData(resource, undefined, templateFile)
    );

    await waitFor(() => {
      // Eventually, it would return string.
      expect(typeof result.current).toBe('string');
      expect(result.current).not.toBe('');
    });
  });

  test('case: not using template', async () => {
    // We use this below assumption
    expect(appResourceSubTypes.userPreferences.useTemplate).toBe(false);

    const preferenceResource = new tables.SpAppResource.Resource({
      id: 5,
      name: 'UserPreferences',
      mimeType: undefined,
    });

    const { result } = renderHook(() =>
      useInitialData(
        serializeResource(preferenceResource),
        undefined,
        undefined
      )
    );

    await waitFor(() => {
      expect(result.current).toBe(false);
    });
  });

  test('case: using template', async () => {
    const { result } = renderHook(() =>
      useInitialData(staticAppResources.appResources[2], undefined, undefined)
    );

    await waitFor(() => {
      expect(typeof result.current).toBe('string');
    });
  });

  overrideAjax(
    getAppResourceUrl('UIFormatters', 'quiet'),
    '<formats data-local-count="1"><format name="Local"/><format name="Inherited"/></formats>'
  );

  test('a new field formatter resource only copies local definitions', async () => {
    const formatters = new tables.SpAppResource.Resource({
      name: 'UIFormatters',
      mimeType: 'text/xml',
    });
    const { result } = renderHook(() =>
      useInitialData(serializeResource(formatters), undefined, undefined)
    );

    await waitFor(() =>
      expect(result.current).toBe('<formats><format name="Local"/></formats>')
    );
  });
});
