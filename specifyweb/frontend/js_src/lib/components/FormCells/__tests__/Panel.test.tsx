import { act, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import { requireContext } from '../../../tests/helpers';
import { strictParseXml } from '../../AppResources/parseXml';
import type { SpecifyResource } from '../../DataModel/legacyTypes';
import { tables } from '../../DataModel/tables';
import type { Taxon } from '../../DataModel/types';
import type { ViewDescription } from '../../FormParse';
import { parseFormDefinition } from '../../FormParse';
import type { SimpleXmlNode } from '../../Syncer/xmlToJson';
import { toSimpleXmlNode, xmlToJson } from '../../Syncer/xmlToJson';
import { FormCell } from '../index';

jest.mock('../../Forms/SpecifyForm', () => ({
  SpecifyForm: ({
    viewDefinition,
  }: {
    readonly viewDefinition: ViewDescription;
  }) => (
    <div>
      {viewDefinition.rows
        .flat()
        .map((cell) =>
          'fieldNames' in cell ? cell.fieldNames?.join('.') : cell.id
        )
        .filter(Boolean)
        .join(',')}
    </div>
  ),
}));

requireContext();

const xml = (value: string): SimpleXmlNode =>
  toSimpleXmlNode(xmlToJson(strictParseXml(value)));

/*
 * Taken from the Taxon form in config/backstop/global.views.xml
 */
const taxonForm = xml(`
  <viewdef name="Taxon" type="form" class="edu.ku.brc.specify.datamodel.Taxon">
    <columnDef>100px,2px,325px,5px,133px,2px,155px,10px,95px,15px,p:g</columnDef>
    <rowDef auto="true" cell="p" sep="2dlu"/>
    <rows>
      <row>
        <cell type="label" labelfor="commonName"/>
        <cell type="field" id="commonName" uitype="text" name="commonName" colspan="5"/>
        <cell type="field" id="isHybrid" uitype="checkbox" name="isHybrid" default="false"/>
      </row>
      <row>
        <cell type="panel" colspan="10" coldef="115px,2px,375px,5px,143px,2px,160px,10px,105px,15px,p:g">
          <rows>
            <row/>
          </rows>
          <rows condition="IsHybrid=Yes">
            <row>
              <cell type="label" labelfor="hybridParent1"/>
              <cell type="field" id="hybridParent1" uitype="querycbx" initialize="name=Taxon;title=Taxon;editbtn=false;newbtn=false" name="hybridParent1" colspan="7"/>
            </row>
            <row>
              <cell type="label" labelfor="hybridParent2"/>
              <cell type="field" id="hybridParent2" uitype="querycbx" initialize="name=Taxon;title=Taxon;editbtn=false;newbtn=false" name="hybridParent2" colspan="7"/>
            </row>
          </rows>
        </cell>
      </row>
    </rows>
  </viewdef>
`);

const hybridParents = /hybridParent1,hybridParent2/u;

async function getPanelCell() {
  const [first] = await parseFormDefinition(taxonForm, tables.Taxon);
  const panel = first.definition.rows
    .flat()
    .find((cell) => cell.type === 'Panel');
  if (panel?.type !== 'Panel') throw new Error('Panel cell was not parsed');
  return panel;
}

async function renderTaxonPanel(): Promise<SpecifyResource<Taxon>> {
  const panel = await getPanelCell();
  const resource = new tables.Taxon.Resource();
  render(
    <FormCell
      resource={resource}
      cellData={panel}
      id={undefined}
      formatId={(id): string => id}
      formType="form"
      align="left"
      verticalAlign="stretch"
    />
  );
  return resource;
}

// [FormCells] Hide hybrid parents until Is Hybrid is checked
test('hides hybrid parents until Is Hybrid is checked', async () => {
  const resource = await renderTaxonPanel();

  expect(screen.queryByText(hybridParents)).not.toBeInTheDocument();

  act(() => resource.set('isHybrid', true));
  expect(await screen.findByText(hybridParents)).toBeInTheDocument();

  act(() => resource.set('isHybrid', false));
  await waitFor(() =>
    expect(screen.queryByText(hybridParents)).not.toBeInTheDocument()
  );
});

// [FormCells] Show both hybrid parents when Is Hybrid is checked
test('shows both hybrid parents when Is Hybrid is checked', async () => {
  const panel = await getPanelCell();
  const conditional = panel.definitions.find(
    ({ condition }) => condition?.type === 'Value'
  );
  if (conditional?.condition?.type !== 'Value')
    throw new Error('Conditional panel was not parsed');

  expect(conditional.condition.field.map(({ name }) => name)).toEqual([
    'isHybrid',
  ]);
  expect(conditional.condition.value).toBe('Yes');
  expect(
    conditional.definition.rows
      .flat()
      .flatMap((cell) =>
        cell.type === 'Field'
          ? [[cell.fieldNames?.join('.'), cell.fieldDefinition.type]]
          : []
      )
  ).toEqual([
    ['hybridParent1', 'QueryComboBox'],
    ['hybridParent2', 'QueryComboBox'],
  ]);

  const resource = await renderTaxonPanel();
  act(() => resource.set('isHybrid', true));
  expect(await screen.findByText(hybridParents)).toBeInTheDocument();
});
