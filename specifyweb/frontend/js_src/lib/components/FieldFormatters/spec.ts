import type { LocalizedString } from 'typesafe-i18n';

import { f } from '../../utils/functools';
import type { RA } from '../../utils/types';
import { localized } from '../../utils/types';
import type { LiteralField } from '../DataModel/specifyField';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { getTable } from '../DataModel/tables';
import type { SpecToJson } from '../Syncer';
import { pipe, syncer } from '../Syncer';
import { syncers } from '../Syncer/syncers';
import { createXmlSpec } from '../Syncer/xmlUtils';
import { fieldFormatterTypeMapper } from '.';

export const fieldFormattersSpec = f.store(() =>
  createXmlSpec({
    fieldFormatters: pipe(
      syncers.xmlChildren('format'),
      syncers.map(
        pipe(
          syncers.object(formatterSpec()),
          syncer(
            ({ javaClass, rawAutoNumber, ...formatter }) => ({
              ...formatter,
              table: getTable(javaClass ?? ''),
              raw: {
                javaClass,
                legacyAutoNumber: rawAutoNumber,
              },
            }),
            ({
              table,
              raw: { javaClass, legacyAutoNumber },
              ...formatter
            }) => ({
              ...formatter,
              // "javaClass" is not always a database table
              javaClass:
                localized(table?.longName) ??
                (getTable(javaClass ?? '') === undefined
                  ? javaClass
                  : undefined),
              rawAutoNumber: formatter.parts.some(isAutoNumbering)
                ? (legacyAutoNumber ??
                  inferLegacyAutoNumber(table, formatter.parts))
                : undefined,
            })
          ),
          syncer(
            ({ rawField, ...formatter }) => ({
              ...formatter,
              field: parseField(formatter.table, rawField),
            }),
            ({ field, ...formatter }) => ({
              ...formatter,
              rawField: localized(field?.name),
            })
          )
        )
      )
    ),
  })
);

/**
 * Specify 6 hardcoded special autonumbering behavior for a few tables.
 * Accession table has special auto numbering, and collection object has
 * two. Doing a best effort match of intended semantics for backwards
 * compatibility.
 */
function inferLegacyAutoNumber(
  table: SpecifyTable | undefined,
  fields: RA<{
    readonly type: keyof typeof fieldFormatterTypeMapper | undefined;
  }>
): string {
  if (table?.name === 'Accession')
    return 'edu.ku.brc.specify.dbsupport.AccessionAutoNumberAlphaNum';
  else if (table?.name === 'CollectionObject') {
    const isNumericOnly = fields.every((field) => field.type === 'numeric');
    return isNumericOnly
      ? 'edu.ku.brc.specify.dbsupport.CollectionAutoNumber'
      : 'edu.ku.brc.specify.dbsupport.CollectionAutoNumberAlphaNum';
  } else return 'edu.ku.brc.af.core.db.AutoNumberGeneric';
}

const isAutoNumbering = (part: {
  readonly autoIncrement: boolean;
  readonly byYear: boolean;
}): boolean => part.autoIncrement || part.byYear;

export type FieldFormatter = SpecToJson<
  ReturnType<typeof fieldFormattersSpec>
>['fieldFormatters'][number];

export type FieldFormatterPart = FieldFormatter['parts'][number];

const formatParts = () =>
  pipe(
    syncers.xmlChildren('field'),
    syncers.map(
      pipe(
        syncers.object(partSpec()),
        syncer(normalizeFieldFormatterPart, (part) => ({
          ...part,
          placeholder:
            part.type === 'regex'
              ? localized(normalizeRegexString(part.placeholder))
              : part.placeholder,
        }))
      )
    )
  );

const formatterSpec = f.store(() =>
  createXmlSpec({
    isSystem: pipe(
      syncers.xmlAttribute('system', 'required'),
      syncers.maybe(syncers.toBoolean),
      syncers.fallback(false)
    ),
    name: pipe(
      syncers.xmlAttribute('name', 'required'),
      syncers.default(localized(''))
    ),
    title: syncers.xmlAttribute('title', 'empty'),
    // Some special formatters don't have a class name
    javaClass: syncers.xmlAttribute('class', 'skip'),
    rawField: syncers.xmlAttribute('fieldName', 'skip'),
    isDefault: pipe(
      syncers.xmlAttribute('default', 'skip'),
      syncers.maybe(syncers.toBoolean),
      syncers.default<boolean>(false)
    ),
    // Used only in special meta-formatters - we don't display these in the UI
    legacyType: syncers.xmlAttribute('type', 'skip'),
    legacyPartialDate: syncers.xmlAttribute('partialDate', 'skip'),
    rawAutoNumber: pipe(
      syncers.xmlChild('autonumber', 'optional'),
      syncers.maybe(syncers.xmlContent)
    ),
    external: pipe(
      syncers.xmlChild('external', 'optional'),
      syncers.maybe(syncers.xmlContent)
    ),
    alternatives: pipe(
      syncers.xmlChildren('alternative'),
      syncers.map(syncers.object(createXmlSpec({ parts: formatParts() })))
    ),
    parts: formatParts(),
  })
);

export function normalizeFieldFormatterPart(
  part: SpecToJson<ReturnType<typeof partSpec>>
): SpecToJson<ReturnType<typeof partSpec>> {
  const placeholder =
    part.type === 'regex'
      ? localized(trimRegexString(part.placeholder))
      : part.type === 'year'
        ? fieldFormatterTypeMapper.year.placeholder
        : part.type === 'numeric'
          ? fieldFormatterTypeMapper.numeric.buildPlaceholder(part.size)
          : part.placeholder;
  const mask =
    part.type === 'regex' && part.autoIncrement
      ? regexSequenceMask(placeholder)
      : undefined;
  const size = fieldFormatterTypesWithForcedSize.has(part.type as 'constant')
    ? placeholder.length
    : part.size;
  // A saved part can retain a regex example after switching types.
  return {
    ...part,
    placeholder,
    size: mask?.length ?? size,
    autoIncrement:
      part.type === 'regex' ? mask !== undefined : part.autoIncrement,
    regexPlaceholder: part.type === 'regex' ? part.regexPlaceholder : undefined,
  };
}

export const fieldFormatterTypesWithForcedSize = new Set([
  'constant',
  'separator',
  'year',
] as const);

/**
 * Specify 6 expects the regex pattern to start with "^" and end with "$"
 * because it parses each field part individually.
 * (Though currently, there's a bug in Specify 6 where it only parses the first
 * regex part of the field formatter)
 * In Specify 7, we construct a combined regex that parses all field parts at
 * once.
 * Thus we do not want the "^" and "$" to be part of the pattern as far as
 * Specify 7 front-end is concerned, but we want it to be part of the pattern
 * in the .xml to work with Specify 6.
 */
export function trimRegexString(regexString: string): string {
  let pattern = regexString;
  /**
   * We should generally never receive forward slashes from Specify 6, as Java
   * just uses normal strings for regular expressions.
   * We're matching Javascript/Perl/PHP, etc. style regular expressions here in
   * the case the user pastes an expression containing these special characters
   *
   * Also, the initial release of the visual field format editor in v7.12.0
   * added regular expressions in literal Javascript style format, which
   * Specify 6 would interpret as a literal / character.
   * In the case the user still has the forward slashes, they will now be
   * removed.
   * See https://github.com/specify/specify7/pull/8152
   * BUG: If the user expects to use a regular expression that starts with a
   * literal "/" and ends with a literal "/", they will be implictly removed
   * from the expression
   * */
  /**
   * Ugh, this isn't a great way to determine the user received the regex in a
   * Javascript style (generally contained in forward slashes), but it might be
   * good enough for nearly all cases
   */
  if (pattern.length >= 2 && pattern.startsWith('/') && pattern.endsWith('/'))
    pattern = pattern.slice(1, -1);
  // Finally, trim start and end tags so Specify 7 can smush the regular
  // expression with the expressions of other parts in the field format if
  // needed
  if (pattern.startsWith('^')) pattern = pattern.slice(1);
  if (pattern.endsWith('$')) pattern = pattern.slice(0, -1);
  return pattern;
}

// Keep in sync with RegexSequenceField in uiformatters.py.
export function regexSequenceMask(
  pattern: string
): LocalizedString | undefined {
  const match = /^([A-Za-z0-9 _-]*)(?:\[0-9\]|\\d)\{([1-9][0-9]{0,2})\}$/u.exec(
    trimRegexString(pattern)
  );
  return match ? localized(match[1] + '#'.repeat(Number(match[2]))) : undefined;
}

function normalizeRegexString(regexString: string): string {
  const pattern: string = trimRegexString(regexString);
  return `^${pattern}$`;
}

const partSpec = f.store(() =>
  createXmlSpec({
    type: pipe(
      syncers.xmlAttribute('type', 'required'),
      syncers.fallback(localized('alphanumeric')),
      syncers.enum(Object.keys(fieldFormatterTypeMapper))
    ),
    size: pipe(
      syncers.xmlAttribute('size', 'skip'),
      syncers.maybe(syncers.toDecimal)
    ),
    /*
     * For most parts, this is a human-friendly placeholder like ### or ABC.
     * For regex parts, this contains the actual regular expression
     */
    placeholder: pipe(
      syncers.xmlAttribute('value', 'skip', false),
      syncers.default(localized(''))
    ),
    /*
     * Since regular expressions are less readable, this part is specifically
     * for providing human-readable description of a regular expression
     */
    regexPlaceholder: syncers.xmlAttribute('pattern', 'skip', false),
    byYear: pipe(
      syncers.xmlAttribute('byYear', 'skip'),
      syncers.maybe(syncers.toBoolean),
      syncers.default<boolean>(false)
    ),
    autoIncrement: pipe(
      syncers.xmlAttribute('inc', 'skip'),
      syncers.maybe(syncers.toBoolean),
      syncers.default<boolean>(false)
    ),
  })
);

function parseField(
  table: SpecifyTable | undefined,
  name: string | undefined
): LiteralField | undefined {
  if (name?.includes('.') === true) {
    console.error('Only direct fields are allowed');
    return undefined;
  }
  const field = table?.getField(name ?? '');
  if (field?.isRelationship === true) {
    console.error('Relationship fields are not allowed');
    return undefined;
  } else return field;
}

export const exportsForTests = { trimRegexString, normalizeRegexString };
