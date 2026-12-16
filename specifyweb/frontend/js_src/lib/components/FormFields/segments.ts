import type { Parser } from '../../utils/parser/definitions';
import type { RA } from '../../utils/types';
import { replaceItem } from '../../utils/utils';

export type Formats = NonNullable<Parser['fieldFormats']>;
export type Format = Formats[number];

export function join(format: Format, values: RA<string>): string {
  return format.literals
    .map((text, index) => text + (values[index] ?? ''))
    .join('');
}

export function resolveSegments(formats: Formats, value: string) {
  for (const format of formats) {
    const values = format.split(value);
    if (values !== undefined) return { format, values };
  }
  return undefined;
}

export type SegmentEdit = {
  readonly format: Format;
  readonly values: RA<string>;
  readonly preview?: { readonly index: number; readonly zeros: string };
};

export function editSegment(
  compatible: Formats,
  { format, values }: SegmentEdit,
  index: number,
  text: string,
  required = false,
  maxLength = Infinity
): SegmentEdit {
  const updated = replaceItem(values, index, text);
  const sequence = format.automatic
    ? format
    : compatible.find((other) => other.automatic);
  const slot = sequence?.slots[index];
  if (
    text === '' &&
    (required || updated.some(Boolean)) &&
    sequence &&
    (slot?.type === 'numeric' || slot?.type === 'regex') &&
    slot.canAutonumber()
  )
    return {
      format: sequence,
      values: replaceItem(values, index, slot.placeholder),
    };

  const draft = { format, values: updated };
  if (!/^[0-9]+$/u.test(text)) return draft;

  // A shorter exact match wins. Built-in catalog numbers can still need padding.
  const exact = resolveSegments(compatible, join(format, updated));
  if (exact && exact.format.slots[index].canonicalize(text) === text)
    return draft;

  let preview: SegmentEdit | undefined;
  for (const candidate of compatible) {
    const part = candidate.slots[index];
    const number = part.canonicalize(text);
    if (number === text) continue;
    const padded = replaceItem(updated, index, number);
    const full = join(candidate, padded);
    // A single layout can pad before later slots have been entered.
    if (
      full.length > maxLength ||
      (compatible.length > 1 && !candidate.split(full))
    )
      continue;
    if (preview) return draft; // Ambiguous width.
    preview = {
      format: candidate,
      values: padded,
      preview: { index, zeros: number.slice(0, -text.length) },
    };
  }
  return preview ?? draft;
}

// Only branch where fixed tokens differ. A single XML constant can contain
// several tokens, e.g. DEMO-TOL- and DEMO-OLD- share DEMO-.
function tokens(text: string): RA<string> {
  return text.match(/[^\s./:_-]+[\s./:_-]*|[\s./:_-]+/gu) ?? [];
}

export function fixedChoices(
  formats: Formats,
  active: Format,
  position: number
) {
  const samePath = formats.filter(
    (format) =>
      position < format.literals.length &&
      active.literals
        .slice(0, position)
        .every((literal, i) => format.literals[i] === literal)
  );
  const selected = tokens(active.literals[position]);
  const paths = samePath.map((format) => ({
    format,
    path: tokens(format.literals[position] ?? ''),
  }));
  const result = Array.from({ length: selected.length + 1 }, (_, index) => {
    const choices = new Map<string, Format[]>();
    for (const { format, path } of paths) {
      if (!selected.slice(0, index).every((token, i) => path[i] === token))
        continue;
      const token = path[index] ?? '';
      const group = choices.get(token) ?? [];
      group.push(format);
      choices.set(token, group);
    }
    return { text: selected[index] ?? '', choices };
  });

  // Two layouts can share the same fixed text but differ in whether
  // another editable part follows it (e.g. ABC-### and ABC-###AA).
  const sameLiteral = samePath.filter(
    (format) => format.literals[position] === active.literals[position]
  );
  const ending = sameLiteral.filter(
    (format) => format.slots.length === position
  );
  const continuing = sameLiteral.filter(
    (format) => format.slots.length > position
  );
  if (ending.length > 0 && continuing.length > 0)
    result.push({
      text:
        active.slots.length === position
          ? ending[0].label
          : continuing[0].label,
      choices: new Map([
        [ending[0].label, ending],
        [continuing[0].label, continuing],
      ]),
    });
  return result;
}

export function switchSegments(formats: Formats, values: RA<string>) {
  // Preserve complete values (including leading zeros) when changing prefix.
  for (const format of formats) {
    if (
      format.slots.length === values.length &&
      format.split(join(format, values)) !== undefined
    )
      return { format, values };
  }
  const format = formats[0];
  // A different layout can also have editable defaults before the number.
  if (
    format.slots.length !== values.length &&
    format.slots.some((part) => part.canAutonumber())
  ) {
    const defaults = format.split(format.label);
    if (defaults)
      return {
        format,
        values: defaults.map((text, index) =>
          !format.automatic && format.slots[index].canAutonumber() ? '' : text
        ),
      };
  }
  return {
    format,
    values: format.slots.map((part, index) => {
      const old = values[index] ?? '';
      // eslint-disable-next-line require-unicode-regexp
      if (new RegExp(`^(?:${part.regex})$`).test(old)) return old;
      return format.automatic && part.canAutonumber() ? part.defaultValue : '';
    }),
  };
}
