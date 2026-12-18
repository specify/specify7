import { formsText } from '../../localization/forms';
import type { AnySchema } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import type { LiteralField, Relationship } from '../DataModel/specifyField';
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

export function renumberingMessages(
  resource: Resource,
  only?: LiteralField | Relationship
) {
  const fields = editedNumbers.get(resource);
  if (!fields) return [];
  const changes = [];
  for (const [field, { original, formats }] of fields) {
    if (only && field !== only) continue;
    const value = resource.get(field.name);
    if (!original || typeof value !== 'string' || value === original) continue;
    const match = resolveSegments(formats, value);
    if (
      match?.format.slots.some(
        (part, index) =>
          part.canAutonumber() && match.values[index] === part.placeholder
      )
    )
      changes.push(
        formsText.confirmRenumberingDescription({
          field: field.label,
          original,
          format: value,
        })
      );
  }
  return changes;
}
