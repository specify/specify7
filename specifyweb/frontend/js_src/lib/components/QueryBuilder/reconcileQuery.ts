import _ from 'underscore';

import type { IR, RA } from '../../utils/types';
import { group } from '../../utils/utils';
import type { SerializedResource } from '../DataModel/helperTypes';
import { getTableById } from '../DataModel/tables';
import type { SpQuery, SpQueryField } from '../DataModel/types';
import { QueryFieldSpec } from './fieldSpec';
import {
  parseQueryFields,
  queryFieldFormatType,
  unParseQueryFields,
} from './helpers';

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
  'position',
]);

function fieldGroupFormat(
  field: SerializedResource<SpQueryField>
): string | undefined {
  const spec = QueryFieldSpec.fromStringId(
    field.stringId,
    field.isRelFld ?? false
  );
  return queryFieldFormatType(spec.toMappingPath(), spec.baseTable.name) ===
    undefined
    ? undefined
    : (field.formatName ?? '');
}

function fieldGroupKey(field: SerializedResource<SpQueryField>): string {
  const format = fieldGroupFormat(field);
  return `${field.stringId}${format === undefined ? '' : `:${format}`}`;
}

function sameFieldGroup(
  left: SerializedResource<SpQueryField>,
  right: SerializedResource<SpQueryField>
): boolean {
  return (
    left.stringId.toLowerCase() === right.stringId.toLowerCase() &&
    fieldGroupFormat(left) === fieldGroupFormat(right)
  );
}

/** Keep server field properties that the builder does not expose as controls. */
export function completeQueryFields(
  query: Definition,
  fields: RA<SerializedResource<SpQueryField>>
): RA<SerializedResource<SpQueryField>> {
  const remaining = [...query.fields];
  const reservedIds = new Set(
    fields.map(({ id }) => id).filter((id) => id > 0)
  );
  return fields.map((field) => {
    const index =
      field.id > 0
        ? remaining.findIndex((saved) => saved.id === field.id)
        : remaining.findIndex(
            (saved) =>
              !reservedIds.has(saved.id) && sameFieldGroup(saved, field)
          );
    const saved = index < 0 ? undefined : remaining.splice(index, 1)[0];
    return {
      ...(field.id > 0
        ? saved
        : _.omit(saved ?? {}, ...resourceMetadata, 'query')),
      ...field,
    };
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
  const normalizedBaseline = normalize(baseline, identities);
  const normalizedLocal = normalize(local, identities);
  const base = normalizedBaseline.definition;
  const ours = normalizedLocal.definition;
  const normalizedServer = normalize(server, identities);
  const theirs = normalizedServer.definition;
  const baselineGroupsById = new Map(
    base.fields.flatMap((field) => {
      const id = identities.get(field);
      return id === undefined ? [] : [[id, fieldGroupKey(field)] as const];
    })
  );
  const byPath = (query: Definition) =>
    new Map(
      group(
        query.fields.map((field) => [
          baselineGroupsById.get(identities.get(field) ?? -1) ??
            fieldGroupKey(field),
          field,
        ])
      )
    );
  const [baseFields, localFields, serverFields] = [base, ours, theirs].map(
    byPath
  );
  const mergedGroups = new Map(
    [
      ...new Set([
        ...baseFields.keys(),
        ...localFields.keys(),
        ...serverFields.keys(),
      ]),
    ]
      .map((key) => {
        const before = baseFields.get(key);
        const local = localFields.get(key);
        const remote = serverFields.get(key);
        const path = `fields.${key}`;
        // OR filters share a path and must be resolved together.
        if (
          before?.length === 1 &&
          local?.length === 1 &&
          remote?.length === 1
        ) {
          const merged = mergeProperties(
            before[0],
            local[0],
            remote[0],
            `${path}.`
          );
          const id = identities.get(remote[0]);
          if (id !== undefined) identities.set(merged, id);
          return [key, [merged]] as const;
        }
        return [key, choose(before, local, remote, path) ?? []] as const;
      })
      .filter(([, fields]) => fields.length > 0)
  );

  const keys = [...mergedGroups.keys()];
  const orders = [baseFields, localFields, serverFields].map((groups) =>
    [...groups.keys()].filter((key) => mergedGroups.has(key))
  );
  const [baseOrder, localOrder, serverOrder] = orders;
  const graphKeys = keys.filter(
    (key) =>
      baseFields.has(key) || (localFields.has(key) && serverFields.has(key))
  );
  const graphKeySet = new Set(graphKeys);
  const edges = new Map(graphKeys.map((key) => [key, new Set<string>()]));
  const incoming = new Map(graphKeys.map((key) => [key, 0]));
  const positions = orders.map(
    (order) => new Map(order.map((key, index) => [key, index]))
  );
  const relation = (
    order: ReadonlyMap<string, number>,
    left: string,
    right: string
  ) => {
    const leftIndex = order.get(left);
    const rightIndex = order.get(right);
    return leftIndex === undefined || rightIndex === undefined
      ? undefined
      : leftIndex < rightIndex;
  };
  // Merge relative group order; shifts caused by insertions are not moves.
  graphKeys.forEach((left, index) => {
    graphKeys.slice(index + 1).forEach((right) => {
      const [before, local, remote] = positions.map((order) =>
        relation(order, left, right)
      );
      const addEdge = (leftFirst: boolean): void => {
        const from = leftFirst ? left : right;
        const to = leftFirst ? right : left;
        if (!edges.get(from)!.has(to)) {
          edges.get(from)!.add(to);
          incoming.set(to, incoming.get(to)! + 1);
        }
      };
      if (
        before === undefined &&
        local !== undefined &&
        remote !== undefined &&
        local !== remote
      ) {
        addEdge(local);
        addEdge(remote);
      } else {
        const merged =
          local === undefined
            ? (remote ?? before)
            : remote === undefined
              ? local
              : local === before
                ? remote
                : local;
        if (merged !== undefined) addEdge(merged);
      }
    });
  });
  const priority = [
    ...new Set([...serverOrder, ...localOrder, ...baseOrder, ...keys]),
  ];
  const remainingKeys = new Set(graphKeys);
  const orderedKeys: string[] = [];
  while (remainingKeys.size > 0) {
    const next = priority.find(
      (key) => remainingKeys.has(key) && incoming.get(key) === 0
    );
    if (next === undefined) break;
    orderedKeys.push(next);
    remainingKeys.delete(next);
    edges
      .get(next)!
      .forEach((key) => incoming.set(key, incoming.get(key)! - 1));
  }
  const orderChoice = resolutions['fields.order'];
  if (remainingKeys.size > 0 && orderChoice !== undefined) {
    const preferred = orderChoice === 'server' ? serverOrder : localOrder;
    const fallback = orderChoice === 'server' ? localOrder : serverOrder;
    const preferredOrder = [
      ...new Set([...preferred, ...fallback, ...baseOrder, ...graphKeys]),
    ];
    const preferredPosition = new Map(
      preferredOrder.map((key, index) => [key, index])
    );
    const hasPath = (start: string, target: string): boolean => {
      const visited = new Set<string>();
      const pending = [start];
      while (pending.length > 0) {
        const current = pending.pop()!;
        if (current === target) return true;
        if (visited.has(current)) continue;
        visited.add(current);
        pending.push(...edges.get(current)!);
      }
      return false;
    };
    // A chosen side resolves only order constraints that participate in a
    // cycle. Independent moves on the other side remain in the merged order.
    for (const from of graphKeys) {
      for (const to of [...edges.get(from)!]) {
        if (
          preferredPosition.get(from)! > preferredPosition.get(to)! &&
          hasPath(to, from)
        )
          edges.get(from)!.delete(to);
      }
    }
    incoming.forEach((_value, key) => incoming.set(key, 0));
    for (const from of graphKeys)
      for (const to of edges.get(from)!)
        incoming.set(to, incoming.get(to)! + 1);
    remainingKeys.clear();
    graphKeys.forEach((key) => remainingKeys.add(key));
    orderedKeys.splice(0);
    while (remainingKeys.size > 0) {
      const next = preferredOrder.find(
        (key) => remainingKeys.has(key) && incoming.get(key) === 0
      );
      if (next === undefined) break;
      orderedKeys.push(next);
      remainingKeys.delete(next);
      edges
        .get(next)!
        .forEach((key) => incoming.set(key, incoming.get(key)! - 1));
    }
  }
  if (remainingKeys.size > 0) {
    if (orderChoice === undefined)
      conflicts.push({
        path: 'fields.order',
        local: localOrder,
        server: serverOrder,
      });
    const preferred = orderChoice === 'server' ? serverOrder : localOrder;
    const fallback = orderChoice === 'server' ? localOrder : serverOrder;
    orderedKeys.splice(
      0,
      orderedKeys.length,
      ...[
        ...new Set([...preferred, ...fallback, ...baseOrder, ...graphKeys]),
      ].filter((key) => graphKeySet.has(key))
    );
  }
  for (const order of [serverOrder, localOrder, keys]) {
    let lastInserted: string | undefined;
    order.forEach((key, index) => {
      if (orderedKeys.includes(key)) return;
      const previous = order
        .slice(0, index)
        .reverse()
        .find((item) => orderedKeys.includes(item));
      const next = order
        .slice(index + 1)
        .find((item) => orderedKeys.includes(item));
      const insertAt =
        previous !== undefined
          ? orderedKeys.indexOf(previous) + 1
          : next !== undefined
            ? orderedKeys.indexOf(next)
            : orderedKeys.length;
      // Reordered anchors must not reverse groups inserted from the same side.
      const afterLastInserted =
        lastInserted === undefined ? 0 : orderedKeys.indexOf(lastInserted) + 1;
      orderedKeys.splice(Math.max(insertAt, afterLastInserted), 0, key);
      lastInserted = key;
    });
  }
  if (!_.isEqual(orderedKeys, serverOrder)) retainsLocalChanges = true;
  const fields = orderedKeys.flatMap((key, position) =>
    mergedGroups.get(key)!.map((field) => ({ field, position }))
  );

  const remaining = [...normalizedServer.fieldsWithMetadata];
  const baselineIds = new Set(
    normalizedBaseline.fieldsWithMetadata
      .map(({ id }) => id)
      .filter((id) => id > 0)
  );
  const localIds = new Set(
    normalizedLocal.fieldsWithMetadata
      .map(({ id }) => id)
      .filter((id) => id > 0)
  );
  const deletedIds = new Set(
    [...baselineIds].filter((id) => !localIds.has(id))
  );
  // Reserve identity matches before falling back to path for new fields.
  const matched = fields.map(({ field }) => {
    const id = identities.get(field);
    const index =
      id === undefined ? -1 : remaining.findIndex((saved) => saved.id === id);
    return index < 0 ? undefined : remaining.splice(index, 1)[0];
  });
  const completedFields = fields.map(({ field, position }, index) => {
    const fallbackIndex =
      matched[index] === undefined && identities.get(field) === undefined
        ? remaining.findIndex(
            (saved) => !deletedIds.has(saved.id) && sameFieldGroup(saved, field)
          )
        : -1;
    const saved =
      matched[index] ??
      (fallbackIndex < 0 ? undefined : remaining.splice(fallbackIndex, 1)[0]);
    return { ...saved, ...field, position };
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
