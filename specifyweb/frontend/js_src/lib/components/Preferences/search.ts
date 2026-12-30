import React from 'react';

import type { RA } from '../../utils/types';
import type { VisiblePreferenceCategory } from './index';
import type { PreferenceItem } from './types';

function labelText(label: React.ReactNode | (() => string)): string {
  if (typeof label === 'function') return label();
  if (typeof label === 'string') return label;
  return React.Children.toArray(label)
    .map((child) =>
      React.isValidElement<{ readonly children?: React.ReactNode }>(child)
        ? labelText(child.props.children)
        : String(child)
    )
    .join('');
}

const searchText = ({
  title,
  description,
}: Pick<PreferenceItem<unknown>, 'description' | 'title'>): string =>
  `${labelText(title)} ${labelText(description)}`
    .replaceAll(/<\/?key>/gu, '')
    .toLowerCase();

/** Each term must match the preference or one of its parent groups. */
export function filterPreferences(
  definitions: RA<VisiblePreferenceCategory>,
  query: string
): RA<VisiblePreferenceCategory> {
  if (query.trim() === '') return definitions;
  const terms = query.trim().toLowerCase().split(/\s+/u);

  return definitions.flatMap(([categoryKey, category]) => {
    const categoryText = searchText(category);
    const subCategories = category.subCategories.flatMap(([key, group]) => {
      const groupText = `${categoryText} ${searchText(group)}`;
      const items = group.items.filter(([, item]) => {
        const text = `${groupText} ${searchText(item)}`;
        return terms.every((term) => text.includes(term));
      });
      return items.length === 0 ? [] : [[key, { ...group, items }] as const];
    });
    return subCategories.length === 0
      ? []
      : [[categoryKey, { ...category, subCategories }] as const];
  });
}
