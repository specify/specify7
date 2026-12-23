import React from 'react';

import { formsText } from '../../localization/forms';
import { schemaText } from '../../localization/schema';
import { Input, Select } from '../Atoms/Form';
import { userPreferences } from '../Preferences/userPreferences';
import type { Format, Formats, SegmentEdit } from './segments';
import {
  editSegment,
  fixedChoices,
  join,
  resolveSegments,
  switchSegments,
} from './segments';

type Draft = SegmentEdit & { readonly value: string };

function sameLayout(left: Format, right: Format | undefined): boolean {
  return (
    left.literals.length === right?.literals.length &&
    left.literals.every((part, index) => part === right.literals[index])
  );
}

function equivalentFormat(left: Format, right: Format): boolean {
  return (
    left === right ||
    (left.automatic === right.automatic &&
      left.label === right.label &&
      sameLayout(left, right) &&
      left.slots.every((part, index) => {
        const other = right.slots[index];
        return (
          part.type === other.type &&
          part.size === other.size &&
          part.placeholderOrValueAsRegex === other.placeholderOrValueAsRegex
        );
      }))
  );
}

function currentDraft(
  draft: Draft | undefined,
  formats: Formats,
  value: string
): Draft | undefined {
  if (draft?.value !== value) return undefined;
  const format = formats.find((candidate) =>
    equivalentFormat(draft.format, candidate)
  );
  return format ? { ...draft, format } : undefined;
}

export function SegmentedField({
  formats,
  value,
  id,
  name,
  required,
  maxLength,
  whiteSpaceSensitive,
  validationRef,
  onChange: handleChange,
  fallback,
}: {
  readonly formats: Formats;
  readonly value: string;
  readonly id: string | undefined;
  readonly name: string | undefined;
  readonly required?: boolean;
  readonly maxLength?: number;
  readonly whiteSpaceSensitive?: boolean;
  readonly validationRef: React.RefCallback<HTMLInputElement>;
  readonly onChange: (value: string, reportErrors?: boolean) => void;
  readonly fallback: JSX.Element;
}): JSX.Element {
  // Keep partial edits local to their layout until the full value matches again.
  const [draft, setDraft] = React.useState<Draft>();
  const [textMode, setTextMode] = React.useState(false);
  const [richFormatting] = userPreferences.use(
    'form',
    'ui',
    'richFieldFormatting'
  );
  if (!richFormatting) return fallback;
  if (textMode)
    return (
      <Input.Text
        id={id}
        name={name}
        forwardRef={validationRef}
        autoFocus
        required={required}
        maxLength={maxLength}
        value={value}
        onFocus={(event) => event.currentTarget.select()}
        onValueChange={(text) => handleChange(text, false)}
        onBlur={(event) => {
          const text = event.currentTarget.value;
          handleChange(text);
          // Keep the touched input and its custom validity until it can be segmented.
          if (text === '' || resolveSegments(formats, text)) setTextMode(false);
        }}
      />
    );

  const resolved = resolveSegments(formats, value);
  const pending = currentDraft(draft, formats, value);
  if (!resolved && !pending && value !== '') return fallback;
  // A partial edit can match a different prefix before padding is complete.
  const active =
    pending && !sameLayout(pending.format, resolved?.format)
      ? pending
      : resolved;
  const { format, values } = active ?? {
    format: formats[0],
    values: formats[0].slots.map(() => ''),
  };
  const compatible = formats.filter((other) => sameLayout(other, format));
  // An editable prefix has no fixed token to show in an inline selector.
  const pickLayout =
    compatible.length !== formats.length &&
    formats.some(({ literals }) => literals[0] === '');
  const inlineFormats = pickLayout ? [format] : formats;
  const sequences = compatible.filter((other) => other.automatic);
  const commit = (
    { format, values, preview }: SegmentEdit,
    clear = false
  ): void => {
    const next =
      clear && values.length > 0 && values.every((text) => text === '')
        ? ''
        : join(format, values);
    setDraft({ format, values, preview, value: next });
    handleChange(next, false);
  };
  const requestNumber = (sequence: Format): void =>
    commit({
      format: sequence,
      values: sequence.slots.map((part, index) =>
        part.canAutonumber() ? part.defaultValue : values[index]
      ),
    });
  const fixedStyle =
    'bg-gray-100 dark:bg-neutral-700 text-gray-700 dark:text-gray-100';
  const control = '!rounded-none !shadow-none !ring-0 focus:!ring-2 focus:z-10';
  return (
    <div
      className={`segmented-field [container-type:inline-size] ${pickLayout ? '' : 'flex-wrap min-w-0'} flex items-stretch overflow-hidden rounded border border-gray-400 bg-[color:var(--field-background)] shadow-sm focus-within:border-brand-400 dark:border-neutral-600`}
      // Size the current template, including the picker and each input's padding.
      style={
        pickLayout
          ? {
              width: `calc(${Math.min(24, format.label.length)}ch + ${1.5 + format.slots.length}rem)`,
            }
          : undefined
      }
      role="group"
      aria-label={schemaText.fieldFormat()}
      onDoubleClick={() => setTextMode(true)}
      onPaste={(event) => {
        const text = event.clipboardData.getData('text/plain');
        const pasted = whiteSpaceSensitive ? text : text.trim();
        const match = resolveSegments(formats, pasted);
        if (match !== undefined && pasted.length <= (maxLength ?? Infinity)) {
          event.preventDefault();
          commit(match);
        }
      }}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        // Existing records do not receive new-record defaults on load.
        if (required && value === '' && sequences.length === 1) {
          const [sequence] = sequences;
          const defaults = sequence.split(sequence.label);
          if (defaults) return commit({ format: sequence, values: defaults });
        }
        handleChange(value);
      }}
    >
      {name !== undefined && <input type="hidden" name={name} value={value} />}
      {format.literals.map((_, index) => {
        const slot = format.slots[index];
        const zeros =
          pending?.preview?.index === index ? pending.preview.zeros : '';
        const masked =
          format.automatic &&
          (slot?.type === 'numeric' || slot?.type === 'regex') &&
          slot.canAutonumber() &&
          values[index] === slot.placeholder;
        const options =
          slot === undefined
            ? []
            : compatible.map((other) => other.slots[index]);
        const numeric = options.every(
          (part) =>
            part.type === 'numeric' ||
            part.type === 'year' ||
            (part.type === 'regex' &&
              /^(?:\\d|\[0-9\])(?:[+*?]|\{\d+,?\d*\})?$/u.test(part.regex))
        );
        const limit = options.some((part) => part.type === 'regex')
          ? Infinity
          : Math.max(...options.map((part) => part.size));
        const available =
          (maxLength ?? Infinity) -
          join(format, values).length +
          (values[index]?.length ?? 0);
        const size = Math.min(limit, Math.max(0, available));
        return (
          <React.Fragment key={index}>
            {fixedChoices(inlineFormats, format, index).map(
              ({ text, choices }, token) =>
                choices.size > 1 ? (
                  <Select
                    key={token}
                    aria-label={`${schemaText.fieldFormat()} ${index + 1}.${token + 1}`}
                    className={`${control} ${fixedStyle} !w-auto max-w-full !border-r !border-gray-300 dark:!border-neutral-600 font-medium`}
                    value={text}
                    onValueChange={(next) =>
                      commit(switchSegments(choices.get(next)!, values), true)
                    }
                  >
                    {Array.from(choices.keys(), (key) => (
                      <option key={key} value={key}>
                        {key || choices.get(key)![0].label}
                      </option>
                    ))}
                  </Select>
                ) : text === '' ? null : (
                  <span
                    key={token}
                    className={`${fixedStyle} inline-flex items-center px-1`}
                  >
                    {text}
                  </span>
                )
            )}
            {slot !== undefined && (
              <span
                className="relative flex min-w-0 flex-1 tabular-nums"
                style={{
                  flexBasis: pickLayout
                    ? `calc(${slot.size}ch + 1rem)`
                    : `${Math.min(12, Math.max(slot.size, 3))}ch`,
                }}
              >
                {zeros !== '' && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 z-20 flex items-center px-2 text-gray-400"
                  >
                    {zeros}
                  </span>
                )}
                <Input.Text
                  id={index === 0 ? id : undefined}
                  forwardRef={index === 0 ? validationRef : undefined}
                  aria-label={
                    index === 0
                      ? undefined
                      : `${schemaText.fieldFormat()} ${index + 1}`
                  }
                  className={`${control} min-w-0 px-2 tabular-nums`}
                  style={{ textIndent: `${zeros.length}ch` }}
                  onBlur={() => {
                    if (pending?.preview?.index === index)
                      setDraft({ ...pending, preview: undefined });
                  }}
                  required={required && index === 0 && !masked}
                  inputMode={numeric ? 'numeric' : undefined}
                  maxLength={Number.isFinite(size) ? size : undefined}
                  placeholder={slot.regexPlaceholder ?? slot.defaultValue}
                  value={masked ? '' : values[index].slice(zeros.length)}
                  onValueChange={(text) => {
                    if (!options.some((part) => part.acceptsPartial(text)))
                      return;
                    commit(
                      editSegment(
                        formats,
                        compatible,
                        { format, values },
                        index,
                        text,
                        required,
                        maxLength
                      ),
                      true
                    );
                  }}
                />
              </span>
            )}
          </React.Fragment>
        );
      })}
      {pickLayout ? (
        <Select
          className={`${control} ${fixedStyle} !w-6 shrink-0 indent-8 [&>option]:indent-0 !border-l !border-gray-300 dark:!border-neutral-600 !bg-center`}
          aria-label={schemaText.fieldFormat()}
          title={format.label}
          value={String(formats.indexOf(format))}
          onValueChange={(next) =>
            commit(switchSegments([formats[Number(next)]], values), true)
          }
        >
          {formats.map((other, index) => (
            <option key={index} value={String(index)}>
              {other.label}
            </option>
          ))}
        </Select>
      ) : sequences.length > 1 ? (
        <Select
          className={`${control} ${fixedStyle} !w-auto max-w-full`}
          aria-label={formsText.autoNumber()}
          value=""
          onValueChange={(index) => requestNumber(sequences[Number(index)])}
        >
          <option disabled value="">
            {formsText.autoNumber()}
          </option>
          {sequences.map((sequence, index) => (
            <option key={index} value={String(index)}>
              {sequence.label}
            </option>
          ))}
        </Select>
      ) : null}
    </div>
  );
}
