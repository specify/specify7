import { isRelationshipCollection } from '../DataModel/collectionApi';
import type { AnySchema } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import type { LiteralField } from '../DataModel/specifyField';
import type { Formats } from './segments';
import { resolveSegments } from './segments';

type Resource = SpecifyResource<AnySchema>;
const editedNumbers = new WeakMap<
  Resource,
  Map<LiteralField, { readonly original: string; readonly formats: Formats }>
>();

// Retain the saved value across keystrokes, layout changes and subform navigation.
export function rememberNumber(
  resource: Resource,
  field: LiteralField,
  formats: Formats
): void {
  if (resource.isNew()) return;
  let fields = editedNumbers.get(resource);
  if (fields === undefined) {
    fields = new Map();
    editedNumbers.set(resource, fields);
    resource.once('sync', () => editedNumbers.delete(resource));
  }
  const original =
    fields.get(field)?.original ?? String(resource.get(field.name) ?? '');
  fields.set(field, { original, formats });
}

export function numberReplacements(root: Resource) {
  const resources = new Set([root]);
  // A parent save can submit changes made on other pages of a subform.
  for (const resource of resources)
    for (const related of Object.values({
      ...resource.dependentResources,
      ...resource.independentResources,
    })) {
      if (isRelationshipCollection(related))
        related.models.forEach((child) => resources.add(child));
      else if (related) resources.add(related);
    }
  return Array.from(resources).flatMap((resource) =>
    Array.from(editedNumbers.get(resource) ?? []).flatMap(
      ([field, { original, formats }]) => {
        const value = resource.get(field.name);
        if (!original || typeof value !== 'string' || value === original)
          return [];
        const match = resolveSegments(formats, value);
        return match?.format.slots.some(
          (part, index) =>
            part.canAutonumber() && match.values[index] === part.placeholder
        )
          ? [{ field, original, value }]
          : [];
      }
    )
  );
}
