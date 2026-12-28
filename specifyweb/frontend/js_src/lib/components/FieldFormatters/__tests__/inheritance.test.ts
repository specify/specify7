import { overrideAjax } from '../../../tests/ajax';
import { requireContext } from '../../../tests/helpers';
import { getAppResourceUrl } from '../../../utils/ajax/helpers';
import { serializeResource } from '../../DataModel/serializers';
import { getFrontEndPickLists } from '../../PickLists/definitions';
import { getUiFormatters } from '..';

overrideAjax(
  getAppResourceUrl('UIFormatters'),
  `<formats data-local-count="1">
    <format system="false" name="GridRef" class="edu.ku.brc.specify.datamodel.Locality" fieldname="text3">
      <field type="numeric" size="4" />
    </format>
    <format system="false" name="CatalogNumber" class="edu.ku.brc.specify.datamodel.CollectionObject" fieldname="catalogNumber">
      <field type="numeric" size="6" />
    </format>
    <format system="true" name="CatalogNumberNumeric">
      <external>edu.ku.brc.specify.ui.CatalogNumberUIFieldFormatter</external>
    </format>
  </formats>`
);
requireContext();

test('only formats in the stored resource have an edit index', () => {
  const formatters = getUiFormatters();
  expect(formatters.GridRef.originalIndex).toBe(0);
  expect(formatters.CatalogNumber.originalIndex).toBeUndefined();
  expect(formatters.CatalogNumberNumeric.originalIndex).toBeUndefined();
});

test('Add Collection offers inherited catalog number formats', () => {
  const pickList = getFrontEndPickLists().Collection!.catalogNumFormatName!;
  const { pickListItems } = serializeResource(pickList);
  expect(pickListItems.map(({ value }) => value)).toEqual([
    'CatalogNumber',
    'CatalogNumberNumeric',
  ]);
  expect(getUiFormatters().CatalogNumberNumeric.format('4')).toBe('000000004');
});
