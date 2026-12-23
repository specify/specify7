import React from 'react';

import { useSearchParameter } from '../../hooks/navigation';
import { useAsyncState } from '../../hooks/useAsyncState';
import { commonText } from '../../localization/common';
import { dwcaText } from '../../localization/dwca';
import { formsText } from '../../localization/forms';
import { queryText } from '../../localization/query';
import { resourcesText } from '../../localization/resources';
import type { RA } from '../../utils/types';
import { localized } from '../../utils/types';
import { replaceItem } from '../../utils/utils';
import type { AppResourceTabProps } from '../AppResources/TabDefinitions';
import { ErrorMessage } from '../Atoms';
import { Button } from '../Atoms/Button';
import { className } from '../Atoms/className';
import { Input, Label, Select } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import { Link } from '../Atoms/Link';
import { fetchCollection } from '../DataModel/collection';
import type { SerializedResource } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { fetchResource } from '../DataModel/resource';
import type { SpecifyTable } from '../DataModel/specifyTable';
import {
  deserializeResource,
  serializeResource,
} from '../DataModel/serializers';
import { fetchContext as fetchTables, tables } from '../DataModel/tables';
import type { SpQuery, SpQueryField } from '../DataModel/types';
import { getField } from '../DataModel/helpers';
import { getSystemInfo } from '../InitialContext/systemInfo';
import { userInformation } from '../InitialContext/userInformation';
import {
  getFieldBlockerKey,
  useBlockerHandler,
  useSaveBlockers,
} from '../DataModel/saveBlockers';
import { createQuery } from '../QueryBuilder';
import { QueryBuilder } from '../QueryBuilder/Wrapped';
import { QueryFieldSpec } from '../QueryBuilder/fieldSpec';
import {
  attachmentUrlAggregator,
  parseQueryFields,
  queryFieldFormatType,
} from '../QueryBuilder/helpers';
import type { QueryField } from '../QueryBuilder/helpers';
import { relationshipIsToMany } from '../WbPlanView/mappingHelpers';
import { Dialog, dialogClassNames, LoadingScreen } from '../Molecules/Dialog';
import { CollapsibleAlert } from '../Molecules/CollapsibleAlert';
import gbifCores from './data/gbifCores.json';
import {
  defaultTemplates,
  disciplineNames,
  type DwcaTemplate,
} from './data/defaultTemplates';
import { getCoreTermPatterns, occurrenceIdTerm } from './data/coreTermPatterns';
import gbifExtensions from './data/gbifExtensions.json';

type ExtensionDefinition = (typeof gbifExtensions)[number];
type CoreDefinition = (typeof gbifCores)[number];
type Definition = CoreDefinition | ExtensionDefinition;
type Mapping = {
  readonly extension: boolean;
  readonly invalidExtensionXml?: string;
  readonly coreRowType: string;
  readonly baseTable: SpecifyTable;
  readonly extensionDefinition: Definition | undefined;
  readonly rowType: string;
  readonly fileName: string;
  readonly query: SpecifyResource<SpQuery>;
  readonly fields: RA<SerializedResource<SpQueryField>>;
  readonly rowIds?: RA<number | undefined>;
  readonly terms: RA<string | undefined>;
  readonly additionalQueries?: RA<string>;
  readonly constantFields?: RA<string>;
  /** Original unlabelled structural ID, distinct from a vocabulary identifier. */
  readonly legacyIdentifier?: string;
};

export type TermDefinition = {
  readonly name: string;
  readonly title?: string;
  readonly description?: string;
  readonly examples?: string;
  readonly vocabulary?: string;
  readonly iri?: string;
  readonly group?: string;
  readonly required?: boolean;
};

export type TermExample = {
  readonly value: string;
  readonly description: string;
};

export function parseTermExamples(examples: string): readonly TermExample[] {
  const values = examples.includes('`')
    ? examples.split(/;\s+(?=`)/)
    : [examples];
  return values.map((example) => {
    const match = /^`([^`]*)`\s*(.*)$/s.exec(example);
    return match === null
      ? { value: example, description: '' }
      : { value: match[1]!, description: match[2] };
  });
}

const decodedHtmlEntities: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
};

export function formatTermExampleText(text: string): string {
  // Because the term examples are stored in the GBIF catalogs as HTML-encoded text,
  // decode the common HTML entities here. The backslash escapes are used to prevent
  // Markdown formatting in the React rendering.
  return text
    .replace(/\\([\\`*_{}[\]()#+.!-])/g, '$1')
    .replaceAll(
      /&(?:amp|quot|#39|#x27);/g,
      (entity) => decodedHtmlEntities[entity]!
    );
}

function renderTermExampleDescription(description: string): JSX.Element {
  const parts = formatTermExampleText(description).split(/(`[^`]*`)/g);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith('`') && part.endsWith('`') ? (
          <code key={index}>{part.slice(1, -1)}</code>
        ) : (
          part
        )
      )}
    </>
  );
}

const customTermOption = '__custom__';
const customRowTypeOption = '__custom_row_type__';
const customExtensionOption = '__custom_extension__';
const dwcaTabParameter = 'dwcaTab';
const occurrenceCoreRowType = 'http://rs.tdwg.org/dwc/terms/Occurrence';
const coreDefinitions: readonly CoreDefinition[] = gbifCores;
const occurrenceCore = coreDefinitions.find(
  ({ rowType }) => rowType === occurrenceCoreRowType
)!;
const coreIdentifierTerms: Readonly<Record<string, string>> = {
  'http://rs.tdwg.org/dwc/terms/Event': 'http://rs.tdwg.org/dwc/terms/eventID',
  'http://rs.tdwg.org/dwc/terms/Taxon': 'http://rs.tdwg.org/dwc/terms/taxonID',
};
const getCoreIdentifierTerm = (rowType: string): string =>
  coreIdentifierTerms[rowType] ?? occurrenceIdTerm;

export function getBaseTableForCore(coreRowType: string): SpecifyTable {
  switch (coreRowType) {
    case 'http://rs.tdwg.org/dwc/terms/Event':
      return tables.CollectingEvent;
    case 'http://rs.tdwg.org/dwc/terms/Taxon':
      return tables.Taxon;
    default:
      return tables.CollectionObject;
  }
}

type MappingTabMapping = Pick<Mapping, 'extension' | 'rowType'> &
  Partial<Pick<Mapping, 'extensionDefinition'>>;

function slugifyTabValue(value: string): string {
  return (
    value
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'custom'
  );
}

export function getMappingTabValue(mapping: MappingTabMapping): string {
  if (!mapping.extension) return 'core';
  return slugifyTabValue(
    mapping.extensionDefinition?.name ??
      mapping.rowType.split(/[\/#]/).at(-1) ??
      ''
  );
}

export function getMappingTabValues(
  mappings: ReadonlyArray<MappingTabMapping>
): RA<string> {
  const occurrences = new Map<string, number>();
  return mappings.map((mapping) => {
    const base = getMappingTabValue(mapping);
    const occurrence = occurrences.get(base) ?? 0;
    occurrences.set(base, occurrence + 1);
    return occurrence === 0 ? base : `${base}-${occurrence + 1}`;
  });
}

export function getMappingTabIndex(
  mappings: ReadonlyArray<MappingTabMapping>,
  tabValues: ReadonlyArray<string>,
  tabValue: string | undefined,
  previousIndex = 0
): number {
  const fallbackIndex = Math.min(previousIndex, mappings.length - 1);
  if (tabValue === undefined) return 0;
  const index = tabValues.indexOf(tabValue);
  if (index >= 0) return index;

  // Keep links generated by the previous URL format working.
  const oldPrefix = 'extension:';
  const oldIndex = tabValue.startsWith(oldPrefix)
    ? mappings.findIndex(
        (mapping) =>
          mapping.extension &&
          mapping.rowType === tabValue.slice(oldPrefix.length)
      )
    : -1;
  return oldIndex < 0 ? fallbackIndex : oldIndex;
}

type MappingFieldIdentity = Partial<
  Pick<
    QueryField,
    'id' | 'sourceIndex' | 'sourceStringId' | 'mappingPath' | 'filters'
  >
>;

export function getMappingTerm(
  mapping: {
    readonly extension: boolean;
    readonly rowType?: string;
    readonly legacyIdentifier?: string;
    readonly fields: ReadonlyArray<{
      readonly stringId: string;
      readonly formatName?: string | null;
    }>;
    readonly terms: RA<string | undefined>;
  },
  field: MappingFieldIdentity
): string | undefined {
  const fieldIndex = getMappingFieldIndex(mapping, field);
  return !mapping.extension &&
    fieldIndex === 0 &&
    mapping.legacyIdentifier === undefined
    ? getCoreIdentifierTerm(mapping.rowType ?? occurrenceCoreRowType)
    : mapping.terms[fieldIndex];
}

function getMappingFieldIndex(
  mapping: {
    readonly fields: ReadonlyArray<{
      readonly stringId: string;
      readonly formatName?: string | null;
    }>;
  },
  field: MappingFieldIdentity
): number {
  const format = field.filters?.[0]?.fieldFormat ?? '';
  if (
    field.sourceIndex !== undefined &&
    mapping.fields[field.sourceIndex]?.stringId.toLowerCase() ===
      field.sourceStringId?.toLowerCase() &&
    (mapping.fields[field.sourceIndex]?.formatName ?? '') === format
  )
    return field.sourceIndex;
  if (field.sourceStringId !== undefined) {
    const exactIndex = mapping.fields.findIndex(
      ({ stringId, formatName }) =>
        stringId.toLowerCase() === field.sourceStringId!.toLowerCase() &&
        (formatName ?? '') === format
    );
    if (exactIndex >= 0) return exactIndex;
  }
  if (field.mappingPath !== undefined) {
    const pathKey = JSON.stringify(field.mappingPath).toLowerCase();
    const pathIndex = mapping.fields.findIndex(
      (candidate) =>
        fieldTermPathKey(candidate) === pathKey &&
        (candidate.formatName ?? '') === format
    );
    if (pathIndex >= 0) return pathIndex;
  }
  return field.sourceStringId !== undefined || field.mappingPath !== undefined
    ? -1
    : (field.sourceIndex ?? field.id ?? -1);
}

export function updateMappingTerm(
  mapping: Mapping,
  field: MappingFieldIdentity,
  term: string | undefined
): Mapping {
  const fieldIndex = getMappingFieldIndex(mapping, field);
  if (fieldIndex < 0 || fieldIndex >= mapping.fields.length) return mapping;
  return {
    ...mapping,
    terms: replaceItem(mapping.terms, fieldIndex, term),
  };
}

export function getSerializedMappingTerm(
  mapping: {
    readonly fields: ReadonlyArray<{
      readonly stringId: string;
      readonly formatName?: string | null;
    }>;
    readonly terms: RA<string | undefined>;
  },
  field: { readonly stringId: string; readonly formatName?: string | null },
  fallbackIndex: number
): string | undefined {
  if (
    mapping.fields[fallbackIndex]?.stringId.toLowerCase() ===
      field.stringId.toLowerCase() &&
    (mapping.fields[fallbackIndex]?.formatName ?? '') ===
      (field.formatName ?? '')
  )
    return mapping.terms[fallbackIndex];
  const fieldIndex = mapping.fields.findIndex(
    (candidate) => fieldFormatKey(candidate) === fieldFormatKey(field)
  );
  const resolvedIndex = fieldIndex >= 0 ? fieldIndex : fallbackIndex;
  return mapping.terms[resolvedIndex];
}

const groupLabel = (group: string | undefined): string => {
  const label = group?.split('#').at(-1) ?? '';
  return label === '' ? '' : label[0].toUpperCase() + label.slice(1);
};

function getTermNameParts(name: string): RA<string> {
  return name.split(/[\/#]/).filter((part) => part !== '');
}

export function getTermDisplayLabel(
  term: Pick<TermDefinition, 'name' | 'title'>,
  terms: ReadonlyArray<Pick<TermDefinition, 'name' | 'title'>>
): string {
  const title = term.title ?? term.name;
  const duplicateTitles = terms.filter(
    (candidate) => (candidate.title ?? candidate.name) === title
  );
  if (duplicateTitles.length < 2) return title;

  const parts = getTermNameParts(term.name);
  const qualifier = Array.from({ length: parts.length }, (_, index) =>
    parts.slice(-(index + 1)).join('/')
  ).find((candidate) =>
    duplicateTitles.every(
      (candidateTerm) =>
        candidateTerm.name === term.name ||
        getTermNameParts(candidateTerm.name)
          .slice(candidate.split('/').length * -1)
          .join('/') !== candidate
    )
  );

  return dwcaText.dwcaTermWithQualifier({
    title,
    qualifier: qualifier ?? term.name,
  });
}

export const defaultRowTypes = Array.from(
  new Set(gbifExtensions.map(({ rowType }) => rowType))
);

export const defaultCoreRowTypes = Array.from(
  new Set(coreDefinitions.map(({ rowType }) => rowType))
);

export const getExtensionDefinitionForRowType = (
  rowType: string
): ExtensionDefinition | undefined =>
  gbifExtensions.find((extension) => extension.rowType === rowType);

export const getCoreDefinitionForRowType = (
  rowType: string
): CoreDefinition | undefined =>
  coreDefinitions.find((core) => core.rowType === rowType);

export function isExtensionApplicableToCore(
  extension: Pick<ExtensionDefinition, 'subject'>,
  coreRowType: string
): boolean {
  const subject = extension.subject.trim();
  if (subject === '') return true;
  const core = getCoreDefinitionForRowType(coreRowType);
  if (core === undefined) return true;
  return subject.split(/\s+/).includes(`dwc:${core.name}`);
}

const getRowTypeOptionLabel = (rowType: string): string =>
  getCoreDefinitionForRowType(rowType)?.title ??
  getExtensionDefinitionForRowType(rowType)?.title ??
  rowType;

export function TermInfoDialog({
  term,
  extension,
  onClose,
}: {
  readonly term: TermDefinition;
  readonly extension: boolean;
  readonly onClose: () => void;
}): JSX.Element {
  return (
    <Dialog
      className={{ container: dialogClassNames.narrowContainer }}
      header={localized(term.title ?? term.name)}
      buttons={<Button.DialogClose>{commonText.close()}</Button.DialogClose>}
      onClose={onClose}
    >
      <dl className="grid gap-2">
        <div>
          <dt className="font-semibold">{dwcaText.dwcaTerm()}</dt>
          <dd>{term.title ?? term.name}</dd>
        </div>
        <div>
          <dt className="font-semibold">{dwcaText.dwcaVocabulary()}</dt>
          <dd>
            {term.vocabulary === undefined ? (
              extension ? (
                dwcaText.dwcaExtension()
              ) : (
                dwcaText.dwcaDefinition()
              )
            ) : (
              <Link.NewTab href={term.vocabulary}>
                {localized(term.vocabulary)}
              </Link.NewTab>
            )}
          </dd>
        </div>
        <div>
          <dt className="font-semibold">{dwcaText.dwcaGroup()}</dt>
          <dd>{groupLabel(term.group) || dwcaText.dwcaNoGroupSpecified()}</dd>
        </div>
        <div>
          <dt className="font-semibold">{dwcaText.dwcaIri()}</dt>
          <dd className="break-all">
            <Link.NewTab href={term.iri ?? term.name}>
              {localized(term.iri ?? term.name)}
            </Link.NewTab>
          </dd>
        </div>
        <div>
          <dt className="font-semibold">{dwcaText.dwcaRequired()}</dt>
          <dd>{term.required === true ? queryText.yes() : commonText.no()}</dd>
        </div>
        <div>
          <dt className="font-semibold">{dwcaText.dwcaDescription()}</dt>
          <dd>
            {term.description === undefined || term.description === ''
              ? dwcaText.dwcaNoDescriptionAvailable()
              : formatTermExampleText(term.description)}
          </dd>
        </div>
        {term.examples !== undefined && term.examples !== '' && (
          <div>
            <dt className="font-semibold">{dwcaText.dwcaExamples()}</dt>
            <dd>
              <ul className="list-disc space-y-1 pl-5">
                {parseTermExamples(term.examples).map(
                  ({ value, description }, index) => (
                    <li key={`${value}-${index}`}>
                      {term.examples?.includes('`') ? (
                        <>
                          <code>{formatTermExampleText(value)}</code>
                          {description === '' ? null : (
                            <> {renderTermExampleDescription(description)}</>
                          )}
                        </>
                      ) : (
                        formatTermExampleText(value)
                      )}
                    </li>
                  )
                )}
              </ul>
            </dd>
          </div>
        )}
      </dl>
    </Dialog>
  );
}

export function getTemplateMapping(
  template: DwcaTemplate,
  mapping: Pick<Mapping, 'extension' | 'rowType'>,
  coreRowType?: string
): Mapping | undefined {
  if (
    !template.targets.some(
      (target) =>
        target.extension === mapping.extension &&
        target.rowType === mapping.rowType
    )
  )
    return undefined;
  if (
    coreRowType !== undefined &&
    !isTemplateApplicableToCore(template, coreRowType, null)
  )
    return undefined;
  return parseDefinition(template.definition).find(
    (candidate) =>
      candidate.extension === mapping.extension &&
      candidate.rowType === mapping.rowType
  );
}

export function isTemplateApplicableToCore(
  template: DwcaTemplate,
  coreRowType: string,
  disciplineType: string | null | undefined = getSystemInfo()?.discipline_type
): boolean {
  if (
    template.disciplineTypes !== undefined &&
    disciplineType !== null &&
    (disciplineType == null ||
      !template.disciplineTypes.includes(disciplineType.toLowerCase()))
  )
    return false;
  if (template.coreRowTypes !== undefined)
    return template.coreRowTypes.includes(coreRowType);
  return template.targets.some((target) =>
    target.extension
      ? isExtensionApplicableToCore(
          getExtensionDefinitionForRowType(target.rowType) ?? { subject: '' },
          coreRowType
        )
      : target.rowType === coreRowType
  );
}

const getFields = (
  query: SpecifyResource<SpQuery>
): RA<SerializedResource<SpQueryField>> => {
  const fields =
    (query.get('fields') as unknown) ??
    (serializeResource(query) as unknown as { readonly fields?: unknown })
      .fields;
  return Array.isArray(fields)
    ? fields.map((field) =>
        serializeResource(field as unknown as SpecifyResource<SpQueryField>)
      )
    : [];
};

const normalizeStringId = (stringId: string, table: SpecifyTable): string =>
  stringId.includes('.')
    ? stringId
    : `${table.tableId}.${table.name.toLowerCase()}.${stringId}`;

/*
 * QueryBuilder writes the current relationship names into stringId. Older
 * DwCA XML can contain the same field with only relationship table IDs (for
 * example `1,9-determinations,4.taxon.Kingdom`). Match those representations
 * by their resolved query path as well as by their serialized stringId.
 */
function fieldTermKey(
  field: Pick<SerializedResource<SpQueryField>, 'stringId'> &
    Partial<SerializedResource<SpQueryField>>
): string {
  const path = fieldTermPathKey(field);
  try {
    const [parsed] = parseQueryFields([
      field as SerializedResource<SpQueryField>,
    ]);
    return queryFieldFormatType(
      parsed?.mappingPath ?? [],
      QueryFieldSpec.fromStringId(field.stringId, field.isRelFld ?? false)
        .baseTable.name
    ) === undefined
      ? path
      : `${path}:${field.formatName ?? ''}`;
  } catch {
    return path;
  }
}

function fieldTermPathKey(
  field: Pick<SerializedResource<SpQueryField>, 'stringId'> &
    Partial<SerializedResource<SpQueryField>>
): string {
  try {
    const [parsed] = parseQueryFields([
      field as SerializedResource<SpQueryField>,
    ]);
    return parsed === undefined
      ? field.stringId.toLowerCase()
      : JSON.stringify(parsed.mappingPath).toLowerCase();
  } catch {
    return field.stringId.toLowerCase();
  }
}

const fieldFormatKey = (field: {
  readonly stringId: string;
  readonly formatName?: string | null;
}): string => `${field.stringId.toLowerCase()}:${field.formatName ?? ''}`;

function fieldShapesEqual(
  left: RA<SerializedResource<SpQueryField>>,
  right: RA<SerializedResource<SpQueryField>>
): boolean {
  try {
    const shape = (fields: RA<SerializedResource<SpQueryField>>) =>
      parseQueryFields(fields).map(
        ({ mappingPath, sortType, isDisplay, filters }) => ({
          mappingPath,
          sortType,
          isDisplay,
          filters,
        })
      );
    return JSON.stringify(shape(left)) === JSON.stringify(shape(right));
  } catch {
    return false;
  }
}

function availableTermNames(
  extension: boolean,
  definition: Definition | undefined,
  coreRowType: string
): ReadonlySet<string> {
  return new Set(
    (extension
      ? [
          (
            getCoreDefinitionForRowType(coreRowType) ?? occurrenceCore
          ).fields.find(
            ({ name }) => name === getCoreIdentifierTerm(coreRowType)
          ),
          ...(definition?.fields ?? []),
        ]
      : (definition ?? occurrenceCore).fields
    )
      .map((term) => term?.name)
      .filter((name): name is string => name !== undefined)
  );
}

export function updateMappingFields(
  mapping: Mapping,
  newFields: RA<SerializedResource<SpQueryField>>,
  fieldIdentities?: RA<QueryField>
): Mapping {
  const oldMetadata = new Map<string, RA<string | undefined>>();
  mapping.fields.forEach((field, index) => {
    const key = fieldTermKey(field);
    oldMetadata.set(key, [
      ...(oldMetadata.get(key) ?? []),
      mapping.terms[index],
    ]);
  });
  const oldStringIds = new Map(
    mapping.fields.map((field, index) => [
      fieldFormatKey(field),
      mapping.terms[index],
    ])
  );
  const availableTerms = availableTermNames(
    mapping.extension,
    mapping.extensionDefinition,
    mapping.coreRowType
  );
  const fields = [...newFields];
  const stablePriorIndex = (
    field: SerializedResource<SpQueryField>
  ): number => {
    const identity = fieldIdentities?.[newFields.indexOf(field)];
    if (identity === undefined) return -1;
    const priorIndex =
      mapping.rowIds === undefined
        ? identity.sourceIndex
        : mapping.rowIds.indexOf(identity.id);
    const prior =
      priorIndex === undefined || priorIndex < 0
        ? undefined
        : mapping.fields[priorIndex];
    return prior !== undefined &&
      fieldTermPathKey(prior) === fieldTermPathKey(field)
      ? priorIndex!
      : -1;
  };
  const assignedTerms = new Set(
    mapping.terms.filter((term): term is string => term !== undefined)
  );
  const priorTerm = (
    field: SerializedResource<SpQueryField>
  ): string | undefined =>
    oldStringIds.has(fieldFormatKey(field))
      ? oldStringIds.get(fieldFormatKey(field))
      : oldMetadata.get(fieldTermKey(field))?.[0];
  if (!mapping.extension) {
    const automaticTerms = autoMapCoreFields(
      fields,
      availableTerms,
      assignedTerms
    );
    const occurrenceIndex = fields.findIndex(
      (field, index) =>
        (oldStringIds.has(fieldFormatKey(field)) ||
        oldMetadata.has(fieldTermKey(field))
          ? priorTerm(field)
          : automaticTerms[index]) ===
        getCoreIdentifierTerm(mapping.coreRowType)
    );
    if (occurrenceIndex > 0) {
      const [occurrence] = fields.splice(occurrenceIndex, 1);
      fields.unshift(occurrence);
    }
  }
  const autoMapped = autoMapCoreFields(fields, availableTerms, assignedTerms);
  const usedTerms = new Set<string>();
  const terms = fields.map((field, index) => {
    const key = fieldTermKey(field);
    const oldTerm = oldStringIds.get(fieldFormatKey(field));
    const pathTerms = oldMetadata.get(key);
    const pathTerm = pathTerms?.[0];
    if (pathTerms !== undefined) oldMetadata.set(key, pathTerms.slice(1));
    const priorIndex = stablePriorIndex(field);
    const candidateTerm =
      priorIndex >= 0
        ? mapping.terms[priorIndex]
        : oldStringIds.has(fieldFormatKey(field))
          ? oldTerm
          : pathTerms !== undefined
            ? pathTerm
            : autoMapped[index];
    if (candidateTerm === undefined) return undefined;
    // Pick-list terms may only be mapped once. Custom terms are intentionally
    // left untouched, even when they are not present in the catalogs.
    if (availableTerms.has(candidateTerm)) {
      if (usedTerms.has(candidateTerm)) return undefined;
      usedTerms.add(candidateTerm);
    }
    return candidateTerm;
  });
  const updatedMapping = {
    ...mapping,
    rowIds:
      fieldIdentities === undefined
        ? mapping.rowIds === undefined
          ? undefined
          : fields.map(
              (field) => mapping.rowIds?.[mapping.fields.indexOf(field)]
            )
        : fields.map((field) => fieldIdentities[newFields.indexOf(field)]?.id),
    query: mapping.query.set('fields', fields),
    fields,
    terms,
  };
  return mapping.extension
    ? updatedMapping
    : ensureIdentifierTerm(updatedMapping);
}

function autoMapCoreFields(
  fields: RA<SerializedResource<SpQueryField>>,
  availableTerms: ReadonlySet<string>,
  assignedTerms: ReadonlySet<string> = new Set()
): RA<string | undefined> {
  const usedTerms = new Set(assignedTerms);
  const terms = fields.map((field) => {
    const stringId = field.stringId.toLowerCase();
    let spec: QueryFieldSpec | undefined;
    try {
      spec = QueryFieldSpec.fromStringId(
        field.stringId,
        field.isRelFld ?? false
      );
    } catch {
      // Unknown legacy paths remain available for manual mapping.
    }
    const source = spec?.getField();
    if (field.formatName === 'Collector Identifiers') return undefined;
    const associatedMedia = 'http://rs.tdwg.org/dwc/terms/associatedMedia';
    if (
      source?.isRelationship === true &&
      relationshipIsToMany(source) &&
      spec !== undefined &&
      attachmentUrlAggregator(spec.table.name) !== undefined &&
      availableTerms.has(associatedMedia) &&
      !usedTerms.has(associatedMedia)
    ) {
      usedTerms.add(associatedMedia);
      return associatedMedia;
    }
    if (
      source?.name.toLowerCase() === 'guid' &&
      source.table.name === 'Taxon'
    ) {
      const relationship = spec?.joinPath.at(-2)?.name.toLowerCase();
      if (
        relationship !== undefined &&
        !['parent', 'acceptedtaxon', 'taxon', 'preferredtaxon'].includes(
          relationship
        )
      )
        return undefined;
      const term = `http://rs.tdwg.org/dwc/terms/${
        relationship === 'parent'
          ? 'parentNameUsageID'
          : relationship === 'acceptedtaxon'
            ? 'acceptedNameUsageID'
            : 'taxonID'
      }`;
      if (!availableTerms.has(term) || usedTerms.has(term)) return undefined;
      usedTerms.add(term);
      return term;
    }
    const match = Object.entries(
      getCoreTermPatterns(getSystemInfo()?.discipline_type)
    ).find(
      ([term, patterns]) =>
        availableTerms.has(term) &&
        !usedTerms.has(term) &&
        patterns.some((pattern) => stringId.endsWith(pattern))
    )?.[0];
    if (match !== undefined) usedTerms.add(match);
    return match;
  });
  return terms;
}

function newMapping(
  extension: boolean,
  definition: Definition | undefined,
  coreRowType = occurrenceCoreRowType
): Mapping {
  const baseTable = getBaseTableForCore(coreRowType);
  const query = createQuery(
    definition?.name ?? (extension ? 'extension' : 'core'),
    baseTable
  );
  return ensureIdentifierTerm({
    extension,
    coreRowType,
    baseTable,
    extensionDefinition: definition,
    rowType: extension
      ? (definition?.rowType ?? '')
      : (definition?.rowType ?? coreRowType),
    fileName: definition
      ? getDefaultMappingFileName(definition)
      : extension
        ? ''
        : 'core.csv',
    query,
    fields: [],
    terms: [],
  });
}

export const getDefaultMappingFileName = (
  definition: Pick<Definition, 'name'>
): string => `${definition.name}.csv`;

export const hasEmptyRequiredMappingValues = (
  mappings: RA<Pick<Mapping, 'fileName' | 'rowType'>>
): boolean =>
  mappings.some(
    ({ fileName, rowType }) => fileName.trim() === '' || rowType.trim() === ''
  );

const getMappingFileNames = (mappings: RA<Mapping>): RA<string> =>
  mappings
    .flatMap((mapping) => [
      mapping.fileName,
      ...(mapping.additionalQueries ?? []).map(
        (xml) =>
          new DOMParser()
            .parseFromString(xml, 'text/xml')
            .documentElement.getAttribute('name') ?? ''
      ),
    ])
    .map((name) => name.trim().toLowerCase());

export const hasInvalidMappingFileNames = (mappings: RA<Mapping>): boolean =>
  getMappingFileNames(mappings).some(
    (name) =>
      name === '' ||
      ['.', '..', 'meta.xml', 'eml.xml'].includes(name) ||
      /[/\\:\u0000]/u.test(name)
  );

export function getDuplicateMappingFileNames(
  mappings: RA<Mapping>
): ReadonlySet<string> {
  const fileNames = getMappingFileNames(mappings).filter(Boolean);
  return new Set(
    fileNames.filter((name, index) => fileNames.indexOf(name) !== index)
  );
}

export function hasIncompatibleQuerySchemas(mapping: Mapping): boolean {
  if (!mapping.additionalQueries?.length || mapping.invalidExtensionXml)
    return false;
  const xml = new DOMParser().parseFromString(
    serializeDefinition([mapping]),
    'text/xml'
  );
  const schemas = Array.from(xml.querySelectorAll('queries > query')).map(
    (query) =>
      JSON.stringify(
        Array.from(query.children)
          .filter(
            (field) => field.tagName === 'id' || field.hasAttribute('term')
          )
          .map((field) => [field.tagName === 'id', field.getAttribute('term')])
      )
  );
  return schemas.some((schema) => schema !== schemas[0]);
}

type MissingRequiredTerm = {
  readonly mappingIndex: number;
  readonly mappingName: string;
  readonly term: string;
};

export function getMissingRequiredTerms(
  mappings: RA<Mapping>
): RA<MissingRequiredTerm> {
  return mappings.flatMap((mapping, mappingIndex) => {
    if (mapping.invalidExtensionXml) return [];
    const mappingName =
      (mapping.extension
        ? mapping.extensionDefinition?.title
        : dwcaText.dwcaCore()) ||
      mapping.rowType.split(/[\/#]/).filter(Boolean).at(-1) ||
      (mapping.extension ? dwcaText.dwcaExtension() : dwcaText.dwcaCore());
    const identifierTerm = getCoreIdentifierTerm(mapping.coreRowType);
    const hasDisplayedTerm = (name: string): boolean =>
      mapping.fields.some(
        (field, index) =>
          field.isDisplay === true &&
          getSerializedMappingTerm(mapping, field, index) === name
      );
    const hasStructuralIdentifier =
      mapping.legacyIdentifier !== undefined &&
      mapping.fields.some(
        (field) =>
          field.isDisplay && fieldFormatKey(field) === mapping.legacyIdentifier
      );
    const missingIdentifier =
      hasDisplayedTerm(identifierTerm) || hasStructuralIdentifier
        ? []
        : [
            {
              mappingIndex,
              mappingName,
              term: dwcaText.dwcaRequiredTerm({
                title: identifierTerm.split(/[\/#]/).at(-1) ?? identifierTerm,
                name: identifierTerm,
              }),
            },
          ];
    const hasVocabularyTerm = (name: string): boolean =>
      hasDisplayedTerm(name) ||
      (mapping.constantFields ?? []).some((xml) => {
        const field = new DOMParser().parseFromString(
          xml,
          'text/xml'
        ).documentElement;
        return (
          field.getAttribute('term') === name &&
          (field.getAttribute('value') ?? '').trim() !== ''
        );
      });
    const required = (mapping.extensionDefinition?.fields ?? []).filter(
      ({ required }) => required === true
    );
    return [
      ...missingIdentifier,
      ...required
        .filter(({ name }) => !hasVocabularyTerm(name))
        .map(({ title, name }) => ({
          mappingIndex,
          mappingName,
          term: dwcaText.dwcaRequiredTerm({ title: title ?? name, name }),
        })),
    ];
  });
}

export const hasUnmappedDisplayedFields = (mappings: RA<Mapping>): boolean =>
  mappings.some(
    (mapping) =>
      mapping.invalidExtensionXml === undefined &&
      mapping.fields.some(
        (field, index) =>
          field.isDisplay === true &&
          (getSerializedMappingTerm(mapping, field, index)?.trim() ?? '') === ''
      )
  );

export function MissingRequiredTermsError({
  terms,
  expanded,
  onToggle,
  onSelectMapping,
}: {
  readonly terms: RA<MissingRequiredTerm>;
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly onSelectMapping: (mappingIndex: number) => void;
}): JSX.Element {
  return (
    <CollapsibleAlert
      expanded={expanded}
      summary={
        terms.length === 1
          ? dwcaText.dwcaRequiredTermUnmapped()
          : dwcaText.dwcaRequiredTermsUnmapped({ count: terms.length })
      }
      variant="error"
      onToggle={onToggle}
    >
      {dwcaText.dwcaMapRequiredTermsHeading()}
      <ul className="list-disc space-y-1 pl-6">
        {terms.map(({ mappingIndex, mappingName, term }, index) => (
          <li key={index}>
            <Button.LikeLink
              className="font-bold !text-white underline"
              onClick={(): void => onSelectMapping(mappingIndex)}
            >
              {localized(mappingName)}
            </Button.LikeLink>
            : {term}
          </li>
        ))}
      </ul>
    </CollapsibleAlert>
  );
}

function mappingFromQuery(
  mapping: Mapping,
  query: SpecifyResource<SpQuery>
): Mapping {
  const fields = getFields(query);
  return ensureIdentifierTerm(
    updateMappingFields(
      {
        ...mapping,
        // A seed query is a complete replacement. Do not let terms from the
        // previous mapping attach to the new query by array position.
        fields: [],
        terms: [],
        legacyIdentifier: undefined,
        query: query
          .set('fields', fields)
          .set('contextTableId', mapping.baseTable.tableId),
      },
      fields
    )
  );
}

const isCoreIdentifierField = (
  mapping: Pick<Mapping, 'extension' | 'rowType' | 'baseTable'>,
  field: SerializedResource<SpQueryField>
): boolean => {
  const stringId = field.stringId.toLowerCase();
  const tableName = mapping.baseTable.name.toLowerCase();
  return (
    stringId === 'guid' ||
    stringId === `${tableName}.guid` ||
    stringId === `${mapping.baseTable.tableId}.${tableName}.guid`
  );
};

export function ensureIdentifierTerm(mapping: Mapping): Mapping {
  if (mapping.legacyIdentifier !== undefined) {
    const identifierIndex = mapping.fields.findIndex(
      (field) => fieldFormatKey(field) === mapping.legacyIdentifier
    );
    if (identifierIndex >= 0) {
      const indexes = [
        identifierIndex,
        ...mapping.fields
          .map((_, index) => index)
          .filter((index) => index !== identifierIndex),
      ];
      const fields = indexes.map((index, position) => ({
        ...mapping.fields[index],
        position,
      }));
      return {
        ...mapping,
        fields,
        rowIds:
          mapping.rowIds === undefined
            ? undefined
            : indexes.map((index) => mapping.rowIds?.[index]),
        terms: indexes.map((index) => mapping.terms[index]),
        query: mapping.query.set('fields', fields),
      };
    }
  }
  const identifierIndex = mapping.fields.findIndex((field) =>
    isCoreIdentifierField(mapping, field)
  );
  const identifierStringId = `${mapping.baseTable.tableId}.${mapping.baseTable.name.toLowerCase()}.guid`;
  const identifierTerm = getCoreIdentifierTerm(mapping.coreRowType);
  const fields =
    identifierIndex >= 0
      ? [
          {
            ...mapping.fields[identifierIndex]!,
            stringId: identifierStringId,
            isDisplay: true,
          },
          ...mapping.fields.filter((_, index) => index !== identifierIndex),
        ]
      : [
          serializeResource(
            new tables.SpQueryField.Resource({
              stringId: identifierStringId,
              isRelFld: false,
              operStart: 8,
              startValue: '',
              isNot: false,
              isDisplay: true,
              position: 0,
              sortType: 0,
              isStrict: false,
            })
          ),
          ...mapping.fields,
        ];
  const positionedFields = fields.map((field, position) => ({
    ...field,
    position,
  }));
  const terms = [
    identifierTerm,
    ...mapping.terms
      .filter((_, index) => index !== identifierIndex)
      .map((term) => (term === identifierTerm ? undefined : term)),
  ];
  return {
    ...mapping,
    legacyIdentifier: undefined,
    rowIds:
      mapping.rowIds === undefined
        ? undefined
        : [
            mapping.rowIds[identifierIndex],
            ...mapping.rowIds.filter((_, index) => index !== identifierIndex),
          ],
    query: mapping.query.set('fields', positionedFields),
    fields: positionedFields,
    terms,
  };
}

function ExtensionDialog({
  extensions,
  coreRowType,
  queries,
  onAdd,
  onClose,
}: {
  readonly extensions: RA<ExtensionDefinition>;
  readonly coreRowType: string;
  readonly queries: RA<SerializedResource<SpQuery>>;
  readonly onAdd: (
    extension: ExtensionDefinition | undefined,
    query?: SpecifyResource<SpQuery>,
    template?: DwcaTemplate
  ) => void;
  readonly onClose: () => void;
}): JSX.Element {
  const [extensionRowType, setExtensionRowType] = React.useState('');
  const [queryName, setQueryName] = React.useState('');
  const extension = extensions.find(
    ({ rowType }) => rowType === extensionRowType
  );
  const isFromScratch = extensionRowType === customExtensionOption;
  const templates =
    extension === undefined
      ? []
      : defaultTemplates.filter(
          (template) =>
            isTemplateApplicableToCore(template, coreRowType) &&
            template.targets.some(
              ({ extension: isExtension, rowType }) =>
                isExtension && rowType === extension.rowType
            )
        );
  return (
    <Dialog
      className={{ container: dialogClassNames.normalContainer }}
      icon={icons.plus}
      header={localized(`${commonText.add()} ${dwcaText.dwcaExtension()}`)}
      buttons={
        <div className="flex gap-2">
          <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
          <Button.Success
            disabled={
              (!isFromScratch && extension === undefined) ||
              (!isFromScratch && queryName === '')
            }
            onClick={(): void => {
              if (extension === undefined && !isFromScratch) return;
              if (isFromScratch) {
                onAdd(undefined);
                onClose();
                return;
              }
              const query = queries.find(
                ({ id }) => `query:${id}` === queryName
              );
              onAdd(
                extension,
                query === undefined ? undefined : deserializeResource(query),
                templates.find(
                  (template) => queryName === `template:${template.name}`
                )
              );
              onClose();
            }}
          >
            <span className="flex items-center gap-1">
              {icons.plus}
              {commonText.add()}
            </span>
          </Button.Success>
        </div>
      }
      onClose={onClose}
    >
      <div className="flex flex-col gap-3">
        <Label.Block>
          {dwcaText.dwcaExtension()}
          <Select
            value={localized(extensionRowType)}
            onValueChange={(value): void => {
              setExtensionRowType(value);
              if (value === customExtensionOption) {
                setQueryName('');
                return;
              }
              const selectedExtension = extensions.find(
                ({ rowType }) => rowType === value
              );
              const defaultTemplate = defaultTemplates.find(
                (template) =>
                  selectedExtension !== undefined &&
                  isTemplateApplicableToCore(template, coreRowType) &&
                  template.targets.some(
                    ({ extension: isExtension, rowType }) =>
                      isExtension && rowType === selectedExtension.rowType
                  )
              );
              setQueryName(
                defaultTemplate === undefined
                  ? 'empty'
                  : `template:${defaultTemplate.name}`
              );
            }}
          >
            <option value="">{dwcaText.dwcaChooseExtension()}</option>
            <option value={customExtensionOption}>
              {dwcaText.dwcaStartFromScratch()}
            </option>
            {extensions.map(({ rowType, title }) => (
              <option key={rowType} value={rowType}>
                {title}
              </option>
            ))}
          </Select>
        </Label.Block>
        {extension !== undefined && (
          <Label.Block>
            {dwcaText.dwcaChooseTemplateOrQuery()}
            <Select value={localized(queryName)} onValueChange={setQueryName}>
              <option value="">{dwcaText.dwcaChooseQuery()}</option>
              <option value="empty">{dwcaText.dwcaStartFromScratch()}</option>
              {templates.length > 0 && (
                <optgroup label={dwcaText.dwcaTemplates()}>
                  {templates.map((template) => (
                    <option
                      key={`template:${template.name}`}
                      value={`template:${template.name}`}
                    >
                      {template.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {queries.length > 0 && (
                <optgroup label={dwcaText.dwcaSavedQueries()}>
                  {queries.map((query) => (
                    <option key={query.id} value={`query:${query.id}`}>
                      {query.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </Select>
          </Label.Block>
        )}
        {extension !== undefined &&
          templates.length === 0 &&
          queries.length === 0 && (
            <p>
              {dwcaText.dwcaNoDefaultOrSaved({
                default: resourcesText.default(),
                query: queryText.query(),
                extension: dwcaText.dwcaExtension(),
              })}
            </p>
          )}
      </div>
    </Dialog>
  );
}

export function parseDefinition(data: string | null): RA<Mapping> {
  if (typeof data !== 'string' || data.trim() === '') return [];
  const root = new DOMParser().parseFromString(data, 'text/xml');
  if (root.querySelector('parsererror')) return [];
  const core = Array.from(root.documentElement.children).find(
    ({ tagName }) => tagName === 'core'
  );
  const extensions = Array.from(root.documentElement.children).filter(
    ({ tagName }) => tagName === 'extension'
  );
  const coreRowType = core?.getAttribute('rowType') ?? occurrenceCoreRowType;
  const baseTable = getBaseTableForCore(coreRowType);
  const coreContextId = String(baseTable.tableId);
  return [core, ...extensions]
    .filter((stanza): stanza is Element => stanza !== undefined)
    .map((stanza, index) => {
      const queriesNode = Array.from(stanza.children).find(
        ({ tagName }) => tagName === 'queries'
      );
      const queryNodes = Array.from(queriesNode?.children ?? []).filter(
        ({ tagName }) => tagName === 'query'
      );
      const queryNode = queryNodes[0];
      const extension = stanza.tagName === 'extension';
      const invalidExtensionXml =
        extension &&
        queryNodes.some((node) => {
          const id = node.getAttribute('contextTableId');
          return id !== null && id !== coreContextId;
        })
          ? new XMLSerializer().serializeToString(stanza)
          : undefined;
      const table = baseTable;
      const fieldNodes = Array.from(queryNode?.children ?? []).filter(
        ({ tagName }) => tagName === 'field' || tagName === 'id'
      );
      const fields = fieldNodes.map(
        (field, position) =>
          new tables.SpQueryField.Resource({
            stringId: normalizeStringId(
              field.getAttribute('stringId') ?? '',
              table
            ),
            isRelFld: field.getAttribute('isRelFld') === 'true',
            operStart: Number(field.getAttribute('oper') ?? 0),
            startValue: field.getAttribute('value') ?? '',
            isNot: field.getAttribute('isNot') === 'true',
            formatName: field.getAttribute('formatName'),
            isDisplay: field.tagName === 'id' || field.hasAttribute('term'),
            // QueryBuilder uses position to establish the persistent field
            // ID used by the term mapper. Without it every imported field
            // defaults to position 0 and those IDs become unreliable.
            position,
            sortType: 0,
            isStrict: field.getAttribute('isStrict') === 'true',
          })
      );
      const query = createQuery(
        queryNode?.getAttribute('name') ??
          `${stanza.tagName.toLowerCase()}-${index}`,
        table
      );
      query.set('contextTableId', baseTable.tableId);
      query.set(
        'searchSynonymy',
        queryNode?.getAttribute('searchSynonymy') === 'true'
      );
      query.set(
        'selectDistinct',
        queryNode?.getAttribute('selectDistinct') === 'true'
      );
      query.set('fields', fields);
      const rowType = stanza.getAttribute('rowType') ?? '';
      const extensionDefinition = extension
        ? getExtensionDefinitionForRowType(rowType)
        : getCoreDefinitionForRowType(rowType);
      const explicitTerms = fieldNodes.map(
        (field) => field.getAttribute('term') ?? undefined
      );
      const serializedFields = fields.map(serializeResource);
      const legacyIdIndex = fieldNodes.findIndex(
        (field) =>
          field.tagName === 'id' &&
          !field.hasAttribute('term') &&
          field
            .getAttribute('stringId')
            ?.toLowerCase()
            .endsWith('collectionobject.collectionobjectid')
      );
      const automaticTerms = autoMapCoreFields(
        serializedFields,
        availableTermNames(extension, extensionDefinition, coreRowType),
        new Set(
          explicitTerms.filter((term): term is string => term !== undefined)
        )
      );
      return ensureIdentifierTerm({
        extension,
        invalidExtensionXml,
        coreRowType,
        baseTable,
        extensionDefinition,
        rowType,
        fileName:
          queryNode?.getAttribute('name') ??
          (extensionDefinition
            ? `${extensionDefinition.name}.csv`
            : extension
              ? `${index}.csv`
              : 'core.csv'),
        query,
        fields: serializedFields,
        legacyIdentifier:
          legacyIdIndex >= 0
            ? fieldFormatKey(serializedFields[legacyIdIndex])
            : undefined,
        // Legacy definitions often omitted terms for recognizable fields.
        // Populate only missing terms; explicit and custom values remain intact.
        terms: explicitTerms.map(
          (term, fieldIndex) => term ?? automaticTerms[fieldIndex]
        ),
        additionalQueries: queryNodes
          .slice(1)
          .map((node) => new XMLSerializer().serializeToString(node)),
        constantFields: Array.from(stanza.children)
          .filter(({ tagName }) => tagName === 'field')
          .map((node) => new XMLSerializer().serializeToString(node)),
      });
    });
}

export function isDefinitionXmlValid(data: string | null): boolean {
  if (typeof data !== 'string' || data.trim() === '') return true;
  return !new DOMParser()
    .parseFromString(data, 'text/xml')
    .querySelector('parsererror');
}

function prettyXml(data: string): string {
  const document = new DOMParser().parseFromString(data, 'text/xml');
  if (document.querySelector('parsererror')) return data;
  const indent = '  ';
  const format = (element: Element, depth: number): void => {
    const children = Array.from(element.children);
    if (children.length === 0) return;
    const hasText = Array.from(element.childNodes).some(
      (node) =>
        node.nodeType === Node.TEXT_NODE && (node.nodeValue ?? '').trim() !== ''
    );
    children.forEach((child) => format(child, depth + 1));
    if (hasText) return;
    Array.from(element.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .forEach((node) => element.removeChild(node));
    children.forEach((child) =>
      element.insertBefore(
        document.createTextNode(`\n${indent.repeat(depth + 1)}`),
        child
      )
    );
    element.appendChild(document.createTextNode(`\n${indent.repeat(depth)}`));
  };
  format(document.documentElement, 0);
  return new XMLSerializer().serializeToString(document);
}

export function serializeDefinition(mappings: RA<Mapping>): string {
  const document = new DOMParser().parseFromString('<archive />', 'text/xml');
  const root = document.documentElement;
  mappings.forEach((mapping) => {
    if (mapping.invalidExtensionXml) {
      root.append(
        document.importNode(
          new DOMParser().parseFromString(
            mapping.invalidExtensionXml,
            'text/xml'
          ).documentElement,
          true
        )
      );
      return;
    }
    const stanza = document.createElement(
      mapping.extension ? 'extension' : 'core'
    );
    stanza.setAttribute('rowType', mapping.rowType);
    const queries = document.createElement('queries');
    const query = document.createElement('query');
    query.setAttribute('name', mapping.fileName);
    query.setAttribute('contextTableId', String(mapping.baseTable.tableId));
    if (mapping.query.get('searchSynonymy'))
      query.setAttribute('searchSynonymy', 'true');
    if (mapping.query.get('selectDistinct'))
      query.setAttribute('selectDistinct', 'true');
    let displayIndex = 0;
    let idIndex = -1;
    mapping.fields.forEach((field, index) => {
      const term = getSerializedMappingTerm(mapping, field, index);
      const isId =
        field.isDisplay === true &&
        (mapping.legacyIdentifier === undefined
          ? term === getCoreIdentifierTerm(mapping.coreRowType)
          : fieldFormatKey(field) === mapping.legacyIdentifier);
      const node = document.createElement(isId ? 'id' : 'field');
      node.setAttribute('stringId', field.stringId);
      node.setAttribute('oper', String(field.operStart));
      node.setAttribute('value', field.startValue);
      node.setAttribute('isNot', String(field.isNot));
      node.setAttribute('isStrict', String(field.isStrict ?? false));
      node.setAttribute('isRelFld', String(field.isRelFld));
      if (field.formatName !== null)
        node.setAttribute('formatName', field.formatName ?? '');
      if (
        field.isDisplay === true &&
        typeof term === 'string' &&
        term.length > 0
      )
        node.setAttribute('term', term);
      query.append(node);
      if (field.isDisplay === true) {
        if (isId) idIndex = displayIndex;
        displayIndex += 1;
      }
    });
    queries.append(query);
    mapping.additionalQueries?.forEach((serializedQuery) => {
      const parsed = new DOMParser().parseFromString(
        serializedQuery,
        'text/xml'
      );
      if (!parsed.querySelector('parsererror'))
        queries.append(document.importNode(parsed.documentElement, true));
    });
    stanza.append(queries);
    mapping.constantFields?.forEach((serializedField) => {
      const parsed = new DOMParser().parseFromString(
        serializedField,
        'text/xml'
      );
      if (!parsed.querySelector('parsererror'))
        stanza.append(document.importNode(parsed.documentElement, true));
    });
    const id = document.createElement(mapping.extension ? 'coreid' : 'id');
    id.setAttribute('index', String(idIndex));
    stanza.append(id);
    root.append(stanza);
  });
  return prettyXml(new XMLSerializer().serializeToString(root));
}

export function TermPicker({
  mapping,
  field,
  fieldIndex,
  onChange: handleChange,
}: {
  readonly mapping: Mapping;
  readonly field: QueryField;
  readonly fieldIndex: number;
  readonly onChange: (mapping: Mapping) => void;
}): JSX.Element | null {
  const [isEditing, setIsEditing] = React.useState(false);
  const [showInfo, setShowInfo] = React.useState(false);
  const mappingFieldIndex = getMappingFieldIndex(mapping, {
    ...field,
    id: fieldIndex,
  });
  const isIdentifier = mappingFieldIndex === 0;
  const terms = mapping.extension
    ? [
        (
          getCoreDefinitionForRowType(mapping.coreRowType) ?? occurrenceCore
        ).fields.find(
          ({ name }) => name === getCoreIdentifierTerm(mapping.coreRowType)
        )!,
        ...(mapping.extensionDefinition?.fields ?? []).filter(
          ({ name }) => name !== getCoreIdentifierTerm(mapping.coreRowType)
        ),
      ]
    : (mapping.extensionDefinition?.fields ?? occurrenceCore.fields);
  const value = getMappingTerm(mapping, field) ?? '';
  const isUnmapped = field.isDisplay && value.trim() === '';
  const unmappedDescriptionId = React.useId();
  const unmappedClassName = isUnmapped
    ? '!bg-amber-100 !ring-amber-600 dark:!bg-amber-950 dark:!ring-amber-400'
    : undefined;
  const options: RA<TermDefinition> = terms.map(
    ({
      name,
      title,
      description,
      examples,
      vocabulary,
      iri,
      group,
      required,
    }) => ({
      name,
      title: title ?? name,
      description,
      examples,
      vocabulary,
      iri,
      group,
      required,
    })
  );
  const selectedTerm = options.find(({ name }) => name === value);
  const isCustomTerm = value !== '' && selectedTerm === undefined;
  const groupedOptions = new Map<string, RA<TermDefinition>>();
  options.forEach((option) => {
    const label = groupLabel(option.group) || dwcaText.dwcaUnspecifiedGroup();
    groupedOptions.set(label, [...(groupedOptions.get(label) ?? []), option]);
  });
  return (
    <div className="w-72 shrink-0">
      {isEditing || isCustomTerm ? (
        <Input.Text
          aria-describedby={isUnmapped ? unmappedDescriptionId : undefined}
          aria-label={dwcaText.dwcaTerm()}
          autoFocus={isEditing}
          className={unmappedClassName}
          value={value}
          onBlur={(): void => {
            if (value === '') {
              handleChange(updateMappingTerm(mapping, field, undefined));
              setIsEditing(false);
            }
          }}
          onValueChange={(term): void =>
            handleChange(updateMappingTerm(mapping, field, term || undefined))
          }
        />
      ) : (
        <div className="flex items-center gap-1">
          <Select
            aria-describedby={isUnmapped ? unmappedDescriptionId : undefined}
            aria-label={dwcaText.dwcaVocabulary()}
            className={`min-w-0 flex-1 ${unmappedClassName ?? ''}`}
            disabled={!field.isDisplay || isIdentifier}
            value={value}
            onValueChange={(term): void => {
              if (isIdentifier) return;
              if (term === customTermOption) {
                setIsEditing(true);
                handleChange(updateMappingTerm(mapping, field, undefined));
              } else
                handleChange(
                  updateMappingTerm(mapping, field, term || undefined)
                );
            }}
          >
            <option value={customTermOption}>{resourcesText.custom()}</option>
            <option value="">{dwcaText.dwcaChooseTerm()}</option>
            {value !== '' && selectedTerm === undefined && (
              <option value={value}>{value}</option>
            )}
            {[...groupedOptions].map(([label, group]) => (
              <optgroup key={label} label={label}>
                {group.map(({ name, title }) => (
                  <option
                    key={name}
                    value={name}
                    disabled={mapping.terms.some(
                      (term, termIndex) =>
                        termIndex !== mappingFieldIndex && term === name
                    )}
                  >
                    {getTermDisplayLabel({ name, title }, options)}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
          <Button.Icon
            icon="informationCircle"
            aria-label={dwcaText.dwcaDescription()}
            title={
              selectedTerm?.description ?? dwcaText.dwcaNoDescriptionAvailable()
            }
            disabled={selectedTerm === undefined}
            onClick={(): void => setShowInfo(true)}
          />
        </div>
      )}
      {isUnmapped && (
        <span className="sr-only" id={unmappedDescriptionId}>
          {dwcaText.dwcaUnmappedTerm()}
        </span>
      )}
      {showInfo && selectedTerm !== undefined && (
        <TermInfoDialog
          term={selectedTerm}
          extension={mapping.extension}
          onClose={(): void => setShowInfo(false)}
        />
      )}
    </div>
  );
}

export function QueryMapping({
  mapping,
  hasMappingsToReset,
  hasFileNameError,
  onCoreChange,
  onChange: handleChange,
  onRemove,
  onTemplate,
}: {
  readonly mapping: Mapping;
  readonly hasMappingsToReset: boolean;
  readonly hasFileNameError: boolean;
  readonly onCoreChange: (rowType: string) => void;
  readonly onChange: (mapping: Mapping) => void;
  readonly onRemove?: () => void;
  readonly onTemplate?: (template: DwcaTemplate) => void;
}): JSX.Element {
  const queryBuilderInitialized = React.useRef(false);
  React.useEffect(() => {
    queryBuilderInitialized.current = false;
  }, [mapping.query]);
  const [queries] = useAsyncState(
    React.useCallback(
      () =>
        fetchCollection('SpQuery', {
          limit: 0,
          domainFilter: false,
          contextTableId: mapping.baseTable.tableId,
          specifyUser: userInformation.id,
        }),
      [mapping.baseTable.tableId]
    ),
    false
  );
  const fields = mapping.fields;
  const collectionObjectQueries =
    queries?.records.filter(
      (query) => query.contextTableId === mapping.baseTable.tableId
    ) ?? [];
  const rowTypeDefaults = mapping.extension
    ? defaultRowTypes
    : defaultCoreRowTypes;
  const isCustomRowType =
    mapping.rowType !== '' && !rowTypeDefaults.includes(mapping.rowType);
  const [isEditingRowType, setIsEditingRowType] = React.useState(false);
  const [pendingCoreRowType, setPendingCoreRowType] = React.useState<
    string | undefined
  >();
  const [showSettings, setShowSettings] = React.useState(false);
  const [pendingReplacement, setPendingReplacement] = React.useState<
    | { readonly type: 'template'; readonly template: DwcaTemplate }
    | { readonly type: 'query'; readonly id: number }
    | undefined
  >();
  const currentMapping = React.useRef(mapping);
  currentMapping.current = mapping;
  const replacementRequest = React.useRef(0);
  React.useEffect(
    () => (): void => {
      replacementRequest.current += 1;
    },
    []
  );
  const isIdentifierField = (field: QueryField): boolean =>
    getMappingFieldIndex(mapping, field) === 0;
  const handleRowTypeChange = (rowType: string): void => {
    const extensionDefinition = mapping.extension
      ? getExtensionDefinitionForRowType(rowType)
      : getCoreDefinitionForRowType(rowType);
    const previousDefaultFileName =
      mapping.extensionDefinition === undefined
        ? ''
        : `${mapping.extensionDefinition.name}.csv`;
    const fileName =
      mapping.extension &&
      extensionDefinition !== undefined &&
      (mapping.fileName === '' || mapping.fileName === previousDefaultFileName)
        ? `${extensionDefinition.name}.csv`
        : mapping.fileName;
    const next = {
      ...mapping,
      coreRowType: mapping.extension ? mapping.coreRowType : rowType,
      baseTable: mapping.extension
        ? mapping.baseTable
        : getBaseTableForCore(rowType),
      rowType,
      fileName,
      extensionDefinition,
    };
    handleChange(updateMappingFields(next, mapping.fields));
  };
  const availableTemplates =
    onTemplate === undefined
      ? []
      : defaultTemplates.filter(
          (template) =>
            isTemplateApplicableToCore(template, mapping.coreRowType, null) &&
            template.targets.some(
              ({ extension, rowType }) =>
                extension === mapping.extension && rowType === mapping.rowType
            )
        );
  const templateGroups = availableTemplates.reduce<
    Array<{ readonly label: string; readonly templates: DwcaTemplate[] }>
  >((groups, template) => {
    const disciplineType = template.disciplineTypes?.[0];
    const label =
      disciplineType === undefined
        ? dwcaText.dwcaGeneric()
        : (disciplineNames[disciplineType] ?? disciplineType);
    const group = groups.find((candidate) => candidate.label === label);
    if (group === undefined) groups.push({ label, templates: [template] });
    else group.templates.push(template);
    return groups;
  }, []);
  const applyReplacement = (
    replacement: NonNullable<typeof pendingReplacement>
  ): void => {
    const request = ++replacementRequest.current;
    const mappingBeforeRequest = currentMapping.current;
    setPendingReplacement(undefined);
    setShowSettings(false);
    if (replacement.type === 'template') {
      onTemplate?.(replacement.template);
      return;
    }
    void fetchResource('SpQuery', replacement.id).then((resource) => {
      if (
        resource === undefined ||
        replacementRequest.current !== request ||
        currentMapping.current !== mappingBeforeRequest
      )
        return;
      const query = deserializeResource(
        resource as SerializedResource<SpQuery>
      );
      handleChange(mappingFromQuery(currentMapping.current, query));
    });
  };
  const requestReplacement = (
    replacement: NonNullable<typeof pendingReplacement>
  ): void => {
    // Invalidate an in-flight fetch as soon as a newer replacement is requested,
    // including while the user is deciding whether to confirm it.
    replacementRequest.current += 1;
    setShowSettings(false);
    setPendingReplacement(replacement);
  };
  return (
    <div className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col gap-3 overflow-auto">
      <div className="flex flex-wrap items-end gap-3">
        <Label.Block>
          {mapping.extension
            ? dwcaText.dwcaExtension()
            : dwcaText.dwcaRowType()}
          <div className="flex items-center gap-2">
            <Select
              aria-label={
                mapping.extension
                  ? dwcaText.dwcaExtension()
                  : dwcaText.dwcaRowType()
              }
              required
              value={
                isCustomRowType || (isEditingRowType && mapping.rowType === '')
                  ? customRowTypeOption
                  : mapping.rowType
              }
              onValueChange={(rowType): void => {
                if (rowType === customRowTypeOption) {
                  if (!mapping.extension && hasMappingsToReset) {
                    setPendingCoreRowType(customRowTypeOption);
                  } else if (!mapping.extension) {
                    onCoreChange('');
                    setIsEditingRowType(true);
                  } else {
                    setIsEditingRowType(true);
                    handleChange({ ...mapping, rowType: '' });
                  }
                } else if (
                  !mapping.extension &&
                  rowType !== mapping.rowType &&
                  hasMappingsToReset
                ) {
                  setPendingCoreRowType(rowType);
                } else {
                  setIsEditingRowType(false);
                  if (!mapping.extension) onCoreChange(rowType);
                  else handleRowTypeChange(rowType);
                }
              }}
            >
              <option value="">
                {mapping.extension
                  ? dwcaText.dwcaChooseExtension()
                  : dwcaText.dwcaChooseRowType()}
              </option>
              {rowTypeDefaults.map((rowType) => (
                <option key={rowType} value={rowType}>
                  {getRowTypeOptionLabel(rowType)}
                </option>
              ))}
              <option value={customRowTypeOption}>
                {resourcesText.custom()}
              </option>
            </Select>
            {(isCustomRowType ||
              (isEditingRowType && mapping.rowType === '')) && (
              <Input.Text
                aria-label={dwcaText.dwcaRowType()}
                autoFocus={isEditingRowType}
                placeholder={dwcaText.dwcaCustomRowTypePlaceholder()}
                required
                value={mapping.rowType}
                onValueChange={(rowType): void => handleRowTypeChange(rowType)}
              />
            )}
          </div>
        </Label.Block>
        <Label.Block>
          {dwcaText.dwcaChooseTemplateOrQuery()}
          <Select
            disabled={
              availableTemplates.length === 0 &&
              collectionObjectQueries.length === 0
            }
            value={localized('')}
            onValueChange={(value): void => {
              if (value.startsWith('template:')) {
                const template = defaultTemplates.find(
                  (candidate) => `template:${candidate.name}` === value
                );
                if (template !== undefined)
                  requestReplacement({ type: 'template', template });
                return;
              }
              if (!value.startsWith('query:')) return;
              const id = Number(value.slice('query:'.length));
              if (!Number.isInteger(id)) return;
              requestReplacement({ type: 'query', id });
            }}
          >
            <option value="">{dwcaText.dwcaChooseQuery()}</option>
            {templateGroups.map(({ label, templates }) => (
              <optgroup key={label} label={label}>
                {templates.map((template) => (
                  <option
                    key={`template:${template.name}`}
                    value={`template:${template.name}`}
                  >
                    {template.name}
                  </option>
                ))}
              </optgroup>
            ))}
            {collectionObjectQueries.length > 0 && (
              <optgroup label={dwcaText.dwcaSavedQueries()}>
                {collectionObjectQueries.map((query) => (
                  <option key={query.id} value={`query:${query.id}`}>
                    {query.name}
                  </option>
                ))}
              </optgroup>
            )}
          </Select>
        </Label.Block>
        <Button.Small
          aria-label={dwcaText.dwcaMappingSettings()}
          className={`self-end ${hasFileNameError ? 'ring-2 ring-red-500' : ''}`}
          title={dwcaText.dwcaMappingSettings()}
          onClick={(): void => setShowSettings(true)}
        >
          {icons.cog}
        </Button.Small>
        {hasFileNameError && (
          <span className="self-end text-red-700 dark:text-red-400">
            {dwcaText.dwcaCheckFileNameInSettings()}
          </span>
        )}
        {onRemove !== undefined && (
          <Button.Danger className="ml-auto self-end" onClick={onRemove}>
            {localized(`${commonText.remove()} ${dwcaText.dwcaExtension()}`)}
          </Button.Danger>
        )}
      </div>
      {showSettings && (
        <Dialog
          buttons={commonText.close()}
          icon={icons.cog}
          header={dwcaText.dwcaMappingSettings()}
          onClose={(): void => setShowSettings(false)}
        >
          <div className="flex flex-col gap-3">
            <Label.Block>
              {resourcesText.fileName()}
              <Input.Text
                required
                value={mapping.fileName}
                onValueChange={(fileName): void =>
                  handleChange({ ...mapping, fileName })
                }
              />
            </Label.Block>
          </div>
        </Dialog>
      )}
      <QueryBuilder
        basicViewLabels={{
          field: dwcaText.dwcaSpecifyField(),
          filter: dwcaText.dwcaFilter(),
          options: dwcaText.dwcaOptions(),
          prefix: dwcaText.dwcaTerm(),
        }}
        key={mapping.query.cid}
        className="min-w-0 max-w-full !gap-2 !p-0"
        defaultBasicView
        forceCollection={undefined}
        isEmbedded
        query={mapping.query}
        recordSet={undefined}
        renderFieldPrefix={(field): JSX.Element => (
          <TermPicker
            field={field}
            fieldIndex={field.id}
            mapping={mapping}
            onChange={handleChange}
          />
        )}
        onChange={({
          fields: newFields,
          searchSynonymy,
          isDistinct,
          fieldIdentities,
        }): void => {
          /*
           * QueryBuilder emits changes for its pending empty state and then
           * for its initial state. Neither callback is a user edit. The
           * second callback can also rewrite legacy XML stringIds, so compare
           * resolved query paths rather than serialized IDs.
           */
          if (!queryBuilderInitialized.current) {
            if (
              newFields.length === 0 ||
              (fieldShapesEqual(mapping.fields, newFields) &&
                mapping.query.get('searchSynonymy') === searchSynonymy &&
                mapping.query.get('selectDistinct') === isDistinct)
            ) {
              if (newFields.length > 0) queryBuilderInitialized.current = true;
              return;
            }
            queryBuilderInitialized.current = true;
          }
          const updated = updateMappingFields(
            mapping,
            newFields,
            fieldIdentities
          );
          handleChange({
            ...updated,
            query: updated.query
              .set('searchSynonymy', searchSynonymy)
              .set('selectDistinct', isDistinct),
          });
        }}
        canRemoveField={(field): boolean => !isIdentifierField(field)}
        isFieldReadOnly={isIdentifierField}
      />
      {fields.length === 0 && (
        <p>{dwcaText.dwcaAddField({ query: queryText.query() })}</p>
      )}
      {pendingCoreRowType !== undefined && (
        <Dialog
          buttons={
            <>
              <Button.Warning
                onClick={(): void => {
                  const isCustom = pendingCoreRowType === customRowTypeOption;
                  onCoreChange(isCustom ? '' : pendingCoreRowType);
                  setIsEditingRowType(isCustom);
                  setPendingCoreRowType(undefined);
                }}
              >
                {commonText.change()}
              </Button.Warning>
              <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
            </>
          }
          header={dwcaText.dwcaChangeCoreConfirmation()}
          isOpen
          onClose={(): void => setPendingCoreRowType(undefined)}
        >
          {dwcaText.dwcaChangeCoreConfirmationDescription()}
        </Dialog>
      )}
      {pendingReplacement !== undefined && (
        <Dialog
          buttons={
            <>
              <Button.Warning
                onClick={(): void => applyReplacement(pendingReplacement)}
              >
                {dwcaText.dwcaReplaceMapping()}
              </Button.Warning>
              <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
            </>
          }
          header={dwcaText.dwcaReplaceMappingConfirmation()}
          onClose={(): void => setPendingReplacement(undefined)}
        >
          {dwcaText.dwcaReplaceMappingConfirmationDescription()}
        </Dialog>
      )}
    </div>
  );
}

export function DwcaDefinitionEditor(props: AppResourceTabProps): JSX.Element {
  const [isDataModelLoaded = false] = useAsyncState(
    React.useCallback(() => fetchTables.then(() => true), []),
    false
  );
  return !isDefinitionXmlValid(props.data) ? (
    <ErrorMessage>
      {dwcaText.dwcaInvalidDefinition()}
      <Button.LikeLink
        className="w-fit !text-white underline"
        onClick={props.onSwitchToXmlEditor}
      >
        {dwcaText.dwcaOpenXmlEditor()}
      </Button.LikeLink>
    </ErrorMessage>
  ) : isDataModelLoaded ? (
    <DwcaDefinitionEditorLoaded {...props} />
  ) : (
    <LoadingScreen />
  );
}

const parseMappings = (data: AppResourceTabProps['data']): RA<Mapping> => {
  const parsed = parseDefinition(data);
  return parsed.some(({ extension }) => !extension)
    ? parsed
    : [newMapping(false, occurrenceCore), ...parsed];
};

function DwcaDefinitionEditorLoaded({
  appResource,
  data,
  onChange: handleChange,
  onSetSaveConfirmation,
}: AppResourceTabProps): JSX.Element {
  const [mappings, setMappings] = React.useState<RA<Mapping>>(() =>
    parseMappings(data)
  );
  const previousData = React.useRef(data);
  const editorData = React.useRef(new Set<AppResourceTabProps['data']>());
  React.useEffect(() => {
    if (data === previousData.current) return;
    previousData.current = data;
    if (editorData.current.delete(data)) return;
    editorData.current.clear();
    setMappings(parseMappings(data));
  }, [data]);
  const [tabValue, setTabValue] = useSearchParameter(dwcaTabParameter);
  const tabValues = React.useMemo(
    () => getMappingTabValues(mappings),
    [mappings]
  );
  const previousTabIndex = React.useRef(0);
  const selectedTab = getMappingTabIndex(
    mappings,
    tabValues,
    tabValue,
    previousTabIndex.current
  );
  const tab = mappings[selectedTab]?.invalidExtensionXml ? 0 : selectedTab;
  previousTabIndex.current = tab;
  const invalidExtensions = mappings.flatMap((mapping, index) =>
    mapping.invalidExtensionXml ? [{ mapping, index }] : []
  );
  const visibleTabs = mappings.flatMap((mapping, index) =>
    mapping.invalidExtensionXml ? [] : [{ mapping, index }]
  );
  const [showInvalidExtensions, setShowInvalidExtensions] =
    React.useState(false);
  const coreRowType =
    mappings.find(({ extension }) => !extension)?.rowType ??
    occurrenceCoreRowType;
  const baseTable = getBaseTableForCore(coreRowType);
  const [showExtensionPicker, setShowExtensionPicker] = React.useState(false);
  const [queries] = useAsyncState(
    React.useCallback(
      () =>
        fetchCollection('SpQuery', {
          limit: 0,
          domainFilter: false,
          contextTableId: baseTable.tableId,
          specifyUser: userInformation.id,
        }),
      [baseTable.tableId]
    ),
    false
  );
  const appResourceDataField = React.useMemo(
    () => getField(appResource.specifyTable, 'spAppResourceDatas'),
    [appResource.specifyTable]
  );
  const [, setSaveBlockers] = useSaveBlockers(
    appResource,
    appResourceDataField
  );
  const missingRequiredTerms = React.useMemo(
    () => getMissingRequiredTerms(mappings),
    [mappings]
  );
  const hasUnmappedTerms = React.useMemo(
    () => hasUnmappedDisplayedFields(mappings),
    [mappings]
  );
  React.useEffect(() => {
    onSetSaveConfirmation(
      hasUnmappedTerms
        ? {
            header: dwcaText.dwcaSaveWithUnmappedFields(),
            message: dwcaText.dwcaSaveWithUnmappedFieldsDescription(),
          }
        : undefined
    );
    return (): void => onSetSaveConfirmation(undefined);
  }, [hasUnmappedTerms, onSetSaveConfirmation]);
  const [showRequiredTerms, setShowRequiredTerms] = React.useState(false);
  const tabButtons = React.useRef<(HTMLButtonElement | null)[]>([]);
  const requiredTermsMessage = dwcaText.dwcaMapRequiredTerms({
    terms: missingRequiredTerms
      .map(({ mappingName, term }) => `${mappingName}: ${term}`)
      .join(', '),
  });
  useBlockerHandler(
    appResource,
    appResourceDataField,
    React.useCallback(
      ({ message }): boolean => {
        if (message !== requiredTermsMessage) return false;
        setShowRequiredTerms(true);
        const firstAffectedTab = mappings.findIndex(
          (mapping) => getMissingRequiredTerms([mapping]).length > 0
        );
        if (firstAffectedTab >= 0) {
          setTabValue(tabValues[firstAffectedTab]);
          tabButtons.current[firstAffectedTab]?.focus();
        }
        return true;
      },
      [mappings, requiredTermsMessage, setTabValue, tabValues]
    )
  );
  React.useEffect(() => {
    const key = getFieldBlockerKey(appResourceDataField, 'dwca-required-terms');
    setSaveBlockers(
      missingRequiredTerms.length === 0 ? [] : [requiredTermsMessage],
      key
    );
    return (): void => setSaveBlockers([], key);
  }, [
    appResourceDataField,
    missingRequiredTerms,
    requiredTermsMessage,
    setSaveBlockers,
  ]);
  const duplicateFileNames = React.useMemo(
    () => getDuplicateMappingFileNames(mappings),
    [mappings]
  );
  const hasDuplicateFileNames = duplicateFileNames.size > 0;
  const invalidFileNames = hasInvalidMappingFileNames(mappings);
  const incompatibleQuerySchemas = mappings.some(hasIncompatibleQuerySchemas);
  React.useEffect(() => {
    const key = getFieldBlockerKey(appResourceDataField, 'dwca-query-schemas');
    setSaveBlockers(
      incompatibleQuerySchemas ? [dwcaText.dwcaQueryFieldsMustMatch()] : [],
      key
    );
    return (): void => setSaveBlockers([], key);
  }, [appResourceDataField, incompatibleQuerySchemas, setSaveBlockers]);
  React.useEffect(() => {
    const key = getFieldBlockerKey(appResourceDataField, 'dwca-file-names');
    setSaveBlockers(
      [
        ...(hasDuplicateFileNames
          ? [dwcaText.dwcaFileNamesMustBeUnique()]
          : []),
        ...(invalidFileNames ? [dwcaText.dwcaInvalidFileNames()] : []),
      ],
      key
    );
    return (): void => setSaveBlockers([], key);
  }, [
    appResourceDataField,
    hasDuplicateFileNames,
    invalidFileNames,
    setSaveBlockers,
  ]);
  const emptyRequiredValues = React.useMemo(() => {
    const validMappings = mappings.filter(
      (mapping) => !mapping.invalidExtensionXml
    );
    return {
      fileName: validMappings.some(({ fileName }) => fileName.trim() === ''),
      rowType: validMappings.some(({ rowType }) => rowType.trim() === ''),
    };
  }, [mappings]);
  React.useEffect(() => {
    const key = getFieldBlockerKey(
      appResourceDataField,
      'dwca-required-values'
    );
    setSaveBlockers(
      [
        ...(emptyRequiredValues.fileName ? [formsText.requiredField()] : []),
        ...(emptyRequiredValues.rowType
          ? [dwcaText.dwcaRowTypeRequired()]
          : []),
      ],
      key
    );
    return (): void => setSaveBlockers([], key);
  }, [appResourceDataField, emptyRequiredValues, setSaveBlockers]);
  React.useEffect(() => {
    if (tabValue !== undefined && tabValues[tab] !== tabValue)
      setTabValue(tabValues[tab]);
  }, [setTabValue, tab, tabValues, tabValue]);
  const update = (next: RA<Mapping>): void => {
    const selectedCoreRowType =
      next.find(({ extension }) => !extension)?.rowType ??
      occurrenceCoreRowType;
    const selectedBaseTable = getBaseTableForCore(selectedCoreRowType);
    const normalized = next.map((mapping) =>
      mapping.coreRowType === selectedCoreRowType &&
      mapping.baseTable.tableId === selectedBaseTable.tableId
        ? mapping
        : {
            ...mapping,
            coreRowType: selectedCoreRowType,
            baseTable: selectedBaseTable,
            query: mapping.query.set(
              'contextTableId',
              selectedBaseTable.tableId
            ),
          }
    );
    setMappings(normalized);
    if (tabValue !== undefined) {
      const nextActive =
        normalized.find((mapping) => mapping === mappings[tab]) ??
        normalized[tab] ??
        normalized[0];
      const nextTabValue =
        getMappingTabValues(normalized)[
          nextActive === undefined ? -1 : normalized.indexOf(nextActive)
        ];
      if (nextTabValue !== tabValue) setTabValue(nextTabValue);
    }
    const serialized = serializeDefinition(normalized);
    editorData.current.add(serialized);
    handleChange(serialized);
  };
  const availableExtensions = gbifExtensions.filter(
    (extension) =>
      isExtensionApplicableToCore(extension, coreRowType) &&
      !mappings.some(
        (mapping) => mapping.extensionDefinition?.rowType === extension.rowType
      )
  );
  const active = (mappings[tab] ?? mappings[0])!;
  const hasMappingsToReset =
    mappings.length > 1 ||
    (mappings.find(({ extension }) => !extension)?.fields.length ?? 0) > 1;
  const handleCoreChange = (rowType: string): void => {
    const nextCore = newMapping(
      false,
      getCoreDefinitionForRowType(rowType),
      rowType
    );
    update([nextCore]);
    setTabValue('core');
    setShowExtensionPicker(false);
  };
  const handleAddExtension = (
    extension: ExtensionDefinition | undefined,
    query?: SpecifyResource<SpQuery>,
    template?: DwcaTemplate
  ): void => {
    const base = newMapping(true, extension, coreRowType);
    if (extension === undefined) {
      const next = [...mappings, base];
      update(next);
      setTabValue(getMappingTabValues(next).at(-1));
      return;
    }
    if (query !== undefined) {
      const mapping = mappingFromQuery(base, query);
      const next = [...mappings, mapping];
      update(next);
      setTabValue(getMappingTabValues(next).at(-1));
    } else if (template !== undefined) {
      const parsed = parseDefinition(template.definition).find(
        (candidate) =>
          candidate.extension && candidate.rowType === extension.rowType
      );
      const mapping =
        parsed === undefined
          ? base
          : ensureIdentifierTerm({
              ...parsed,
              coreRowType,
              baseTable,
              query: parsed.query.set('contextTableId', baseTable.tableId),
              extensionDefinition: extension,
            });
      const next = [...mappings, mapping];
      update(next);
      setTabValue(getMappingTabValues(next).at(-1));
    } else {
      const next = [...mappings, base];
      update(next);
      setTabValue(getMappingTabValues(next).at(-1));
    }
  };
  return (
    <div className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col gap-1 overflow-hidden">
      {invalidExtensions.length > 0 && (
        <CollapsibleAlert
          expanded={showInvalidExtensions}
          summary={dwcaText.dwcaMismatchedExtensionContext()}
          variant="error"
          onToggle={(): void => setShowInvalidExtensions((shown) => !shown)}
        >
          {dwcaText.dwcaMismatchedExtensionContextDescription()}
          <ul className="list-disc space-y-1 pl-6">
            {invalidExtensions.map(({ mapping, index }) => (
              <li key={index}>
                <strong>
                  {mapping.extensionDefinition?.title ?? mapping.rowType}
                </strong>
                :{' '}
                <Button.LikeLink
                  className="!text-white underline"
                  onClick={(): void =>
                    update(mappings.filter((_, i) => i !== index))
                  }
                >
                  {commonText.remove()}
                </Button.LikeLink>
              </li>
            ))}
          </ul>
        </CollapsibleAlert>
      )}
      {missingRequiredTerms.length > 0 && (
        <MissingRequiredTermsError
          expanded={showRequiredTerms}
          terms={missingRequiredTerms}
          onToggle={(): void => setShowRequiredTerms((shown) => !shown)}
          onSelectMapping={(index): void => {
            setTabValue(tabValues[index]);
            tabButtons.current[index]?.focus();
          }}
        />
      )}
      <div className="flex flex-wrap gap-2 border-b pb-2">
        {visibleTabs.map(({ mapping, index }) => (
          <Button.Small
            key={index}
            forwardRef={(button): void => {
              tabButtons.current[index] = button;
            }}
            aria-pressed={tab === index}
            className={`${className.ariaHandled} transition-colors`}
            variant={
              tab === index
                ? `${className.infoButton} active:brightness-100`
                : `${className.defaultSmallButtonVariant} active:brightness-100`
            }
            onClick={(): void => {
              const nextTabValue = tabValues[index];
              if (nextTabValue !== tabValue) setTabValue(nextTabValue);
            }}
          >
            {localized(
              mapping.extension
                ? (mapping.extensionDefinition?.title ??
                    dwcaText.dwcaExtension())
                : dwcaText.dwcaCore()
            )}
          </Button.Small>
        ))}
        <Button.Small
          aria-label={localized(
            `${commonText.add()} ${dwcaText.dwcaExtension()}`
          )}
          title={localized(`${commonText.add()} ${dwcaText.dwcaExtension()}`)}
          onClick={(): void => setShowExtensionPicker((shown) => !shown)}
        >
          {icons.plus}
        </Button.Small>
      </div>
      {showExtensionPicker && availableExtensions.length > 0 && (
        <ExtensionDialog
          extensions={availableExtensions}
          queries={
            queries?.records.filter(
              (query) => query.contextTableId === baseTable.tableId
            ) ?? []
          }
          coreRowType={coreRowType}
          onAdd={handleAddExtension}
          onClose={(): void => setShowExtensionPicker(false)}
        />
      )}
      <QueryMapping
        key={tab}
        mapping={active}
        hasMappingsToReset={hasMappingsToReset}
        hasFileNameError={
          hasInvalidMappingFileNames([active]) ||
          duplicateFileNames.has(active.fileName.trim().toLowerCase())
        }
        onCoreChange={handleCoreChange}
        onChange={(next): void => update(replaceItem(mappings, tab, next))}
        onRemove={
          active.extension
            ? (): void => update(mappings.filter((_, index) => index !== tab))
            : undefined
        }
        onTemplate={(template): void => {
          const replacement = getTemplateMapping(template, active, coreRowType);
          if (replacement === undefined) return;
          update([
            ...mappings.slice(0, tab),
            {
              ...replacement,
              coreRowType,
              baseTable,
              query: replacement.query.set('contextTableId', baseTable.tableId),
            },
            ...mappings.slice(tab + 1),
          ]);
        }}
      />
    </div>
  );
}
