import _ from 'underscore';

import type { IR, RA } from '../../utils/types';
import { group } from '../../utils/utils';
import type { SerializedResource } from '../DataModel/helperTypes';
import { getTableById } from '../DataModel/tables';
import type { SpQuery, SpQueryField } from '../DataModel/types';
import { parseQueryFields, unParseQueryFields } from './helpers';

type Definition = SerializedResource<SpQuery>;
const resourceMetadata = [
  'id',
  'resource_uri',
  'version',
  'timestampCreated',
  'timestampModified',
  'createdByAgent',
  'modifiedByAgent',
] as const;
const fieldMetadata = new Set<string>([
  ...resourceMetadata,
  'query',
  'mappings',
]);

/** Keep server field properties that the builder does not expose as controls. */
export function completeQueryFields(
  query: Definition,
  fields: RA<SerializedResource<SpQueryField>>
): RA<SerializedResource<SpQueryField>> {
  const remaining = [...query.fields];
  return fields.map((field) => {
    const index =
      field.id > 0
        ? remaining.findIndex((saved) => saved.id === field.id)
        : remaining.findIndex(
            (saved) =>
              saved.stringId.toLowerCase() === field.stringId.toLowerCase()
          );
    const saved = index < 0 ? undefined : remaining.splice(index, 1)[0];
    return { ...saved, ...field };
  });
}
export type QueryConflict = {
  readonly path: string;
  readonly local: unknown;
  readonly server: unknown;
};
export type QueryResolutions = IR<'local' | 'server'>;

const queryProperties = (query: Definition) => ({
  ..._.omit(query, 'fields', ...resourceMetadata),
  selectDistinct: query.selectDistinct ?? false,
  searchSynonymy: query.searchSynonymy ?? false,
  smushed: query.smushed ?? false,
});

function normalize(
  query: Definition,
  identities: WeakMap<SerializedResource<SpQueryField>, number>
): {
  readonly definition: Definition;
  readonly fieldsWithMetadata: RA<SerializedResource<SpQueryField>>;
} {
  const parsedFields = unParseQueryFields(
    getTableById(query.contextTableId).name,
    parseQueryFields(query.fields ?? [])
  );
  const fieldsWithMetadata = completeQueryFields(query, parsedFields);
  const fields = fieldsWithMetadata.map((field, index) => {
    // Compare canonical definitions without treating metadata as user edits.
    const normalized = Object.fromEntries(
      Object.entries(field).filter(([key]) => !fieldMetadata.has(key))
    ) as SerializedResource<SpQueryField>;
    const id = parsedFields[index].id;
    if (id > 0) identities.set(normalized, id);
    return normalized;
  });
  return {
    definition: { ...query, ...queryProperties(query), fields },
    fieldsWithMetadata,
  };
}

export const queryPropertiesEqual = (
  left: Definition,
  right: Definition
): boolean => _.isEqual(queryProperties(left), queryProperties(right));

export function reconcileQuery(
  baseline: Definition,
  local: Definition,
  server: Definition,
  resolutions: QueryResolutions = {}
): {
  readonly definition: Definition;
  readonly conflicts: RA<QueryConflict>;
  /** Whether the merged definition differs from the server definition */
  readonly retainsLocalChanges: boolean;
} {
  const conflicts: QueryConflict[] = [];
  let retainsLocalChanges = false;
  function choose<T>(base: T, ours: T, theirs: T, path: string): T {
    if (_.isEqual(ours, base) || _.isEqual(ours, theirs)) return theirs;
    if (_.isEqual(theirs, base)) {
      retainsLocalChanges = true;
      return ours;
    }
    const resolution = resolutions[path];
    if (resolution === 'server') return theirs;
    retainsLocalChanges = true;
    if (resolution === 'local') return ours;
    conflicts.push({ path, local: ours, server: theirs });
    return ours;
  }

  function mergeProperties<T extends IR<unknown>>(
    base: T,
    ours: T,
    theirs: T,
    prefix = ''
  ): T {
    return Object.fromEntries(
      Object.keys(theirs).map((key) => [
        key,
        resourceMetadata.some((name) => name === key)
          ? theirs[key]
          : choose(base[key], ours[key], theirs[key], `${prefix}${key}`),
      ])
    ) as T;
  }

  const identities = new WeakMap<SerializedResource<SpQueryField>, number>();
  const base = normalize(baseline, identities).definition;
  const ours = normalize(local, identities).definition;
  const normalizedServer = normalize(server, identities);
  const theirs = normalizedServer.definition;
  const byPath = (query: Definition) =>
    new Map(group(query.fields.map((field) => [field.stringId, field])));
  const [baseFields, localFields, serverFields] = [base, ours, theirs].map(
    byPath
  );
  const fields = [
    ...new Set([
      ...baseFields.keys(),
      ...localFields.keys(),
      ...serverFields.keys(),
    ]),
  ]
    .flatMap((key) => {
      const before = baseFields.get(key);
      const local = localFields.get(key);
      const remote = serverFields.get(key);
      const path = `fields.${key}`;
      // OR filters share a path and must be resolved together.
      if (before?.length === 1 && local?.length === 1 && remote?.length === 1) {
        const merged = mergeProperties(
          before[0],
          local[0],
          remote[0],
          `${path}.`
        );
        const id = identities.get(remote[0]);
        if (id !== undefined) identities.set(merged, id);
        return [merged];
      }
      return choose(before, local, remote, path) ?? [];
    })
    .sort((left, right) => left.position - right.position);

  const remaining = [...normalizedServer.fieldsWithMetadata];
  // Reserve identity matches before falling back to path for new fields.
  const matched = fields.map((field) => {
    const id = identities.get(field);
    const index =
      id === undefined ? -1 : remaining.findIndex((saved) => saved.id === id);
    return index < 0 ? undefined : remaining.splice(index, 1)[0];
  });
  const completedFields = fields.map((field, index) => {
    const fallbackIndex =
      matched[index] === undefined
        ? remaining.findIndex(
            (saved) =>
              saved.stringId.toLowerCase() === field.stringId.toLowerCase()
          )
        : -1;
    const saved =
      matched[index] ??
      (fallbackIndex < 0 ? undefined : remaining.splice(fallbackIndex, 1)[0]);
    return { ...saved, ...field };
  });

  return {
    definition: {
      ...mergeProperties(
        { ...base, fields: [] },
        { ...ours, fields: [] },
        { ...theirs, fields: [] }
      ),
      fields: completedFields,
    },
    conflicts,
    retainsLocalChanges,
  };
}
