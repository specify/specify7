import { commonText } from '../../../localization/common';
import { queryText } from '../../../localization/query';
import type { LocalizationDictionary } from '../../../localization/utils';
import { rawDictionary } from '../../../localization/utils';
import { languages } from '../../../localization/utils/config';
import { booleanPattern, parseBooleanString } from '../boolean';
import booleanAliases from '../booleanAliases.json';

// Read every translation, bypassing the current language's resolver.
const translations = (dictionary: object): LocalizationDictionary =>
  Object.getOwnPropertyDescriptor(dictionary, rawDictionary)?.value;

const query = translations(queryText);
const common = translations(commonText);
const labels = [
  [query.true, true],
  [query.yes, true],
  [query.false, false],
  [common.no, false],
] as const;

const cases = labels.flatMap(([entry, expected]) =>
  languages.flatMap((language) => {
    const label = entry[language];
    return label === undefined ? [] : [{ language, label, expected }];
  })
);

test.each(cases)(
  'recognizes "$label" ($language) as $expected',
  ({ label, expected }) => {
    expect(parseBooleanString(label)).toBe(expected);
    expect(booleanPattern.test(label.trim())).toBe(true);
  }
);

test('no translation means both true and false across languages', () => {
  const names = (value: boolean) =>
    cases
      .filter(({ expected }) => expected === value)
      .map(({ label }) => label.trim().toLowerCase());
  const positive = new Set(names(true));
  expect(names(false).filter((name) => positive.has(name))).toEqual([]);
});

test.each(Object.entries(booleanAliases))(
  'accepts alias "%s" regardless of case and surrounding whitespace',
  (alias, expected) => {
    expect(parseBooleanString(` ${alias.toUpperCase()} `)).toBe(expected);
  }
);

test('unknown input stays distinct from false', () => {
  expect(parseBooleanString('unknown')).toBeUndefined();
  expect(parseBooleanString('0')).toBe(false);
  expect(parseBooleanString('1')).toBe(true);
});
