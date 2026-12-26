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
import { getLocalFormatCount } from '../AppResources/xmlUtils';
import { parseJavaClassName } from '../DataModel/resource';
import type { LiteralField } from '../DataModel/specifyField';
import type { SpecifyTable } from '../DataModel/specifyTable';
import { tables } from '../DataModel/tables';
import { error } from '../Errors/assert';
import { load } from '../InitialContext';
import { xmlToSpec } from '../Syncer/xmlUtils';
import type { FieldFormatter, FieldFormatterPart } from './spec';
import { fieldFormattersSpec, trimRegexString } from './spec';

let uiFormatters: IR<UiFormatter>;
let uiFormattersGeneration = 0;

const loadUiFormatters = (refresh = false): Promise<IR<UiFormatter>> => {
  const generation = ++uiFormattersGeneration;
  return Promise.all([
    load<Element>(getAppResourceUrl('UIFormatters'), 'text/xml', refresh),
    import('../DataModel/tables').then(
      async ({ fetchContext }) => fetchContext
    ),
  ]).then(([formatters]) => {
    const { fieldFormatters } = xmlToSpec(formatters, fieldFormattersSpec());
    // Schema Config edits the stored resource, which excludes inherited formats.
    const localCount =
      getLocalFormatCount(formatters) ?? fieldFormatters.length;
    const result = Object.fromEntries(
      filterArray(
        fieldFormatters.map((formatter, index) => {
          const resolvedFormatter = resolveFieldFormatter(
            formatter,
            index < localCount ? index : undefined
          );
          return resolvedFormatter === undefined
            ? undefined
            : [formatter.name, resolvedFormatter];
        })
      )
    );
    if (generation === uiFormattersGeneration) uiFormatters = result;
    return result;
  });
};

export let fetchContext = loadUiFormatters();

// Re-fetch UI formatters after the app resource is edited
export const refreshUiFormatters = async (): Promise<
  Awaited<typeof fetchContext>
> => {
  const previous = fetchContext;
  const refreshed = loadUiFormatters(true);
  const generation = uiFormattersGeneration;
  try {
    const result = await refreshed;
    if (generation === uiFormattersGeneration) fetchContext = refreshed;
    return result;
  } catch (error) {
    // Keep the previous UI formatters on failure rather than a rejected promise
    if (generation === uiFormattersGeneration) fetchContext = previous;
    throw error;
  }
};
export const getUiFormatters = (): typeof uiFormatters =>
  uiFormatters ?? error('Tried to access UI formatters before fetching them');

export function resolveFieldFormatter(
  formatter: FieldFormatter,
  index: number | undefined
): UiFormatter | undefined {
  if (typeof formatter.external === 'string') {
    return parseJavaClassName(formatter.external) ===
      'CatalogNumberUIFieldFormatter'
      ? new CatalogNumberNumeric(index)
      : parseJavaClassName(formatter.external) ===
          'CatalogNumberStringUIFieldFormatter'
        ? new CatalogNumberString(index)
        : undefined;
  } else {
    const parts = filterArray(
      formatter.parts.map((part) =>
        typeof part.type === 'string'
          ? new fieldFormatterTypeMapper[part.type](part)
          : undefined
      )
    );
    return new UiFormatter(
      formatter.isSystem,
      // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
      formatter.title || formatter.name,
      parts,
      formatter.table,
      formatter.field,
      formatter.name,
      index
    );
  }
}

/* eslint-disable functional/no-class */
export class UiFormatter {
  public constructor(
    public readonly isSystem: boolean,
    public readonly title: LocalizedString,
    public readonly parts: RA<Part>,
    public readonly table: SpecifyTable | undefined,
    // The field which this formatter is formatting
    public readonly field: LiteralField | undefined,
    public readonly name: string,
    public readonly originalIndex?: number
  ) {}

  public get defaultValue(): string {
    return this.parts.map((part) => part.defaultValue).join('');
  }

  public get placeholder(): string {
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
    return this.regexPlaceholder || this.defaultValue;
  }

  public get regex(): RegExp {
    // Regex may be coming from the user, thus disable strict mode
    // eslint-disable-next-line require-unicode-regexp
    return new RegExp(
      `^${this.parts
        .map((part) => `(${part.placeholderOrValueAsRegex})`)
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

  public parse(value: string): RA<string> | undefined {
    const match = this.regex.exec(value);
    return match?.slice(1);
  }

  public canAutonumber(): boolean {
    return this.parts.some((part) => part.canAutonumber());
  }

  public canAutoIncrement(): boolean {
    return this.parts.some((part) => part.autoIncrement);
  }

  public format(value: string): LocalizedString | undefined {
    const parsed = this.parse(value);
    return parsed === undefined ? undefined : this.canonicalize(parsed);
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
    return this.placeholder === YearPart.placeholder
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
  public readonly type = 'alpha';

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

  public get regex(): LocalizedString {
    /*
     * In UiFormatter.getRegex() we are adding ^ and $ as necessary, so trim
     * them if they were present here
     */
    return trimRegexString(this.placeholder) as LocalizedString;
  }
}

class SeparatorPart extends ConstantPart {}

class CatalogNumberNumericField extends NumericPart {
  public get regex(): LocalizedString {
    return localized(`\\d{0,${this.size}}`);
  }

  public canonicalize(value: string): LocalizedString {
    return localized(value === '' ? '' : value.padStart(this.size, '0'));
  }
}

// REFACTOR: tables.CollectionObject is always undefined in the global scope
export class CatalogNumberNumeric extends UiFormatter {
  public constructor(index?: number) {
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
      index
    );
  }
}

export class CatalogNumberString extends UiFormatter {
  public constructor(index?: number) {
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
      'CatalogNumberString',
      index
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
