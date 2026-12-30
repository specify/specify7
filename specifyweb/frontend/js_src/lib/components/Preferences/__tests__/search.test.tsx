import React from 'react';
import type { LocalizedString } from 'typesafe-i18n';

import { localized } from '../../../utils/types';
import { filterPreferences } from '../search';

const toggle = {
  visible: true,
  requiresReload: false,
  defaultValue: false,
  type: 'java.lang.Boolean',
} as const;
const movement = {
  title: localized('Movement'),
  description: () => localized('Navigate cells'),
  items: [
    ['enter', { ...toggle, title: localized('Press <key>Enter</key>') }],
    [
      'reverse',
      {
        ...toggle,
        title: (): LocalizedString =>
          localized('Press <key>Shift</key>+<key>Tab</key>'),
        description: (
          <span>
            {'Go '}
            <strong>{localized('backwards')}</strong>
          </span>
        ),
      },
    ],
  ],
} as const;
const display = {
  title: localized('Display'),
  items: [['theme', { ...toggle, title: localized('Dark theme') }]],
} as const;
const definitions = [
  [
    'forms',
    {
      title: (): LocalizedString => localized('Forms'),
      subCategories: [
        ['navigation', movement],
        ['appearance', display],
      ],
    },
  ],
  [
    'general',
    { title: localized('General'), subCategories: [['ui', display]] },
  ],
] as const;

test('blank searches preserve the original definitions', () => {
  expect(filterPreferences(definitions, '  \t ')).toBe(definitions);
});

test('group matches keep all matching items in their original order', () => {
  const result = filterPreferences(definitions, 'cells');
  expect(result).toHaveLength(1);
  expect(result[0][1].subCategories).toEqual([['navigation', movement]]);
  expect(filterPreferences(definitions, 'display')).toEqual([
    [
      'forms',
      { ...definitions[0][1], subCategories: [['appearance', display]] },
    ],
    definitions[1],
  ]);
});

test('terms match across localized groups, formatted keys and JSX text', () => {
  const result = filterPreferences(
    definitions,
    '  Backwards   FORMS shift+tab  move '
  );
  expect(result[0][1].subCategories[0][1].items).toEqual([movement.items[1]]);
  expect(result[0][1].subCategories[0][1].items[0]).toBe(movement.items[1]);
  expect(movement.items).toHaveLength(2);
});

test('terms cannot match different items, internal ids or markup', () => {
  expect(filterPreferences(definitions, 'enter shift')).toEqual([]);
  expect(filterPreferences(definitions, 'reverse')).toEqual([]);
  expect(filterPreferences(definitions, 'key')).toEqual([]);
});
