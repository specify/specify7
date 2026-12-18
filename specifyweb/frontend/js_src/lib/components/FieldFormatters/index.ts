/**
 * Parse and use field formatters
 */

import type { LocalizedString } from 'typesafe-i18n';

import { commonText } from '../../localization/common';
import { formsText } from '../../localization/forms';
import { queryText } from '../../localization/query';
import { resourcesText } from '../../localization/resources';
import { getAppResourceUrl } from '../../utils/ajax/helpers';
import type { IR, RA } from '../../utils/types';
import { filterArray, localized } from '../../utils/types';
import { escapeRegExp } from '../../utils/utils';
import { parseJavaClassName } from '../DataModel/resource';
import type { LiteralField } from '../DataModel/specifyField';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { tables } from '../DataModel/tables';
import { error } from '../Errors/assert';
import { load } from '../InitialContext';
import { xmlToSpec } from '../Syncer/xmlUtils';
import type { FieldFormatter, FieldFormatterPart } from './spec';
import {
  fieldFormattersSpec,
  regexSequenceMask,
  trimRegexString,
} from './spec';

let uiFormatters: IR<UiFormatter>;
let uiFormattersGeneration = 0;
let lastSuccessfulGeneration = 0;

const loadUiFormatters = (refresh = false): Promise<IR<UiFormatter>> => {
  const generation = ++uiFormattersGeneration;
  return Promise.all([
    load<Element>(getAppResourceUrl('UIFormatters'), 'text/xml', refresh),
    import('../DataModel/tables').then(
      async ({ fetchContext }) => fetchContext
    ),
  ]).then(([formatters]) => {
    const result = Object.fromEntries(
      filterArray(
        xmlToSpec(formatters, fieldFormattersSpec()).fieldFormatters.map(
          (formatter, index) => {
            const resolvedFormatter = resolveFieldFormatter(formatter, index);
            return resolvedFormatter === undefined
              ? undefined
              : [formatter.name, resolvedFormatter];
          }
        )
      )
    );
    // Only a newer successful load can supersede this result.
    if (generation > lastSuccessfulGeneration) {
      lastSuccessfulGeneration = generation;
      uiFormatters = result;
      if (refresh) fetchContext = Promise.resolve(result);
    }
    return result;
  });
};

export let fetchContext = loadUiFormatters();

let pendingRefresh: typeof fetchContext | undefined;

// An overlay closing can use the editor's refresh. A new save always starts its own.
export const refreshUiFormatters = ({
  reusePending = false,
} = {}): typeof fetchContext => {
  if (reusePending && pendingRefresh !== undefined) return pendingRefresh;
  const request = loadUiFormatters(true).finally(() => {
    if (pendingRefresh === request) pendingRefresh = undefined;
  });
  pendingRefresh = request;
  return request;
};

export const getUiFormatters = (): typeof uiFormatters =>
  uiFormatters ?? error('Tried to access UI formatters before fetching them');

function resolveParts(parts: FieldFormatter['parts']): RA<Part> {
  return filterArray(
    parts.map((part) =>
      typeof part.type === 'string'
        ? new fieldFormatterTypeMapper[part.type](part)
        : undefined
    )
  );
}

export function resolveFieldFormatter(
  formatter: FieldFormatter,
  index: number
): UiFormatter | undefined {
  const alternatives = formatter.alternatives
    .map(({ parts }) => resolveParts(parts))
    .filter((parts) => parts.length > 0);
  if (typeof formatter.external === 'string') {
    switch (parseJavaClassName(formatter.external)) {
      case 'CatalogNumberUIFieldFormatter':
        return new CatalogNumberNumeric(alternatives);
      case 'CatalogNumberStringUIFieldFormatter':
        return new CatalogNumberString();
      default:
        return undefined;
    }
  }
  return new UiFormatter(
    formatter.isSystem,
    localized(formatter.title || formatter.name),
    resolveParts(formatter.parts),
    formatter.table,
    formatter.field,
    formatter.name,
    index,
    alternatives
  );
}

function buildPattern(parts: RA<Part>, abbreviated: boolean): string {
  // A standalone regex may contain numbered backreferences. Only add
  // named captures when we need to separate multiple editable parts.
  const capture =
    parts.filter((part) => !(part instanceof ConstantPart)).length > 1;
  return parts
    .map((part, index) => {
      // Only shorten slots whose boundaries the server can also identify.
      const numeric =
        abbreviated &&
        part instanceof NumericPart &&
        [-1, 1].every((step) => {
          for (let j = index + step; j >= 0 && j < parts.length; j += step) {
            const other = parts[j];
            if (other instanceof ConstantPart) {
              if (/\D/u.test(other.placeholder)) return true;
            } else if (!(other instanceof YearPart))
              return other instanceof AlphaPart;
          }
          return true;
        });
      const pattern = numeric
        ? `${part.placeholderOrValueAsRegex}|[0-9]{1,${part.size}}`
        : part.placeholderOrValueAsRegex;
      return capture && !(part instanceof ConstantPart)
        ? `(?<part${index}>${pattern})`
        : `(?:${pattern})`;
    })
    .join('');
}

/* eslint-disable functional/no-class */
export class UiFormatter {
  readonly #alternatives: RA<UiFormatter>;
  readonly #inputRegex: RegExp | undefined;

  readonly #abbreviatedRegex: RegExp | undefined;

  public constructor(
    public readonly isSystem: boolean,
    public readonly title: LocalizedString,
    public readonly parts: RA<Part>,
    public readonly table: SpecifyTable | undefined,
    // The field which this formatter is formatting
    public readonly field: LiteralField | undefined,
    public readonly name: string,
    public readonly originalIndex = 0,
    alternatives: RA<RA<Part>> = []
  ) {
    try {
      const pattern = buildPattern(parts, false);
      const short = buildPattern(parts, true);
      // eslint-disable-next-line require-unicode-regexp
      this.#inputRegex = new RegExp(`^${pattern}$`);
      if (short !== pattern)
        // eslint-disable-next-line require-unicode-regexp
        this.#abbreviatedRegex = new RegExp(`^${short}$`);
    } catch {
      // Keep the editor available while a regex is incomplete.
      this.#inputRegex = undefined;
    }
    this.#alternatives = alternatives.map(
      (parts) =>
        new UiFormatter(
          isSystem,
          title,
          parts,
          table,
          field,
          name,
          originalIndex
        )
    );
  }

  public get variants(): RA<UiFormatter> {
    return [this, ...this.#alternatives];
  }

  private get template(): string {
    return this.parts
      .map((part) =>
        part.type === 'regex' && part.regexPlaceholder
          ? part.regexPlaceholder
          : part.defaultValue
      )
      .join('');
  }

  public get formatLabel(): string {
    return this.template || this.inputPattern;
  }

  private requestsNumber(values: RA<string>): boolean {
    return this.parts.some(
      (part, index) =>
        part.canAutonumber() && values[index] === part.placeholder
    );
  }

  public get isAutomatic(): boolean {
    return this.parts.some((part) => part.canAutonumber());
  }

  public get sequencePlaceholders(): RA<string> {
    return this.variants.flatMap((variant) => {
      const template = variant.template;
      const values = variant.parse(template);
      return values && variant.requestsNumber(values) ? [template] : [];
    });
  }

  public fieldFormats(autoNumberingEnabled: boolean) {
    return this.variants.map((variant) => {
      const automatic = autoNumberingEnabled && variant.isAutomatic;
      // Keep fixed text between editable slots separate from their values.
      const literals = [''];
      const slots = variant.parts.filter((part) => {
        if (!(part instanceof ConstantPart)) {
          literals.push('');
          return true;
        }
        literals[literals.length - 1] += part.placeholder;
        return false;
      });
      return {
        label: variant.formatLabel,
        automatic,
        literals,
        slots,
        split(value: string) {
          return variant
            .parse(value)
            ?.filter(
              (_, index) => !(variant.parts[index] instanceof ConstantPart)
            );
        },
      };
    });
  }

  public get inputPattern(): string {
    return buildPattern(this.parts, false);
  }

  public get supportsCatalogRanges(): boolean {
    return this.variants.some(
      ({ parts }) =>
        (parts.length === 1 && parts[0] instanceof NumericPart) ||
        (parts.length === 3 &&
          parts[0] instanceof YearPart &&
          parts[1] instanceof SeparatorPart &&
          parts[2] instanceof NumericPart)
    );
  }

  public get usesSegmentedInput(): boolean {
    return (
      this.hasAlternatives ||
      this.parts.some(
        (part) =>
          part.type === 'numeric' ||
          (part.type === 'regex' && part.autoIncrement)
      )
    );
  }

  public get hasAlternatives(): boolean {
    return this.#alternatives.length > 0;
  }

  public get defaultValue(): string {
    return (
      this.sequencePlaceholders[0] ??
      this.parts.map((part) => part.defaultValue).join('')
    );
  }

  public get placeholder(): string {
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
    return this.regexPlaceholder || this.defaultValue;
  }

  public get regex(): RegExp {
    const { parts } = this;
    const capture = !parts.some((part) => part.type === 'regex');
    // Regex may be coming from the user, thus disable strict mode
    // eslint-disable-next-line require-unicode-regexp
    return new RegExp(
      `^${parts
        .map(
          (part) => `(${capture ? '' : '?:'}${part.placeholderOrValueAsRegex})`
        )
        .join('')}$`
    );
  }

  public get size(): number {
    return this.parts.reduce((size, field) => size + field.size, 0);
  }

  private get regexPlaceholder(): LocalizedString | undefined {
    const placeholders = this.parts
      .map((part) => part.regexPlaceholder)
      .filter(Boolean)
      .join('\n');
    return placeholders.length > 0 ? localized(placeholders) : undefined;
  }

  public parse(value: string, abbreviated = false): RA<string> | undefined {
    const match = (
      abbreviated ? this.#abbreviatedRegex : this.#inputRegex
    )?.exec(value);
    if (match?.[0] !== value) return undefined;
    const { parts } = this;
    return parts.map((part, index) => {
      if (part instanceof ConstantPart) return part.placeholder;
      const captured = match.groups?.[`part${index}`];
      if (captured !== undefined) return captured;
      // A lone editable slot needs no wrapper capture around its regex.
      const start = parts
        .slice(0, index)
        .reduce((sum, fixed) => sum + fixed.placeholder.length, 0);
      const end = parts
        .slice(index + 1)
        .reduce((end, fixed) => end - fixed.placeholder.length, value.length);
      return value.slice(start, end);
    });
  }

  public canAutonumber(): boolean {
    return this.sequencePlaceholders.length > 0;
  }

  public canAutoIncrement(): boolean {
    return this.variants.some((variant) =>
      variant.parts.some((part) => part.autoIncrement)
    );
  }

  // Exact sequences take priority, then the first exact manual match.
  public resolve(value: string, allowAbbreviation = false) {
    for (const abbreviated of allowAbbreviation ? [false, true] : [false]) {
      let match:
        | { readonly variant: UiFormatter; readonly values: RA<string> }
        | undefined;
      for (const variant of this.variants) {
        if (match && !abbreviated && !variant.isAutomatic) continue;
        const values = variant.parse(value, abbreviated);
        if (!values) continue;
        if (match && (abbreviated || match.variant.isAutomatic))
          return undefined;
        match = { variant, values };
      }
      if (match) return match;
    }
    return undefined;
  }

  public format(
    value: string,
    allowAbbreviation = false
  ): LocalizedString | undefined {
    const match = this.resolve(value, allowAbbreviation);
    return match?.variant.canonicalize(match.values);
  }

  public isValidRange(start: string, end: string): boolean {
    if (start === '' || end === '') return false;
    const first = this.resolve(start, true);
    const last = this.resolve(end, true);
    if (!first || !last || first.variant !== last.variant) return false;
    const { variant } = first;
    if (
      variant.requestsNumber(first.values) ||
      variant.requestsNumber(last.values)
    )
      return false;

    // Each step increments every automatic part and leaves the others unchanged.
    let distance: bigint | undefined;
    for (const [index, part] of variant.parts.entries()) {
      const from = part.canonicalize(first.values[index]);
      const to = part.canonicalize(last.values[index]);
      if (!part.autoIncrement) {
        if (from !== to) return false;
        continue;
      }
      const offset = part.type === 'regex' ? part.placeholder.indexOf('#') : 0;
      const startDigits = from.slice(offset);
      const endDigits = to.slice(offset);
      if (!/^[0-9]+$/u.test(startDigits) || !/^[0-9]+$/u.test(endDigits))
        return false;
      const step = BigInt(endDigits) - BigInt(startDigits);
      if (step <= 0n || (distance !== undefined && distance !== step))
        return false;
      distance = step;
    }
    return distance !== undefined;
  }

  public canonicalize(values: RA<string>): LocalizedString {
    return localized(
      this.parts.map((part, index) => part.canonicalize(values[index])).join('')
    );
  }
}

type PartOptions = Omit<FieldFormatterPart, 'regexPlaceholder' | 'type'> &
  Partial<Pick<FieldFormatterPart, 'regexPlaceholder'>>;

abstract class Part {
  public readonly size: number;

  public readonly placeholder: LocalizedString;

  public readonly regexPlaceholder: LocalizedString | undefined;

  public readonly autoIncrement: boolean;

  private readonly byYear: boolean;

  public abstract readonly type: FieldFormatterPart['type'];

  public constructor({
    size = 1,
    placeholder,
    autoIncrement,
    byYear,
    regexPlaceholder,
  }: PartOptions) {
    this.size = size;
    this.placeholder = placeholder;
    this.autoIncrement = autoIncrement;
    this.byYear = byYear;
    this.regexPlaceholder = regexPlaceholder;
  }

  public acceptsPartial(value: string): boolean {
    if (this.canAutonumber() && this.placeholder.startsWith(value)) return true;
    switch (this.type) {
      case 'numeric':
      case 'year':
        return /^[0-9]*$/u.test(value);
      case 'alpha':
        return /^[a-zA-Z]*$/u.test(value);
      case 'alphanumeric':
        return /^[a-zA-Z0-9]*$/u.test(value);
      default:
        // Validate free-form expressions against the complete field.
        return true;
    }
  }

  public get placeholderAsRegex(): LocalizedString {
    return localized(escapeRegExp(this.placeholder));
  }

  public get placeholderOrValueAsRegex(): LocalizedString {
    const regex = this.regex;
    if (!this.canAutonumber()) return this.regex;

    const placeholderAsRegex = this.placeholderAsRegex;
    return placeholderAsRegex === regex
      ? regex
      : localized(`${placeholderAsRegex}|${regex}`);
  }

  public get defaultValue(): LocalizedString {
    return !this.byYear && this.placeholder === YearPart.placeholder
      ? localized(new Date().getFullYear().toString())
      : this.placeholder;
  }

  public abstract get regex(): LocalizedString;

  public canAutonumber(): boolean {
    return this.autoIncrement || this.byYear;
  }

  public canonicalize(value: string): LocalizedString {
    return localized(value);
  }
}

class ConstantPart extends Part {
  public readonly type = 'constant';

  public get regex(): LocalizedString {
    return this.placeholderAsRegex;
  }
}

class AlphaPart extends Part {
  public readonly type = 'alpha';

  public get regex(): LocalizedString {
    return localized(`[a-zA-Z]{${this.size}}`);
  }
}

class NumericPart extends Part {
  public readonly type = 'numeric';

  public constructor(options: Omit<PartOptions, 'placeholder'>) {
    super({
      ...options,
      placeholder: NumericPart.buildPlaceholder(options.size ?? 1),
    });
  }

  public get regex(): LocalizedString {
    return localized(`\\d{${this.size}}`);
  }

  public canonicalize(value: string): LocalizedString {
    return localized(value === '' ? '' : value.padStart(this.size, '0'));
  }

  public static buildPlaceholder(size = 1): LocalizedString {
    return localized(''.padStart(size, '#'));
  }
}

class YearPart extends Part {
  public static readonly placeholder = localized('YEAR');

  public readonly type = 'year';

  public get regex(): LocalizedString {
    return localized(`\\d{${this.size}}`);
  }
}

class AlphaNumberPart extends Part {
  public readonly type = 'alphanumeric';

  public get regex(): LocalizedString {
    return localized(`[a-zA-Z0-9]{${this.size}}`);
  }
}

class AnyCharPart extends Part {
  public readonly type = 'anychar';

  public get regex(): LocalizedString {
    return localized(`.{${this.size}}`);
  }
}

class VariableLengthAnyCharPart extends Part {
  public readonly type = 'anychar';

  private readonly minSize: number;

  private readonly maxSize: number;

  public constructor(
    options: PartOptions & {
      readonly minSize: number;
      readonly maxSize: number;
    }
  ) {
    super(options);
    this.minSize = options.minSize;
    this.maxSize = options.maxSize;
  }

  public get regex(): LocalizedString {
    return localized(`.{${this.minSize},${this.maxSize}}`);
  }
}

class RegexPart extends Part {
  public readonly type = 'regex';

  readonly #regex: LocalizedString;

  public get regex(): LocalizedString {
    return this.#regex;
  }

  public constructor(options: PartOptions) {
    const mask = options.autoIncrement
      ? regexSequenceMask(options.placeholder)
      : undefined;
    super(
      mask === undefined
        ? { ...options, autoIncrement: false }
        : {
            ...options,
            placeholder: mask,
            regexPlaceholder: undefined,
            size: mask.length,
          }
    );
    this.#regex = localized(trimRegexString(options.placeholder));
  }
}

class SeparatorPart extends ConstantPart {}

class CatalogNumberNumericField extends NumericPart {
  public get regex(): LocalizedString {
    return localized(`\\d{0,${this.size}}`);
  }
}

// REFACTOR: tables.CollectionObject is always undefined in the global scope
export class CatalogNumberNumeric extends UiFormatter {
  public constructor(alternatives?: RA<RA<Part>>) {
    super(
      true,
      formsText.catalogNumberNumericFormatter(),
      [
        new CatalogNumberNumericField({
          size: 9,
          autoIncrement: true,
          byYear: false,
          regexPlaceholder: undefined,
        }),
      ],
      tables.CollectionObject,
      tables.CollectionObject?.getLiteralField('catalogNumber'),
      'CatalogNumberNumeric',
      0,
      alternatives
    );
  }
}

export class CatalogNumberString extends UiFormatter {
  public constructor() {
    super(
      true,
      commonText.none(),
      [
        new VariableLengthAnyCharPart({
          size: 32,
          minSize: 0,
          maxSize: 32,
          placeholder: localized(''),
          autoIncrement: false,
          byYear: false,
          regexPlaceholder: undefined,
        }),
      ],
      tables.CollectionObject,
      tables.CollectionObject?.getLiteralField('catalogNumber'),
      'CatalogNumberString'
    );
  }
}
/* eslint-enable functional/no-class */

export const fieldFormatterTypeMapper = {
  constant: ConstantPart,
  year: YearPart,
  alpha: AlphaPart,
  numeric: NumericPart,
  alphanumeric: AlphaNumberPart,
  anychar: AnyCharPart,
  regex: RegexPart,
  separator: SeparatorPart,
} as const;

export const fieldFormatterLocalization = {
  constant: resourcesText.constant(),
  year: queryText.year(),
  alpha: resourcesText.alpha(),
  numeric: resourcesText.numeric(),
  alphanumeric: resourcesText.alphanumeric(),
  anychar: resourcesText.anychar(),
  regex: resourcesText.regex(),
  separator: resourcesText.separator(),
};
