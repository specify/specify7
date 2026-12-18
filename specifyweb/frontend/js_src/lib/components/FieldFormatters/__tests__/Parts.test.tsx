import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

import { resourcesText } from '../../../localization/resources';
import { requireContext } from '../../../tests/helpers';
import { resolveFieldFormatter } from '..';
import {
  FieldFormatterElement,
  FieldFormatterPreviewField,
} from '../FieldFormatter';
import { FieldFormatterParts } from '../Parts';
import { parseFormatter } from './helpers';

requireContext();

test('preview validates abbreviated input with the form parser', () => {
  const definition =
    parseFormatter(`<formats><format name="Test" system="false" class="Accession" fieldName="text1">
      <field type="constant" value="HERP-" size="5"/>
      <field type="numeric" size="9" inc="true"/>
    </format></formats>`);
  render(
    <FieldFormatterPreviewField
      field={undefined}
      resolvedFormatter={resolveFieldFormatter(definition, 0)}
    />
  );
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'HERP-X' } });
  expect(screen.getByRole('alert')).toBeInTheDocument();
  fireEvent.change(input, { target: { value: 'HERP-10' } });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(input).toBeValid();
});

test('multiple formats generate numbers in definition order', () => {
  const initial = parseFormatter(`<formats>
      <format name="Test" system="false" class="Accession" fieldName="accessionNumber">
        <field type="numeric" size="3" inc="true"/>
        <alternative><field type="numeric" size="5"/></alternative>
      </format>
    </formats>`);
  let current = initial;
  function Editor(): JSX.Element {
    const state = React.useState(initial);
    current = state[0];
    return <FieldFormatterParts fieldFormatter={state} />;
  }
  render(<Editor />);
  const [first, second] = screen.getAllByRole('checkbox');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(first).toBeChecked();
  expect(second).toBeEnabled();
  fireEvent.click(second);
  const formatter = resolveFieldFormatter(current, 0)!;
  expect(screen.queryByRole('alert')).toBeNull();
  expect(formatter.defaultValue).toBe('###');
  expect(formatter.sequencePlaceholders).toEqual(['###', '#####']);
  expect(formatter.format('#####')).toBe('#####');
  fireEvent.click(first);
  expect(resolveFieldFormatter(current, 0)?.defaultValue).toBe('#####');
  expect(formatter.format('123')).toBe('123');
  expect(resolveFieldFormatter(current, 0)?.format('###')).toBeUndefined();
  fireEvent.click(
    screen.getByRole('button', { name: resourcesText.addFormat() })
  );
  expect(current.alternatives).toHaveLength(2);
  fireEvent.click(
    screen.getAllByRole('button', { name: resourcesText.removeFormat() })[2]
  );
  expect(current.alternatives).toHaveLength(1);
});

test('the unrestricted catalog string formatter cannot add alternatives', () => {
  const formatter = parseFormatter(
    '<formats><format name="CatalogNumberString" system="true"><external>CatalogNumberStringUIFieldFormatter</external></format></formats>'
  );
  render(<FieldFormatterElement item={[formatter, jest.fn()]} />);
  expect(
    screen.queryByRole('button', { name: resourcesText.addFormat() })
  ).not.toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent(
    resourcesText.editorNotAvailable()
  );
});

test('external numeric formatters inherit CollectionObject scoping', () => {
  const formatter =
    parseFormatter(`<formats><format name="CatalogNumberNumeric" system="true">
      <external>CatalogNumberUIFieldFormatter</external>
      <alternative><field type="constant" value="A-" size="2"/><field type="numeric" size="3"/></alternative>
      <alternative><field type="regex" value="B-[0-9]{3}" size="5"/></alternative>
    </format></formats>`);
  render(<FieldFormatterParts fieldFormatter={[formatter, jest.fn()]} />);
  const boxes = screen.getAllByRole('checkbox');
  expect(boxes).toHaveLength(2);
  boxes.forEach((box) => expect(box).toBeEnabled());
});

test('JavaScript named groups cannot be saved as Python regexes', () => {
  const formatter =
    parseFormatter(`<formats><format name="Test" system="false" class="Accession" fieldName="text1">
      <field type="numeric" size="3"/>
      <alternative><field type="regex" value="(?&lt;stem&gt;AB|CD)-[0-9]{2}" pattern="AB-12" size="5"/></alternative>
    </format></formats>`);
  render(
    <form aria-label="Editor">
      <FieldFormatterParts fieldFormatter={[formatter, jest.fn()]} />
    </form>
  );
  expect(screen.getByRole('form')).toBeInvalid();
  expect(screen.getByRole('alert')).toBeInTheDocument();
});

test('compound backreferences cannot silently target slot captures', () => {
  const formatter = parseFormatter(
    '<formats><format name="Code" class="Accession" fieldName="text1" system="false"><field type="numeric" size="2"/><field type="regex" value="([A-Z])\\1" pattern="AA" size="2"/></format></formats>'
  );
  render(
    <form aria-label="Editor">
      <FieldFormatterParts fieldFormatter={[formatter, jest.fn()]} />
    </form>
  );
  expect(screen.getByRole('form')).toBeInvalid();
  expect(screen.getByRole('alert')).toBeInTheDocument();
});

test('manual alternatives may overlap and require no disjointness check', () => {
  const formatter = parseFormatter(String.raw`<formats>
    <format name="CatalogNumberNumeric" system="true">
      <external>CatalogNumberUIFieldFormatter</external>
      <alternative><field type="regex" value="[0-9]+" pattern="12" size="2"/></alternative>
      <alternative><field type="regex" value="([0-9])\1" pattern="11" size="2"/></alternative>
    </format>
  </formats>`);
  render(
    <form aria-label="Editor">
      <FieldFormatterParts fieldFormatter={[formatter, jest.fn()]} />
    </form>
  );
  expect(screen.getByRole('form')).toBeValid();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('overlap prevents form submission even when placeholders differ', () => {
  const formatter = parseFormatter(`<formats>
      <format name="Test" system="false" class="Accession" fieldName="accessionNumber">
        <field type="numeric" size="3" inc="true"/>
        <alternative/>
        <alternative><field type="regex" value="[0-9]+" pattern="12" size="2"/></alternative>
        <alternative><field type="constant" value="1" size="1"/><field type="numeric" size="2" inc="true"/></alternative>
      </format>
    </formats>`);
  const { rerender } = render(
    <form aria-label="Editor">
      <FieldFormatterParts fieldFormatter={[formatter, jest.fn()]} />
    </form>
  );
  expect(screen.getByRole('form')).toBeInvalid();
  expect(screen.getByRole('alert')).toHaveTextContent(
    resourcesText.overlappingFormats({ first: 1, second: 4 })
  );
  rerender(
    <form aria-label="Editor">
      <FieldFormatterParts
        fieldFormatter={[{ ...formatter, alternatives: [] }, jest.fn()]}
      />
    </form>
  );
  expect(screen.getByRole('form')).toBeValid();
  expect(screen.queryByRole('alert')).toBeNull();
});
