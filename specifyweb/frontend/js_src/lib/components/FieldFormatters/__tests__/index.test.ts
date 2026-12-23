import { mockTime, requireContext } from '../../../tests/helpers';
import { fieldFormatterToParser } from '../../../utils/parser/definitions';
import { parseValue } from '../../../utils/parser/parse';
import { localized } from '../../../utils/types';
import { getField } from '../../DataModel/helpers';
import { tables } from '../../DataModel/tables';
import * as initialContext from '../../InitialContext';
import { syncers } from '../../Syncer/syncers';
import { toSimpleXmlNode, xmlToJson } from '../../Syncer/xmlToJson';
import { updateXml } from '../../Syncer/xmlToString';
import { xmlToSpec } from '../../Syncer/xmlUtils';
import {
  fetchContext,
  fieldFormatterTypeMapper,
  getUiFormatters,
  refreshUiFormatters,
  resolveFieldFormatter,
  UiFormatter,
} from '..';
import { exportsForTests, fieldFormattersSpec } from '../spec';
import { parseFormatter } from './helpers';

const { trimRegexString } = exportsForTests;

test('regular expression anchors and JavaScript slashes are removed', () => {
  expect(trimRegexString('/^ABC-\\d{3}$/')).toBe('ABC-\\d{3}');
  expect(trimRegexString('^ABC-\\d{3}$')).toBe('ABC-\\d{3}');
  expect(trimRegexString('ABC-\\d{3}')).toBe('ABC-\\d{3}');
});

mockTime();
requireContext();

test('resolved formatters keep their configured title and fall back to the name', () => {
  const definition = parseFormatter(
    '<formats><format name="AccessionCode" title="Accession number" class="Accession" fieldName="accessionNumber" system="false"><field type="numeric" size="3"/></format></formats>'
  );
  expect(resolveFieldFormatter(definition, 0)?.title).toBe('Accession number');
  expect(
    resolveFieldFormatter({ ...definition, title: localized('') }, 0)?.title
  ).toBe('AccessionCode');
});

test('catalog numbers use the primary format first, then complete alternatives', () => {
  const xml = new DOMParser().parseFromString(
    `<formats>
      <format name="CatalogNumberNumeric" system="true">
        <external>edu.ku.brc.specify.ui.CatalogNumberUIFieldFormatter</external>
        <alternative><field type="regex" size="9" value="X-[0-9]{1,8}"/></alternative>
        <alternative><field type="regex" size="9" value="MNHN-(AC|IC)-[0-9]{4}"/></alternative>
        <alternative><field type="regex" size="9" value="MNHN-MNHN-[0-9]{4}"/></alternative>
      </format>
    </formats>`,
    'text/xml'
  );
  const xmlSpec = fieldFormattersSpec();
  const syncer = syncers.object(xmlSpec);
  const parsed = syncer.serializer(
    toSimpleXmlNode(xmlToJson(xml.documentElement))
  );
  const [spec] = parsed.fieldFormatters;
  const alternatives = spec.alternatives.slice(1);
  const roundTripped = new DOMParser().parseFromString(
    updateXml(
      syncer.deserializer({
        ...parsed,
        fieldFormatters: [{ ...spec, alternatives }],
      })
    ),
    'text/xml'
  );
  const saved = xmlToSpec(roundTripped.documentElement, xmlSpec)
    .fieldFormatters[0];
  expect(saved.alternatives.map(({ parts }) => parts[0].placeholder)).toEqual(
    alternatives.map(({ parts }) => parts[0].placeholder)
  );
  const formatter = resolveFieldFormatter(spec, 0)!;
  const parser = fieldFormatterToParser({}, formatter);

  expect(parser.value).toBe('#########');
  expect(parser.pattern).toBeUndefined();
  expect(parseValue(parser, undefined, '4')).toMatchObject({
    isValid: true,
    parsed: '000000004',
  });
  expect(parseValue(parser, undefined, 'MNHN-AC-0412')).toMatchObject({
    isValid: true,
    parsed: 'MNHN-AC-0412',
  });
  expect(formatter.format('MNHN-IC-0412')).toBe('MNHN-IC-0412');
  expect(formatter.format('MNHN-MNHN-0412')).toBe('MNHN-MNHN-0412');
  expect(formatter.format('MNHN-IC-0412\n')).toBeUndefined();
  expect(parseValue(parser, undefined, 'MNHN-AC-41')).toMatchObject({
    isValid: false,
  });
});

test('the accession number field accepts whole matches from alternative formats', () => {
  const definition = parseFormatter(`<formats>
      <format name="AccessionDemo" system="false"
              class="edu.ku.brc.specify.datamodel.Accession" fieldname="accessionNumber">
        <field type="constant" size="4" value="ACC-"/>
        <field type="numeric" size="3" inc="true"/>
        <alternative>
          <field type="constant" size="4" value="OLD-"/>
          <field type="numeric" size="3" inc="true"/>
        </alternative>
      </format>
    </formats>`);
  const formatter = resolveFieldFormatter(definition, 0)!;
  const parser = fieldFormatterToParser(definition.field!, formatter);

  expect(parser.value).toBe('ACC-###');
  expect(parser.fieldFormats?.map(({ label }) => label)).toEqual([
    'ACC-###',
    'OLD-###',
  ]);
  expect(parseValue(parser, undefined, 'OLD-###')).toMatchObject({
    isValid: true,
    parsed: 'OLD-###',
  });
  expect(parseValue(parser, undefined, 'OLD-007')).toMatchObject({
    isValid: true,
    parsed: 'OLD-007',
  });
  expect(formatter.isValidRange('OLD-7', 'OLD-10')).toBe(true);
  expect(formatter.isValidRange('ACC-007', 'OLD-010')).toBe(false);
  expect(formatter.isValidRange('OLD-007', 'OLD-###')).toBe(false);
  expect(formatter.format('C-123', true)).toBeUndefined();
  expect(parseValue(parser, undefined, 'C-123').isValid).toBe(false);
  expect(parseValue(parser, undefined, 'prefix-OLD-007')).toMatchObject({
    isValid: false,
  });
});

test.each([
  ['<field type="separator" value="1" size="1"/>', '1111', '11111'],
  ['<field type="year" value="YEAR" size="4"/>', '1234567', '12345678'],
])('numeric parts around %s require full widths', (middle, short, full) => {
  const definition =
    parseFormatter(`<formats><format name="Test" system="false" class="Accession" fieldName="text1">
      <field type="numeric" size="2"/>${middle}<field type="numeric" size="2"/>
    </format></formats>`);
  const parser = fieldFormatterToParser(
    {},
    resolveFieldFormatter(definition, 0)!
  );
  expect(parseValue(parser, undefined, short).isValid).toBe(false);
  expect(parseValue(parser, undefined, full).isValid).toBe(true);
});

test('exact automatic matches win over manual formats, which win over padding', () => {
  const definition =
    parseFormatter(String.raw`<formats><format name="MNHN" system="false" class="CollectionObject" fieldName="catalogNumber">
      <field type="regex" value="^MNHN-(?:IC|ZA)-(?:[A-Z]{1,4}-)?(?:\d{4}-)?\d+$"/>
      <alternative><field type="regex" value="^MNHN-IC-\d+$"/></alternative>
      <alternative><field type="constant" size="8" value="MNHN-IC-"/><field type="numeric" size="9" inc="true"/></alternative>
    </format></formats>`);
  const formatter = resolveFieldFormatter(definition, 0)!;
  const [manual, , automatic] = formatter.variants;
  expect(formatter.resolve('MNHN-IC-000000001')?.variant).toBe(automatic);
  expect(formatter.resolve('MNHN-IC-123', true)?.variant).toBe(manual);
  expect(formatter.format('MNHN-IC-123', true)).toBe('MNHN-IC-123');
  expect(formatter.format('MNHN-ZA-AC-1893-0412')).toBe('MNHN-ZA-AC-1893-0412');
  expect(formatter.format('MNHN-X-123')).toBeUndefined();
});

test('plain input expands only unique abbreviations after exact matching', () => {
  const definition =
    parseFormatter(`<formats><format name="Code" system="false" class="Accession" fieldName="text1">
      <field type="constant" value="A-" size="2"/><field type="numeric" size="3"/>
      <alternative><field type="constant" value="A-" size="2"/><field type="numeric" size="4"/></alternative>
      <alternative><field type="constant" value="HERP-" size="5"/><field type="numeric" size="9"/></alternative>
    </format></formats>`);
  const parser = fieldFormatterToParser(
    {},
    resolveFieldFormatter(definition, 0)!
  );
  expect(parseValue(parser, undefined, 'HERP-10')).toMatchObject({
    parsed: 'HERP-000000010',
  });
  expect(parseValue(parser, undefined, 'A-7').isValid).toBe(false);
  expect(parseValue(parser, undefined, 'A-007')).toMatchObject({
    parsed: 'A-007',
  });
});

test('series endpoints must advance all incrementing parts together', () => {
  const definition =
    parseFormatter(`<formats><format name="Series" class="Accession" fieldName="text1" system="false">
    <field type="constant" size="1" value="R"/><field type="numeric" size="2" inc="true"/>
    <field type="separator" size="1" value="-"/><field type="numeric" size="3" inc="true"/>
  </format></formats>`);
  const formatter = resolveFieldFormatter(definition, 0)!;
  expect(formatter.isValidRange('R01-001', 'R02-002')).toBe(true);
  expect(formatter.isValidRange('R01-001', 'R02-001')).toBe(false);
});

test('single sequence uses the configured regex example when selecting the default', () => {
  const definition =
    parseFormatter(`<formats><format name="Test" system="false" class="Accession" fieldName="text1">
      <field type="regex" value="R[0-9]" pattern="R1" size="2"/>
      <field type="numeric" size="3" inc="true"/>
    </format></formats>`);
  const formatter = resolveFieldFormatter(definition, 0)!;
  expect(formatter.sequencePlaceholders).toEqual(['R1###']);
});

test('skip invalid sequence examples when selecting the default', () => {
  const definition =
    parseFormatter(`<formats><format name="Test" system="false" class="Accession" fieldName="text1">
      <field type="regex" value="R[0-9]" pattern="Example" size="2"/>
      <field type="numeric" size="3" inc="true"/>
      <alternative><field type="constant" value="7-" size="2"/><field type="numeric" size="3" inc="true"/></alternative>
    </format></formats>`);
  const formatter = resolveFieldFormatter(definition, 0)!;
  expect(formatter.sequencePlaceholders).toEqual(['7-###']);
  expect(fieldFormatterToParser({}, formatter).value).toBe('7-###');
});

test('fixed segments and regex capture groups stay separate from editable values', () => {
  const definition =
    parseFormatter(`<formats><format name="Code" system="false" class="Accession" fieldName="text1">
      <field type="constant" size="2" value="A-"/>
      <field type="regex" size="2" value="(AB|CD)"/>
      <field type="separator" size="1" value="/"/>
      <field type="alphanumeric" size="2" value="AA"/>
      <field type="constant" size="2" value="-Z"/>
    </format></formats>`);
  const formatter = resolveFieldFormatter(definition, 0)!;
  const [format] = formatter.fieldFormats(true);
  expect(formatter.format('A-CD/X2-Z')).toBe('A-CD/X2-Z');
  expect(format.literals).toEqual(['A-', '/', '-Z']);
  expect(format.split('A-CD/X2-Z')).toEqual(['CD', 'X2']);
  expect(format.slots[1].acceptsPartial('X2')).toBe(true);
  expect(format.slots[1].acceptsPartial('X!')).toBe(false);
});

test('field formatters are fetched and parsed correctly', async () =>
  expect(fetchContext).resolves.toMatchSnapshot());

const getFormatter = (): UiFormatter | undefined =>
  getField(tables.CollectionObject, 'catalogNumber')?.getUiFormatter();

const getSecondFormatter = (): UiFormatter | undefined =>
  getUiFormatters().AccessionNumber;

describe('defaultValue', () => {
  test('catalog number', () =>
    expect(getFormatter()?.defaultValue).toBe('#########'));

  test('accession number', () =>
    expect(getSecondFormatter()?.defaultValue).toBe('YEAR-AA-###'));
});

describe('placeholder', () => {
  test('catalog number', () =>
    expect(getUiFormatters().CatalogNumberNumericRegex?.placeholder).toBe(
      '####[-A]'
    ));
  test('accession number', () =>
    expect(getSecondFormatter()?.placeholder).toBe('YEAR-AA-###'));
});

describe('regex', () => {
  test('catalog number', () =>
    expect(getFormatter()?.regex.source).toBe('^(#########|\\d{0,9})$'));
  test('accession number', () =>
    expect(getSecondFormatter()?.regex.source).toBe(
      '^(YEAR|\\d{4})(-)([a-zA-Z0-9]{2})(-)(###|\\d{3})$'
    ));
});

describe('format', () => {
  test('catalog number', () =>
    expect(getFormatter()?.format('4')).toBe('000000004'));

  test('overly long catalog number', () =>
    expect(getFormatter()?.format('0000000004')).toBeUndefined());

  test('invalid catalog number', () =>
    expect(getFormatter()?.format('a')).toBeUndefined());

  test('standalone regex backreferences retain their original numbering', () => {
    const definition = parseFormatter(
      '<formats><format name="Code" system="false" class="Accession" fieldName="text1"><field type="regex" value="([A-Z])\\1" size="2"/></format></formats>'
    );
    const formatter = resolveFieldFormatter(definition, 0)!;
    expect(formatter.regex.test('AA')).toBe(true);
    expect(formatter.format('AA')).toBe('AA');
    expect(formatter.format('AB')).toBeUndefined();
  });

  test('grouped regex preserves full value', () => {
    const formatter = new UiFormatter(
      false,
      localized('GroupedRegex'),
      [
        new fieldFormatterTypeMapper.regex({
          size: 1,
          placeholder: localized(
            '(CANB|CBG|CNS|JCT|QRS)-([0-9]{4})-([0-9]{3})'
          ),
          autoIncrement: false,
          byYear: false,
          regexPlaceholder: localized('eg. CANB-2024-001'),
        }),
      ],
      undefined,
      undefined,
      'GroupedRegex'
    );

    expect(formatter.format('CNS-2026-503')).toBe('CNS-2026-503');
    expect(formatter.format('CBG-1091-030')).toBe('CBG-1091-030');
    expect(formatter.format('CANB-2026-002')).toBe('CANB-2026-002');
  });

  test('numeric decimal depth regex formats full value', () => {
    const formatter = new UiFormatter(
      true,
      localized('NumericDecimalDepth'),
      [
        new fieldFormatterTypeMapper.regex({
          size: 9,
          placeholder: localized('(?:0|[1-9]\\d{0,3})(?:\\.\\d+)?'),
          autoIncrement: false,
          byYear: false,
          regexPlaceholder: localized(''),
        }),
      ],
      undefined,
      undefined,
      'NumericDecimalDepth'
    );

    expect(formatter.format('12.34')).toBe('12.34');
    expect(formatter.format('0')).toBe('0');
  });

  test('catalog number entry book regex formats full value', () => {
    const formatter = new UiFormatter(
      false,
      localized('CatalogNumberEntryBook'),
      [
        new fieldFormatterTypeMapper.regex({
          size: 9,
          placeholder: localized(
            '(?:[1-9]\\d{0,3})\\.(?:00[1-9]|0[1-9]\\d|100)[A-Za-z]?'
          ),
          autoIncrement: false,
          byYear: false,
          regexPlaceholder: localized('ex: 1.001 + {a,b,...} (opt.)'),
        }),
      ],
      undefined,
      undefined,
      'CatalogNumberEntryBook'
    );

    expect(formatter.format('1.001a')).toBe('1.001a');
    expect(formatter.format('9999.100')).toBe('9999.100');
  });
});

test('catalog range support follows the layout, independent of its name', () => {
  const xml = new DOMParser().parseFromString(
    `<formats>
      <format system="false" name="CustomSeries" class="CollectionObject" fieldname="catalogNumber">
        <field type="numeric" size="5"/>
      </format>
      <format system="false" name="CatalogNumber" class="CollectionObject" fieldname="catalogNumber">
        <field type="alpha" size="5"/>
      </format>
    </formats>`,
    'text/xml'
  );
  const definitions = xmlToSpec(xml.documentElement, fieldFormattersSpec());
  expect(
    definitions.fieldFormatters.map(
      (definition, index) =>
        resolveFieldFormatter(definition, index)?.supportsCatalogRanges
    )
  ).toEqual([true, false]);
});

test('regex sequences distinguish the request mask from manual identifiers', () => {
  const definition =
    parseFormatter(`<formats><format name="Sequence" system="false" class="CollectionObject" fieldname="catalogNumber">
      <field type="regex" value="^MNHN[0-9]{8}$" inc="true" pattern="MNHN00000001"/>
    </format></formats>`);
  const formatter = resolveFieldFormatter(definition, 0)!;
  const parser = fieldFormatterToParser({}, formatter);
  expect(parser.value).toBe('MNHN########');
  expect(formatter.sequencePlaceholders).toEqual(['MNHN########']);
  expect(formatter.format('MNHN00000001')).toBe('MNHN00000001');
  for (const value of [
    'MNHN-A-123',
    'MNHN123',
    'X-MNHN00000001',
    'MNHN000000012',
  ]) {
    expect(formatter.format(value)).toBeUndefined();
    expect(parseValue(parser, undefined, value)).toMatchObject({
      isValid: true,
      parsed: value,
    });
  }
  const strict = resolveFieldFormatter(
    {
      ...definition,
      parts: definition.parts.map((part) => ({
        ...part,
        autoIncrement: false,
      })),
    },
    0
  )!;
  expect(strict.canAutonumber()).toBe(false);
  expect(
    parseValue(fieldFormatterToParser({}, strict), undefined, 'MNHN-A-123')
      .isValid
  ).toBe(false);
});

test('a variable-width regex stays validation-only even with the increment flag', () => {
  const part = new fieldFormatterTypeMapper.regex({
    size: 12,
    placeholder: localized('^MNHN[0-9]+$'),
    autoIncrement: true,
    byYear: false,
  });
  expect(part.canAutonumber()).toBe(false);
  expect(part.placeholderOrValueAsRegex).toBe('MNHN[0-9]+');
});

test('a failed concurrent refresh keeps the successful formatter map', async () => {
  const load = jest.spyOn(initialContext, 'load');
  try {
    load
      .mockResolvedValueOnce(
        new DOMParser().parseFromString('<formats/>', 'text/xml')
          .documentElement
      )
      .mockRejectedValueOnce(new Error('reload failed'));
    const successful = refreshUiFormatters();
    expect(refreshUiFormatters({ reusePending: true })).toBe(successful);
    await expect(refreshUiFormatters()).rejects.toThrow('reload failed');
    const result = await successful;
    expect(getUiFormatters()).toBe(result);
    await expect(fetchContext).resolves.toBe(getUiFormatters());
  } finally {
    load.mockRestore();
  }
});
