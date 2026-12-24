import { f } from '../../utils/functools';
import type { RA } from '../../utils/types';
import type { SpecifyTable } from '../DataModel/specifyTable';

const memberLimit = 30;

export type SchemaMatch = {
  readonly table: SpecifyTable;
  readonly id: string;
  readonly label: string;
  readonly caption: string;
};

type IndexedItem = SchemaMatch & {
  readonly names: RA<string>;
  readonly parent: string;
};

type Results = {
  readonly tables: RA<SchemaMatch>;
  readonly fields: RA<SchemaMatch>;
  readonly relationships: RA<SchemaMatch>;
  readonly truncated: boolean;
};

const normalize = (value: string): string =>
  value.trim().toLowerCase().replaceAll(/\s+/gu, ' ');

/**
 * A table name can qualify a member search without returning every member
 * of the table. Rank the exact member name first even with a qualifier.
 */
function ranked(items: RA<IndexedItem>, terms: RA<string>): RA<SchemaMatch> {
  return items
    .flatMap((item) => {
      const matched = terms.filter((term) =>
        item.names.some((name) => name.includes(term))
      );
      if (
        matched.length === 0 ||
        !terms.every(
          (term) => matched.includes(term) || item.parent.includes(term)
        )
      )
        return [];
      const keyword = matched.join(' ');
      const rank = item.names.includes(keyword)
        ? 0
        : item.names.some((name) => name.startsWith(keyword))
          ? 1
          : 2;
      return [{ item, rank }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}

export function createSchemaSearch(
  tables: RA<SpecifyTable>
): (query: string) => Results {
  const directory = tables.map((table) => ({
    table,
    id: table.name.toLowerCase(),
    label: table.name,
    caption: table.label,
    names: [normalize(table.name), normalize(table.label)],
    parent: '',
  }));
  const index = (section: 'fields' | 'relationships'): RA<IndexedItem> =>
    directory.flatMap(({ table, id, names }) => {
      const fields =
        section === 'fields' ? table.literalFields : table.relationships;
      return fields.map((field) => {
        const related = field.isRelationship ? field.relatedTable : undefined;
        return {
          table,
          id: `${id}/${section}/${field.name}`,
          label: field.name,
          caption: [
            related ? `${table.name} → ${related.name}` : table.name,
            field.name === field.label ? undefined : field.label,
          ]
            .filter(Boolean)
            .join(' · '),
          names: [
            field.name,
            field.label,
            field.databaseColumn ?? '',
            related?.name ?? '',
            related?.label ?? '',
          ].map(normalize),
          parent: names.join(' '),
        };
      });
    });
  const fields = f.store(() => index('fields'));
  const relationships = f.store(() => index('relationships'));

  return (value): Results => {
    const query = normalize(value);
    if (query === '' || /^#?\d+$/u.test(query))
      return {
        tables:
          query === ''
            ? directory
            : directory.filter(
                ({ table }) => String(table.tableId) === query.replace('#', '')
              ),
        fields: [],
        relationships: [],
        truncated: false,
      };
    const terms = query.split(' ');
    const matchingFields = ranked(fields(), terms);
    const matchingRelationships = ranked(relationships(), terms);
    return {
      tables: ranked(directory, terms),
      fields: matchingFields.slice(0, memberLimit),
      relationships: matchingRelationships.slice(0, memberLimit),
      truncated:
        matchingFields.length > memberLimit ||
        matchingRelationships.length > memberLimit,
    };
  };
}
