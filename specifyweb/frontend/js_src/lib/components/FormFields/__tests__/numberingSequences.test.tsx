import { act, fireEvent, screen } from '@testing-library/react';
import React from 'react';

import { commonText } from '../../../localization/common';
import { formsText } from '../../../localization/forms';
import { localized } from '../../../utils/types';
import { requireContext } from '../../../tests/helpers';
import { mount } from '../../../tests/reactUtils';
import { fieldFormatterToParser } from '../../../utils/parser/definitions';
import { tables } from '../../DataModel/tables';
import { resolveFieldFormatter } from '../../FieldFormatters';
import { parseFormatter } from '../../FieldFormatters/__tests__/helpers';
import type { FieldFormatter } from '../../FieldFormatters/spec';
import { parseFormField } from '../../FormParse/fields';
import { SaveButton } from '../../Forms/Save';
import {
  SetUnloadProtectsContext,
  UnloadProtectsContext,
} from '../../Router/UnloadProtect';
import { toSimpleXmlNode, xmlToJson } from '../../Syncer/xmlToJson';
import { userPreferences } from '../../Preferences/userPreferences';
import { UiField } from '../Field';
import { SegmentedField } from '../SegmentedField';

requireContext();

const single = `
      <field type="constant" size="9" value="DEMO-TOL-"/>
      <field type="numeric" size="4" inc="true"/>`;
const layouts = {
  single,
  overlapping: `
      <field type="regex" value="^MNHN-(?:IC|ZA)-[0-9]+$" pattern="MNHN-IC-123"/>
      <alternative><field type="constant" size="8" value="MNHN-IC-"/><field type="numeric" size="9" inc="true"/></alternative>`,
  multiple: `${single}
      <alternative><field type="constant" size="9" value="DEMO-OLD-"/><field type="numeric" size="3" inc="true"/></alternative>
      <alternative><field type="constant" size="4" value="REF-"/><field type="regex" size="3" value="[0-9]{1,3}" pattern="999"/></alternative>
      <alternative><field type="constant" size="9" value="DEMO-TOL-"/><field type="regex" size="3" value="[0-9]{1,3}" pattern="999"/></alternative>
      <alternative><field type="constant" size="3" value="YR-"/><field type="year" size="4" value="YEAR"/><field type="separator" size="1" value="/"/><field type="numeric" size="3" inc="true"/></alternative>
      <alternative><field type="constant" size="3" value="AB-"/><field type="numeric" size="3" inc="true"/></alternative>
      <alternative><field type="constant" size="3" value="AB-"/><field type="numeric" size="3" inc="true"/><field type="alpha" size="2" value="AA"/></alternative>
      <alternative><field type="constant" size="5" value="HERP-"/><field type="numeric" size="9" value="#########" pattern="123" inc="true"/></alternative>
      <alternative><field type="constant" size="4" value="BOX-"/><field type="numeric" size="3"/><field type="separator" size="1" value="/"/><field type="numeric" size="2"/></alternative>`,
  nested: `
      <field type="constant" size="4" value="REF-"/><field type="regex" size="3" value="[0-9]{1,3}" pattern="999"/>
      <alternative><field type="constant" size="2" value="A-"/><field type="numeric" size="3"/></alternative>
      <alternative><field type="constant" size="2" value="A-"/><field type="numeric" size="4"/></alternative>
      <alternative><field type="constant" size="5" value="REF-1"/><field type="numeric" size="4"/></alternative>`,
  mixed: `
      <field type="alphanumeric" size="1" value="F"/><field type="separator" size="1" value="-"/><field type="numeric" size="6" inc="true"/>
      <alternative><field type="constant" size="5" value="FISH-"/><field type="numeric" size="9" inc="true"/></alternative>`,
  year: `
      <field type="constant" size="3" value="YR-"/><field type="year" size="4" value="YEAR"/>
      <field type="separator" size="1" value="/"/><field type="numeric" size="3" inc="true"/>`,
  regex: `<field type="regex" value="^MNHN[0-9]{8}$" inc="true"/>`,
};

function renderField(
  existing?: string,
  {
    required = false,
    external,
    cellXml,
    inheritedPattern,
    layout = 'multiple',
    whiteSpaceSensitive = false,
  }: {
    readonly required?: boolean;
    readonly external?: FieldFormatter['external'];
    readonly cellXml?: string;
    readonly inheritedPattern?: RegExp;
    readonly layout?: keyof typeof layouts;
    readonly whiteSpaceSensitive?: boolean;
  } = {}
) {
  const resource = new tables.Accession.Resource(
    existing === undefined ? {} : { id: 1, text1: existing },
    { noBusinessRules: true }
  );
  const definition =
    parseFormatter(`<formats><format name="Test" system="false" class="Accession" fieldName="text1">
      ${layouts[layout]}
      ${whiteSpaceSensitive ? '<alternative><field type="regex" size="7" value=" REF-[0-9] " pattern=" REF-1 "/></alternative>' : ''}
    </format></formats>`);
  const field = tables.Accession.strictGetLiteralField('text1');
  const parser = fieldFormatterToParser(
    field,
    resolveFieldFormatter(
      external ? { ...definition, external } : definition,
      0
    )!
  );
  const cell =
    cellXml === undefined
      ? undefined
      : parseFormField({
          cell: toSimpleXmlNode(
            xmlToJson(
              new DOMParser().parseFromString(cellXml, 'text/xml')
                .documentElement
            )
          ),
          fields: [field],
          table: tables.Accession,
          getProperty: () => undefined,
        });
  const { user } = mount(
    <UiField
      field={field}
      id="number"
      name="text1"
      parser={{
        ...parser,
        whiteSpaceSensitive,
        required,
        pattern: inheritedPattern ?? parser.pattern,
      }}
      richFieldFormatting={
        cell?.type === 'Text' ? cell.richFieldFormatting : undefined
      }
      resource={resource}
    />
  );
  return { resource, user };
}

test('leaving an empty required sequence initializes the year and number', async () => {
  const { user, resource } = renderField('', {
    required: true,
    layout: 'year',
  });
  await user.click(screen.getAllByRole('textbox')[1]);
  await user.tab();
  expect(resource.get('text1')).toBe(`YR-${new Date().getFullYear()}/###`);
});

test('parent rerenders preserve the unpadded draft when format objects are recreated', async () => {
  const definition = parseFormatter(
    '<formats><format name="Test" class="Accession" fieldName="text1" system="false"><field type="numeric" size="3"/></format></formats>'
  );
  function Parent(): JSX.Element {
    const [value, setValue] = React.useState('');
    const formats = resolveFieldFormatter(definition, 0)!.fieldFormats(true);
    return (
      <SegmentedField
        formats={formats}
        id="number"
        name="number"
        value={value}
        onChange={setValue}
        validationRef={jest.fn()}
        fallback={<span />}
      />
    );
  }
  const { user } = mount(<Parent />);
  const input = screen.getByRole('textbox');
  await user.type(input, '7');
  expect(input).toHaveValue('7');
  expect(screen.getByText('00')).toBeInTheDocument();
  await user.type(input, '8');
  expect(input).toHaveValue('78');
  await user.tab();
  expect(input).toHaveValue('078');
});

test('new records can change sequence and enter a manual value', async () => {
  const { resource, user } = renderField();
  const [prefix, series] = screen.getAllByRole('combobox');
  const input = screen.getByRole('textbox');
  expect(input).toHaveValue('');
  expect(input).toHaveAttribute('placeholder', '####');
  expect(series).toHaveDisplayValue('TOL-');
  await user.selectOptions(series, 'OLD-');
  expect(input).toHaveValue('');
  expect(input).toHaveAttribute('placeholder', '###');
  expect(resource.get('text1')).toBe('DEMO-OLD-###');
  await user.selectOptions(prefix, 'REF-');
  expect(screen.getAllByRole('combobox')).toHaveLength(1);
  expect(input).toHaveValue('');
  await user.type(input, '42');
  expect(resource.get('text1')).toBe('REF-42');
});

test('switching compatible prefixes preserves leading zeros', async () => {
  const { resource, user } = renderField('DEMO-OLD-007');
  const [prefix, series] = screen.getAllByRole('combobox');
  expect(prefix).toHaveDisplayValue('DEMO-');
  expect(series).toHaveDisplayValue('OLD-');
  expect(screen.getByRole('textbox')).toHaveValue('007');
  expect(resource.get('text1')).toBe('DEMO-OLD-007');
  await user.selectOptions(series, 'TOL-');
  expect(resource.get('text1')).toBe('DEMO-TOL-007');
});

function prepareSave(resource: ReturnType<typeof renderField>['resource']) {
  const form = document.createElement('form');
  const save = jest.fn(() => false as const);
  mount(
    <SetUnloadProtectsContext.Provider value={jest.fn()}>
      <UnloadProtectsContext.Provider value={[]}>
        <SaveButton resource={resource} form={form} onSaving={save} />
      </UnloadProtectsContext.Provider>
    </SetUnloadProtectsContext.Provider>
  );
  const submit = async () =>
    act(async () => {
      fireEvent.submit(form);
    });
  return { submit, save };
}

test('saving a switch to automatic numbering requires confirmation', async () => {
  const { resource, user } = renderField('F-000012', { layout: 'mixed' });
  const { submit, save } = prepareSave(resource);
  await user.selectOptions(
    screen.getByRole('combobox'),
    screen.getByRole('option', { name: 'FISH-#########' })
  );
  await submit();
  const dialog = screen.getByRole('dialog');
  expect(dialog).toHaveTextContent('F-000012');
  expect(dialog).toHaveTextContent('FISH-#########');
  await user.click(screen.getByRole('button', { name: commonText.cancel() }));
  expect(save).not.toHaveBeenCalled();
  await submit();
  const confirm = () =>
    user.click(
      screen.getByRole('button', { name: formsText.replaceAndSave() })
    );
  // A pending rule changed the requested format while the dialog was open.
  act(() => {
    resource.set('text1', 'F-######');
  });
  await confirm();
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog')).toHaveTextContent('F-######');
  await confirm();
  expect(save).toHaveBeenCalledTimes(1);
});

test.each(['clear', 'paste'])(
  'requests confirmation after a %s that replaces a saved number',
  async (action) => {
    const { resource, user } = renderField('DEMO-TOL-0001', {
      required: true,
      layout: 'single',
    });
    const { submit, save } = prepareSave(resource);
    const input = screen.getByRole('textbox');
    if (action === 'clear') await user.clear(input);
    else {
      await user.dblClick(input);
      await user.paste('DEMO-TOL-####');
    }
    await submit();
    expect(screen.getByRole('dialog')).toHaveTextContent('DEMO-TOL-0001');
    expect(save).not.toHaveBeenCalled();
  }
);

test.each([undefined, 'DEMO-TOL-0001'])(
  'new records and manual edits save without a renumbering prompt (%s)',
  async (existing) => {
    const { resource, user } = renderField(existing, { required: true });
    const { submit, save } = prepareSave(resource);
    if (existing) {
      const input = screen.getByRole('textbox');
      await user.clear(input);
      await user.type(input, '1234');
    }
    await submit();
    expect(save).toHaveBeenCalledTimes(1);
  }
);

test('same-prefix numeric and regex variants resolve as the user types', async () => {
  const { resource, user } = renderField('DEMO-TOL-800');
  const input = screen.getByRole('textbox');
  expect(input).toHaveValue('800');
  await user.clear(input);
  await user.type(input, '0800');
  expect(resource.get('text1')).toBe('DEMO-TOL-0800');
  await user.type(input, '{backspace}');
  expect(resource.get('text1')).toBe('DEMO-TOL-080');
});

test('pasting a whitespace-sensitive identifier preserves both edges', async () => {
  const { resource, user } = renderField('DEMO-TOL-800', {
    whiteSpaceSensitive: true,
  });
  await user.click(screen.getByRole('textbox'));
  await user.paste(' REF-1 ');
  expect(resource.get('text1')).toBe(' REF-1 ');
});

test('pasting complete values changes layout and keeps separators fixed', async () => {
  const { resource, user } = renderField('DEMO-TOL-800');
  const input = screen.getByRole('textbox');
  await user.click(input);
  await user.paste('YR-2026/012');
  expect(resource.get('text1')).toBe('YR-2026/012');
  expect(screen.getByText('/')).toBeInTheDocument();
  const [year, number] = screen.getAllByRole('textbox');
  expect(year).toHaveValue('2026');
  expect(number).toHaveValue('012');
  fireEvent.change(number, { target: { value: 'BAD' } });
  expect(number).toHaveValue('012');
  fireEvent.change(number, { target: { value: '009' } });
  expect(resource.get('text1')).toBe('YR-2026/009');
});

test('unrecognized legacy values stay editable as a whole', () => {
  const { resource } = renderField('legacy');
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.getByRole('textbox')).toHaveValue('legacy');
  expect(resource.get('text1')).toBe('legacy');
});

test('a full pasted identifier switches prefixes without appending the old prefix', async () => {
  const { resource, user } = renderField('DEMO-OLD-123');
  const input = screen.getByRole('textbox');
  await user.click(input);
  await user.paste('DEMO-TOL-0022');
  expect(input).toHaveValue('0022');
  expect(screen.getAllByRole('combobox')[1]).toHaveDisplayValue('TOL-');
  expect(resource.get('text1')).toBe('DEMO-TOL-0022');
});

test('manual regex entries validate against the complete field', async () => {
  const { user } = renderField('REF-123');
  const input = screen.getByRole('textbox');
  await user.type(input, '4');
  await user.tab();
  expect(input).toBeInvalid();
  expect((input as HTMLInputElement).validationMessage).toContain(
    '• DEMO-TOL-####\n• DEMO-OLD-###\n• REF-999\n• DEMO-TOL-999'
  );
  await user.type(input, '{backspace}');
  await user.tab();
  expect(input).toBeValid();
});

test('clearing a required number restores the sequence without inserting editable hashes', async () => {
  const { user, resource } = renderField('DEMO-TOL-800', { required: true });
  const input = screen.getByRole('textbox');
  await user.clear(input);
  await user.tab();
  expect(input).toHaveValue('');
  expect(input).toHaveAttribute('placeholder', '####');
  expect(input).toBeValid();
  expect(resource.get('text1')).toBe('DEMO-TOL-####');
});

test('clearing an optional number leaves the field empty on blur', async () => {
  const { user, resource } = renderField('DEMO-TOL-0800', { layout: 'single' });
  await user.clear(screen.getByRole('textbox'));
  await user.tab();
  expect(resource.get('text1')).toBeNull();
});

test('a format with an adjacent extra part remains selectable while incomplete', async () => {
  const { resource, user } = renderField('AB-012');
  const layout = screen.getAllByRole('combobox')[1];
  await user.selectOptions(layout, 'AB-###AA');
  const [number, letters] = screen.getAllByRole('textbox');
  expect(number).toHaveValue('012');
  await user.type(letters, 'XY');
  expect(resource.get('text1')).toBe('AB-012XY');
  await user.selectOptions(layout, 'AB-###');
  expect(resource.get('text1')).toBe('AB-012');
});

test('typing replaces the automatic mask and clearing manual-only inputs leaves them blank', async () => {
  const { user, resource } = renderField();
  const input = screen.getByRole('textbox');
  await user.type(input, '0082');
  expect(resource.get('text1')).toBe('DEMO-TOL-0082');
  await user.selectOptions(screen.getAllByRole('combobox')[0], 'REF-');
  await user.type(input, '42');
  await user.clear(input);
  expect(resource.get('text1')).toBe('');
});

test('padding a sequence preserves the entered year', async () => {
  const { user, resource } = renderField('YR-2022/123');
  const number = screen.getAllByRole('textbox')[1];
  await user.clear(number);
  expect(number).toHaveValue('');
  expect(number).toHaveAttribute('placeholder', '###');
  expect(resource.get('text1')).toBe('YR-2022/###');
  await user.type(number, '4');
  await user.tab();
  expect(resource.get('text1')).toBe('YR-2022/004');
  expect(number).toHaveValue('004');
  expect(screen.getAllByRole('textbox')[0]).toBeValid();
});

test('only regex slots use stored pattern examples after a type change', async () => {
  const { user, resource } = renderField();
  const prefix = screen.getAllByRole('combobox')[0];
  await user.selectOptions(prefix, 'HERP-');
  const input = screen.getByRole('textbox');
  expect(input).toHaveValue('');
  expect(input).toHaveAttribute('placeholder', '#########');
  expect(resource.get('text1')).toBe('HERP-#########');
  await user.selectOptions(prefix, 'REF-');
  expect(input).toHaveAttribute('placeholder', '999');
});

test('preview zeros stay outside the input while the record is ready to save', async () => {
  const { user, resource } = renderField(undefined, { required: true });
  await user.selectOptions(screen.getAllByRole('combobox')[0], 'HERP-');
  const input = screen.getByRole('textbox');
  await user.type(input, '10');
  expect(input).toHaveValue('10');
  expect(screen.getByText('0000000')).toHaveAttribute('aria-hidden', 'true');
  expect(input).toBeValid();
  expect(resource.get('text1')).toBe('HERP-000000010');
  await user.type(input, '{backspace}');
  expect(input).toHaveValue('1');
  expect(resource.get('text1')).toBe('HERP-000000001');
  await user.type(input, '0');
  await user.tab();
  expect(input).toHaveValue('000000010');
  expect(screen.queryByText('0000000')).toBeNull();
  await user.clear(input);
  expect(input).toHaveValue('');
  expect(resource.get('text1')).toBe('HERP-#########');
});

test('ambiguous widths stay unpadded until the user enters an exact number', async () => {
  const { resource, user } = renderField('A-123', { layout: 'nested' });
  const input = screen.getByRole('textbox');
  await user.clear(input);
  await user.type(input, '7');
  expect(resource.get('text1')).toBe('A-7');
  await user.type(input, '89');
  expect(resource.get('text1')).toBe('A-789');
});

test('partial digits cannot switch to a shorter prefix', async () => {
  const { resource, user } = renderField('REF-12345', { layout: 'nested' });
  const input = screen.getByRole('textbox');
  expect(input).toHaveValue('2345');
  await user.clear(input);
  await user.type(input, '2');
  expect(resource.get('text1')).toBe('REF-10002');
  expect(input).toHaveValue('2');
});

test('a valid shorter alternative takes priority over numeric padding', async () => {
  const { user, resource } = renderField();
  const input = screen.getByRole('textbox');
  await user.type(input, '10');
  expect(resource.get('text1')).toBe('DEMO-TOL-10');
  await user.tab();
  expect(input).toHaveValue('10');
  expect(input).toBeValid();
});

test('an automatic layout wins exact matches but preserves a short whole-field match', async () => {
  const { user, resource } = renderField('MNHN-IC-000000001', {
    layout: 'overlapping',
  });
  const input = screen.getByRole('textbox');
  expect(input).toHaveValue('000000001');
  await user.clear(input);
  await user.type(input, '123');
  await user.tab();
  expect(resource.get('text1')).toBe('MNHN-IC-123');
  expect(input).toBeValid();
});

test('independent numeric parts pad as each is entered', async () => {
  const { user, resource } = renderField();
  await user.selectOptions(screen.getAllByRole('combobox')[0], 'BOX-');
  const [box, item] = screen.getAllByRole('textbox');
  await user.type(box, '7');
  await user.tab();
  expect(box).toHaveValue('007');
  await user.type(item, '2');
  expect(resource.get('text1')).toBe('BOX-007/02');
  await user.tab();
  expect(item).toHaveValue('02');
  expect(box).toBeValid();
});

test('the built-in numeric formatter previews its canonical width', async () => {
  const { user, resource } = renderField(undefined, {
    external: localized('CatalogNumberUIFieldFormatter'),
  });
  const input = screen.getByRole('textbox');
  await user.type(input, '10');
  expect(input).toHaveValue('10');
  expect(screen.getByText('0000000')).toBeInTheDocument();
  expect(resource.get('text1')).toBe('000000010');
  await user.tab();
  expect(input).toHaveValue('000000010');
});

test('double-click selects the full text for native copy and paste until blur', async () => {
  const { user, resource } = renderField('YR-2022/123');
  await navigator.clipboard.writeText('previous');
  await user.dblClick(screen.getAllByRole('textbox')[1]);
  const input = screen.getByRole('textbox');
  expect(input).toHaveFocus();
  expect(input).toHaveValue('YR-2022/123');
  expect(await navigator.clipboard.readText()).toBe('previous');
  await user.copy();
  expect(await navigator.clipboard.readText()).toBe('YR-2022/123');
  await user.paste('DEMO-OLD-007');
  expect(input).toHaveValue('DEMO-OLD-007');
  await user.tab();
  expect(screen.getByRole('textbox')).toHaveValue('007');
  expect(screen.getAllByRole('combobox')[1]).toHaveDisplayValue('OLD-');
  expect(resource.get('text1')).toBe('DEMO-OLD-007');
});

test('rich formatting can be toggled without changing the stored identifier', async () => {
  const { user, resource } = renderField();
  const toggle = (enabled: boolean) =>
    act(() => {
      userPreferences.set('form', 'ui', 'richFieldFormatting', enabled);
    });
  try {
    toggle(false);
    expect(screen.queryByRole('combobox')).toBeNull();
    const input = screen.getByRole('textbox');
    expect(input).toHaveValue('DEMO-TOL-####');
    await user.clear(input);
    await user.type(input, 'DEMO-OLD-007');
    await user.tab();
    expect(input).toBeValid();
    expect(resource.get('text1')).toBe('DEMO-OLD-007');
  } finally {
    toggle(true);
  }
  expect(screen.getByRole('textbox')).toHaveValue('007');
  expect(screen.getAllByRole('combobox')[1]).toHaveDisplayValue('OLD-');
  expect(resource.get('text1')).toBe('DEMO-OLD-007');
});

test('an XML cell can opt out while retaining full-value validation', async () => {
  const { user } = renderField('DEMO-OLD-007', {
    cellXml:
      '<cell type="field" name="text1" uiType="formattedText" richFieldFormatting="false" />',
  });
  expect(screen.queryByRole('combobox')).toBeNull();
  const input = screen.getByRole('textbox');
  expect(input).toHaveValue('DEMO-OLD-007');
  await user.clear(input);
  await user.type(input, 'invalid');
  await user.tab();
  expect(input).toBeInvalid();
  expect((input as HTMLInputElement).validationMessage).toContain(
    '• DEMO-TOL-####\n• DEMO-OLD-###\n• REF-999\n• DEMO-TOL-999'
  );
});

test('an independent constraint applies to a valid formatted identifier', async () => {
  const { user } = renderField('DEMO-TOL-800', {
    inheritedPattern: /^DEMO-.*$/u,
  });
  await user.click(screen.getByRole('textbox'));
  await user.paste('REF-42');
  await user.tab();
  expect(screen.getByRole('textbox')).toBeInvalid();
});

test('an inherited native pattern cannot mask the accepted formats', async () => {
  const { user } = renderField('legacy', { inheritedPattern: /^DEMO-.*$/u });
  const input = screen.getByRole<HTMLInputElement>('textbox');
  await user.type(input, 'x');
  await user.tab();
  expect(input.validity.patternMismatch).toBe(false);
  expect(input.validationMessage).toContain('• DEMO-OLD-###');
  expect(input.validationMessage).toContain('• HERP-#########');
  await user.click(input);
  input.select();
  await user.paste('DEMO-OLD-007');
  expect(screen.getByRole('textbox')).toHaveValue('007');
  expect(screen.getByRole('textbox')).toBeValid();
});

test.each([true, false])(
  'invalid full-text edits remain highlighted after blur (single format: %s)',
  async (singleFormat) => {
    const { user } = renderField('DEMO-TOL-0007', {
      layout: singleFormat ? 'single' : 'multiple',
    });
    await user.dblClick(screen.getByRole('textbox'));
    await user.keyboard('asdfa');
    await user.tab();
    const input = screen.getByRole<HTMLInputElement>('textbox');
    expect(input).toHaveValue('asdfa');
    expect(input).toBeInvalid();
    expect(input.validationMessage).toContain('DEMO-TOL-####');
    await user.click(input);
    input.select();
    await user.paste('DEMO-TOL-0007');
    await user.tab();
    expect(screen.getByRole('textbox')).toHaveValue('0007');
    expect(screen.getByRole('textbox')).toBeValid();
  }
);

test.each([undefined, 1])(
  'the catalogue number editor follows Collection Object Type changes (record id %s)',
  (id) => {
    const resource = new tables.CollectionObject.Resource(
      { id },
      { noBusinessRules: true }
    );
    const field =
      tables.CollectionObject.strictGetLiteralField('catalogNumber');
    mount(
      <UiField
        field={field}
        id="number"
        name="catalogNumber"
        resource={resource}
      />
    );
    const switchType = (typeId: number) => {
      act(() => {
        resource.set(
          'collectionObjectType',
          new tables.CollectionObjectType.Resource({ id: typeId })
        );
        // Mirror the silent reset performed by the new-record business rule.
        if (resource.isNew())
          resource.set('catalogNumber', null, { silent: true });
      });
    };
    switchType(2);
    expect(screen.getAllByRole('textbox')[1]).toHaveAttribute(
      'placeholder',
      '######'
    );
    switchType(3);
    expect(screen.getByRole('textbox')).toHaveAttribute(
      'placeholder',
      '####[-A]'
    );
    expect(screen.getByRole('textbox')).toHaveValue('');
    switchType(2);
    expect(screen.getAllByRole('textbox')[1]).toHaveAttribute(
      'placeholder',
      '######'
    );
  }
);

test('switching Collection Object Type rebuilds the validation parser', async () => {
  const resource = new tables.CollectionObject.Resource(
    { id: 1 },
    { noBusinessRules: true }
  );
  const field = tables.CollectionObject.strictGetLiteralField('catalogNumber');
  const { user } = mount(
    <UiField
      field={field}
      id="number"
      name="catalogNumber"
      resource={resource}
    />
  );
  const changeType = (id: number): void => {
    act(() => {
      resource.set(
        'collectionObjectType',
        new tables.CollectionObjectType.Resource({ id })
      );
    });
  };
  changeType(2);
  expect(screen.getAllByRole('textbox')).toHaveLength(2);
  const regexTypeId = 3;
  changeType(regexTypeId);
  const input = screen.getByRole('textbox');
  await user.clear(input);
  await user.type(input, '1234-A');
  await user.tab();
  expect(input).toBeValid();
  await user.clear(input);
  await user.type(input, '2026-123456');
  await user.tab();
  expect(input).toBeInvalid();
});

test('switching layouts restores the automatic prefix and number', async () => {
  const { resource, user } = renderField(undefined, { layout: 'mixed' });
  expect(screen.getByRole('combobox')).toHaveDisplayValue('F-######');
  expect(screen.getAllByRole('textbox')[0]).toHaveValue('F');
  await user.selectOptions(
    screen.getByRole('combobox'),
    screen.getByRole('option', { name: 'FISH-#########' })
  );
  await user.selectOptions(
    screen.getByRole('combobox'),
    screen.getByRole('option', { name: 'F-######' })
  );
  expect(resource.get('text1')).toBe('F-######');
  expect(screen.getAllByRole('textbox')[1]).toHaveValue('');
});

test('switching formats respects disabled auto-numbering', async () => {
  const previous = userPreferences.get('form', 'preferences', 'autoNumbering');
  userPreferences.set('form', 'preferences', 'autoNumbering', {
    Accession: [],
  });
  try {
    const { resource, user } = renderField(undefined, {
      required: true,
      layout: 'mixed',
    });
    expect(resource.get('text1')).toBeFalsy();
    await user.selectOptions(
      screen.getByRole('combobox'),
      screen.getByRole('option', { name: 'FISH-#########' })
    );
    const input = screen.getByRole('textbox');
    expect(resource.get('text1')).toBeFalsy();
    expect(input).toHaveValue('');
    await user.tab();
    await user.tab();
    expect(resource.get('text1')).toBeFalsy();
    expect(input).toBeInvalid();
    await user.type(input, '10');
    expect(resource.get('text1')).toBe('FISH-000000010');
    expect(input).toBeValid();
    await user.selectOptions(
      screen.getByRole('combobox'),
      screen.getByRole('option', { name: 'F-######' })
    );
    expect(resource.get('text1')).toBe('F-');
    const number = screen.getAllByRole('textbox')[1];
    await user.type(number, '42');
    expect(resource.get('text1')).toBe('F-000042');
    await user.clear(number);
    expect(resource.get('text1')).toBe('F-');
  } finally {
    userPreferences.set('form', 'preferences', 'autoNumbering', previous);
  }
});

test.each([true, false])(
  'regex auto-numbering follows the user preference (%s)',
  async (enabled) => {
    const previous = userPreferences.get(
      'form',
      'preferences',
      'autoNumbering'
    );
    try {
      userPreferences.set(
        'form',
        'preferences',
        'autoNumbering',
        enabled ? {} : { Accession: [] }
      );
      const { user, resource } = renderField(undefined, { layout: 'regex' });
      const input = screen.getByRole('textbox');
      expect(input).toHaveValue('');
      expect(input).toHaveAttribute('placeholder', 'MNHN########');
      expect(resource.get('text1') || '').toBe(enabled ? 'MNHN########' : '');
      await user.type(input, 'MNHN-A-123');
      await user.tab();
      expect(resource.get('text1')).toBe('MNHN-A-123');
      expect(input).toBeValid();
    } finally {
      userPreferences.set('form', 'preferences', 'autoNumbering', previous);
    }
  }
);

test('Gift Number switches by complete templates with the separator inline', async () => {
  const definition =
    parseFormatter(`<formats><format name="GiftNumber" system="true" class="Gift" fieldname="giftNumber">
      <field type="alphanumeric" size="1" value="G"/>
      <field type="separator" size="1" value="-"/>
      <field type="numeric" size="3" inc="true"/>
      <alternative><field type="regex" size="12" value="^MNHN[0-9]{8}$" inc="true"/></alternative>
    </format></formats>`);
  const field = tables.Gift.strictGetLiteralField('giftNumber');
  const resource = new tables.Gift.Resource({}, { noBusinessRules: true });
  const parser = fieldFormatterToParser(
    field,
    resolveFieldFormatter(definition, 0)!
  );
  const { user } = mount(
    <UiField
      field={field}
      parser={parser}
      resource={resource}
      id="number"
      name="giftNumber"
    />
  );
  const picker = screen.getByRole('combobox');
  expect(picker).toHaveDisplayValue('G-###');
  expect(screen.getByText('-')).toBeInTheDocument();
  await user.selectOptions(
    picker,
    screen.getByRole('option', { name: 'MNHN########' })
  );
  expect(screen.getByRole('textbox')).toHaveAttribute(
    'placeholder',
    'MNHN########'
  );
  expect(resource.get('giftNumber')).toBe('MNHN########');
  await user.selectOptions(
    picker,
    screen.getByRole('option', { name: 'G-###' })
  );
  expect(resource.get('giftNumber')).toBe('G-###');
});
