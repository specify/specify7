/**
 * Form conditions can contain Yes/No labels saved in a different language.
 * Recognize them regardless of the current UI language so switching languages
 * doesn't change which panels appear. Return undefined for unrecognized input
 * so an invalid condition can't accidentally match false.
 *
 * Keep these aliases in sync with parse_boolean in backend/workbench/upload/parse.py.
 */
const trueValues = [
  '1',
  'true',
  'yes',
  'sí',
  'oui',
  'да',
  'так',
  'ja',
  'sim',
  'da',
];
const falseValues = [
  '0',
  'false',
  'no',
  'нет',
  'non',
  'ні',
  'nein',
  'não',
  'ne',
  'nei',
];

const booleanValues = [...trueValues, ...falseValues];

export const booleanPattern = new RegExp(
  `^(?:${booleanValues.join('|')}|nan|null|undefined)$`,
  'iu'
);

export function parseBooleanString(value: string): boolean | undefined {
  const normalizedValue = value.trim().toLowerCase();
  if (trueValues.includes(normalizedValue)) return true;
  if (falseValues.includes(normalizedValue)) return false;
  return undefined;
}
