import React from 'react';
import { isDisjointWith, JS, NFA } from 'refa';
import type { LocalizedString } from 'typesafe-i18n';

import { useTriggerState } from '../../hooks/useTriggerState';
import { commonText } from '../../localization/common';
import { formsText } from '../../localization/forms';
import { resourcesText } from '../../localization/resources';
import type { GetSet, RA } from '../../utils/types';
import { localized } from '../../utils/types';
import { removeItem, replaceItem } from '../../utils/utils';
import { ErrorMessage } from '../Atoms';
import { Button } from '../Atoms/Button';
import { className } from '../Atoms/className';
import { Input, Label, Select } from '../Atoms/Form';
import { icons } from '../Atoms/Icons';
import { ReadOnlyContext } from '../Core/Contexts';
import type { SpecifyTable } from '../DataModel/specifyTable';
import type { UiFormatter } from '.';
import { fieldFormatterLocalization } from '.';
import type { FieldFormatter, FieldFormatterPart } from './spec';
import {
  fieldFormatterTypesWithForcedSize,
  normalizeFieldFormatterPart,
  regexSequenceMask,
} from './spec';

const emptyPart: FieldFormatterPart = {
  type: 'constant',
  size: 1,
  placeholder: localized(''),
  regexPlaceholder: undefined,
  byYear: false,
  autoIncrement: false,
};

export function FieldFormatterParts({
  fieldFormatter: [fieldFormatter, setFieldFormatter],
  resolvedFormatter,
}: {
  readonly fieldFormatter: GetSet<FieldFormatter>;
  readonly resolvedFormatter: UiFormatter | undefined;
}): JSX.Element {
  const isReadOnly = React.useContext(ReadOnlyContext);

  const { parts, alternatives, external } = fieldFormatter;
  const table = fieldFormatter.table ?? resolvedFormatter?.table;
  const formats: FieldFormatter['alternatives'] = [{ parts }, ...alternatives];
  const conflict = React.useMemo(
    () => formatConflict(fieldFormatter, resolvedFormatter),
    [fieldFormatter, resolvedFormatter]
  );
  const update = (next: typeof formats): void =>
    setFieldFormatter({
      ...fieldFormatter,
      parts: next[0].parts,
      alternatives: next.slice(1),
    });
  return (
    <div className="flex w-[46rem] max-w-full min-w-0 flex-col gap-3">
      {formats.map((format, index) => (
        <div
          className="rounded-lg border border-gray-300 bg-white/60 p-3 dark:border-neutral-600 dark:bg-neutral-900/50"
          key={index}
        >
          {index === 0 && external !== undefined ? (
            <strong>{formsText.catalogNumberNumericFormatter()}</strong>
          ) : (
            <FormatParts
              table={table}
              onRemove={
                formats.length > 1
                  ? () => update(removeItem(formats, index))
                  : undefined
              }
              conflict={index === conflict?.index ? conflict.message : ''}
              value={[
                format.parts,
                (parts) =>
                  update(
                    parts.length === 0 && formats.length > 1
                      ? removeItem(formats, index)
                      : replaceItem(formats, index, { ...format, parts })
                  ),
              ]}
            />
          )}
        </div>
      ))}
      {!isReadOnly && (
        <Button.Secondary
          className="flex items-center justify-center gap-1"
          disabled={formats.some(
            (format, index) =>
              (index > 0 || external === undefined) && format.parts.length === 0
          )}
          onClick={() => update([...formats, { parts: [emptyPart] }])}
        >
          {icons.plus}
          {resourcesText.addFormat()}
        </Button.Secondary>
      )}
    </div>
  );
}

function FormatParts({
  value: [parts, setParts],
  onRemove: handleRemove,
  table,
  conflict,
}: {
  readonly value: GetSet<FieldFormatter['parts']>;
  readonly onRemove: (() => void) | undefined;
  readonly table: SpecifyTable | undefined;
  readonly conflict: string;
}): JSX.Element {
  const isReadOnly = React.useContext(ReadOnlyContext);
  return (
    <>
      {parts.length === 0 ? undefined : (
        <table className="formatter-parts block w-full text-left [container-type:inline-size]">
          <thead className="block text-sm text-gray-600 dark:text-gray-300">
            <tr>
              <th>{resourcesText.type()}</th>
              <th>{commonText.size()}</th>
              <th>{resourcesText.value()}</th>
              <th>{resourcesText.formatOptions()}</th>
              <th />
            </tr>
          </thead>
          <tbody className="block">
            {parts.map((part, index) => (
              <Part
                key={index}
                part={[
                  part,
                  (part): void => setParts(replaceItem(parts, index, part)),
                ]}
                table={table}
                conflict={index === 0 ? conflict : ''}
                onRemove={(): void => setParts(removeItem(parts, index))}
              />
            ))}
          </tbody>
        </table>
      )}
      {conflict !== '' && <ErrorMessage>{conflict}</ErrorMessage>}
      {isReadOnly ? undefined : (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Button.Small onClick={(): void => setParts([...parts, emptyPart])}>
            {resourcesText.addField()}
          </Button.Small>
          {handleRemove !== undefined && (
            <Button.Small
              variant={className.dangerButton}
              onClick={handleRemove}
            >
              {resourcesText.removeFormat()}
            </Button.Small>
          )}
        </div>
      )}
    </>
  );
}

function Part({
  part: [part, handleChange],
  conflict,
  onRemove: handleRemove,
  table,
}: {
  readonly part: GetSet<FieldFormatterPart>;
  readonly conflict: string;
  readonly onRemove: () => void;
  readonly table: SpecifyTable | undefined;
}): JSX.Element {
  const isReadOnly = React.useContext(ReadOnlyContext);

  const mask =
    part.type === 'regex' ? regexSequenceMask(part.placeholder) : undefined;
  const enforcePlaceholderSize = fieldFormatterTypesWithForcedSize.has(
    part.type as 'constant'
  );

  return (
    <tr className="pt-2">
      <td>
        <Select
          aria-label={resourcesText.type()}
          disabled={isReadOnly}
          forwardRef={(select) => select?.setCustomValidity(conflict)}
          value={part.type ?? 'constant'}
          onValueChange={(newType): void =>
            handleChange(
              normalizeFieldFormatterPart({
                ...part,
                autoIncrement: false,
                byYear: false,
                type: newType as keyof typeof fieldFormatterLocalization,
              })
            )
          }
        >
          {Object.entries(fieldFormatterLocalization).map(([type, label]) => (
            <option key={type} value={type}>
              {label}
            </option>
          ))}
        </Select>
      </td>
      <td>
        <Input.Integer
          aria-label={commonText.size()}
          disabled={
            enforcePlaceholderSize || (mask !== undefined && part.autoIncrement)
          }
          isReadOnly={isReadOnly}
          max={maxSize}
          min={1}
          required
          value={part.size}
          onValueChange={(size): void =>
            handleChange(
              normalizeFieldFormatterPart({
                ...part,
                size,
              })
            )
          }
        />
      </td>
      <td>
        {part.type === 'regex' ? (
          // For regex parts, the value field stores the actual regex pattern.
          <RegexField
            ariaLabel={resourcesText.value()}
            placeholder={resourcesText.value()}
            value={part.placeholder}
            onChange={(placeholder): void =>
              handleChange(
                normalizeFieldFormatterPart({
                  ...part,
                  placeholder,
                })
              )
            }
          />
        ) : (
          <Input.Text
            aria-label={resourcesText.value()}
            disabled={part.type === 'year' || part.type === 'numeric'}
            isReadOnly={isReadOnly}
            required
            value={part.placeholder}
            onValueChange={(placeholder): void =>
              handleChange(
                normalizeFieldFormatterPart({
                  ...part,
                  placeholder,
                })
              )
            }
          />
        )}
      </td>
      <td>
        {part.type === 'regex' && (
          <Input.Text
            aria-label={resourcesText.pattern()}
            isReadOnly={isReadOnly}
            placeholder={resourcesText.pattern()}
            required={!part.autoIncrement}
            disabled={part.autoIncrement}
            value={part.autoIncrement ? mask : (part.regexPlaceholder ?? '')}
            onValueChange={(regexPlaceholder): void =>
              handleChange({
                ...part,
                regexPlaceholder,
              })
            }
          />
        )}
        {part.type === 'numeric' || mask !== undefined ? (
          <Label.Inline>
            <Input.Checkbox
              checked={part.autoIncrement}
              disabled={table?.getScopingRelationship() === undefined}
              isReadOnly={isReadOnly}
              onValueChange={(autoIncrement): void =>
                handleChange(
                  normalizeFieldFormatterPart({ ...part, autoIncrement })
                )
              }
            />
            {formsText.autoNumber()}
          </Label.Inline>
        ) : part.type === 'year' ? (
          <Label.Inline>
            <Input.Checkbox
              checked={part.byYear}
              isReadOnly={isReadOnly}
              onValueChange={(byYear): void =>
                handleChange({
                  ...part,
                  byYear,
                })
              }
            />
            {formsText.autoNumberByYear()}
          </Label.Inline>
        ) : undefined}
      </td>
      <td>
        {isReadOnly ? undefined : (
          <Button.Icon
            className="justify-center p-1 text-gray-500 hover:bg-red-50 enabled:hover:!text-red-700 dark:hover:bg-red-950 dark:enabled:hover:!text-red-300"
            icon="trash"
            title={commonText.remove()}
            onClick={handleRemove}
          />
        )}
      </td>
    </tr>
  );
}

const maxSize = 99;

function RegexField({
  ariaLabel,
  placeholder,
  value,
  onChange: handleChange,
}: {
  readonly ariaLabel: LocalizedString;
  readonly placeholder: LocalizedString;
  readonly value: LocalizedString;
  readonly onChange: (newValue: LocalizedString) => void;
}): JSX.Element {
  const isReadOnly = React.useContext(ReadOnlyContext);
  const [pendingValue, setPendingValue] = useTriggerState(value);
  return (
    <Input.Text
      aria-label={ariaLabel}
      isReadOnly={isReadOnly}
      placeholder={placeholder}
      required
      value={pendingValue}
      onBlur={({ target }): void => {
        try {
          // Regex may be coming from the user, thus disable strict mode
          // eslint-disable-next-line require-unicode-regexp
          void new RegExp(target.value);
          handleChange(target.value as LocalizedString);
          target.setCustomValidity('');
        } catch (error: unknown) {
          target.setCustomValidity(String(error));
          target.reportValidity();
        }
      }}
      onValueChange={setPendingValue}
    />
  );
}

// Empty alternatives are skipped by resolveFieldFormatter but remain in the editor.
function formatRow(
  { parts }: FieldFormatter['alternatives'][number],
  index: number
): RA<number> {
  return parts.some((part) => part.type !== undefined) ? [index + 1] : [];
}

function hasUnsupportedRegex({
  parts,
}: FieldFormatter['alternatives'][number]): boolean {
  return parts.some((part) => {
    if (part.type !== 'regex') return false;
    // Ignore escaped tokens and character classes. Lookbehind is not a named group.
    const tokens = part.placeholder.matchAll(
      /\[(?:\\.|[^\\\]])*\]|\\(?<reference>[1-9])|\\.|\(\?<(?<name>[^!=])/gu
    );
    return Array.from(tokens).some(
      ({ groups }) =>
        groups?.name !== undefined ||
        (parts.length > 1 && groups?.reference !== undefined)
    );
  });
}

function formatConflict(
  definition: FieldFormatter,
  formatter: UiFormatter | undefined
):
  | {
      readonly index: number;
      readonly message: string;
    }
  | undefined {
  const unsupported = [definition, ...definition.alternatives].findIndex(
    hasUnsupportedRegex
  );
  if (unsupported >= 0)
    return {
      index: unsupported,
      message: resourcesText.unsupportedFormatRegex(),
    };
  return formatter?.hasAlternatives === true
    ? checkOverlap(definition, formatter)
    : undefined;
}

function checkOverlap(
  definition: FieldFormatter,
  formatter: UiFormatter
): ReturnType<typeof formatConflict> {
  const rows = [0, ...definition.alternatives.flatMap(formatRow)];
  // Only automatic sequences must be disjoint, including their placeholders.
  const sequences = formatter.variants
    .map((variant, index) => ({ variant, row: rows[index] }))
    .filter(({ variant }) => variant.isAutomatic);
  if (sequences.length < 2) return undefined;
  try {
    const machines = sequences.map(({ variant }) => {
      const { inputPattern } = variant;
      // eslint-disable-next-line require-unicode-regexp
      const parsed = JS.Parser.fromLiteral(new RegExp(inputPattern)).parse({
        // The server cannot prove disjointness for backreferences.
        maxBackreferenceWords: 0,
        backreferences: 'throw',
      });
      return NFA.fromRegex(
        parsed.expression,
        { maxCharacter: parsed.maxCharacter },
        {},
        new NFA.LimitedNodeFactory(2048)
      );
    });
    for (const [right, machine] of machines.entries()) {
      for (let left = 0; left < right; left++) {
        if (!isDisjointWith(machines[left], machine, 10000))
          return {
            index: sequences[right].row,
            message: resourcesText.overlappingFormats({
              first: sequences[left].row + 1,
              second: sequences[right].row + 1,
            }),
          };
      }
    }
    return undefined;
  } catch {
    return {
      index: sequences[1].row,
      message: resourcesText.unverifiableFormats(),
    };
  }
}
