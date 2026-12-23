import { requireContext } from '../../../tests/helpers';
import { resolveFieldFormatter } from '../../FieldFormatters';
import { fieldFormattersSpec } from '../../FieldFormatters/spec';
import { xmlToSpec } from '../../Syncer/xmlUtils';
import { resolveFileNames } from '../utils';
import { generateUploadSpec } from '../SelectUploadPath';

requireContext();

describe('generateUploadSpec catalog number result formatting', () => {
  test('preserves catalog numbers that do not match the schema formatter', () =>
    expect(
      generateUploadSpec('collectionObjectCatalogNumber').formatQueryResults!(
        'F-250750'
      )
    ).toBe('F-250750'));

  test('keeps canonical formatting for values accepted by the schema formatter', () =>
    expect(
      generateUploadSpec('collectionObjectCatalogNumber').formatQueryResults!(
        '123'
      )
    ).toBe('000000123'));
});

test.each([
  ['F-250750.jpg', 'F-250750'],
  ['FISH-000000123.jpg', 'FISH-000000123'],
  ['MNHN00000001.jpg', 'MNHN00000001'],
  ['123.jpg', '000000123'],
  ['000000123(2).jpg', '000000123'],
  ['000000123456.jpg', '000000123456'],
])('matches the complete catalogue number in %s', (file, expected) => {
  const spec = generateUploadSpec('collectionObjectCatalogNumber');
  expect(
    resolveFileNames(file, spec.formatQueryResults!, spec.fieldFormatter)
  ).toBe(expected);
});

test('a complete alternative takes priority over a shorter matching prefix', () => {
  const xml = new DOMParser().parseFromString(
    `<formats><format name="Numbers" system="false" class="CollectionObject" fieldname="catalogNumber">
      <field type="numeric" size="3"/>
      <alternative><field type="regex" value="^[0-9]{3}-[A-Z]+$"/></alternative>
    </format></formats>`,
    'text/xml'
  );
  const [definition] = xmlToSpec(
    xml.documentElement,
    fieldFormattersSpec()
  ).fieldFormatters;
  const formatter = resolveFieldFormatter(definition, 0)!;
  expect(
    resolveFileNames(
      '123-ABC.jpg',
      (value) => formatter.format(String(value)),
      formatter
    )
  ).toBe('123-ABC');
});
