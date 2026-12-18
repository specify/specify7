import React from 'react';

import { useResourceValue } from '../../hooks/useResourceValue';
import { commonText } from '../../localization/common';
import { ajax } from '../../utils/ajax';
import type { Parser } from '../../utils/parser/definitions';
import { getValidationAttributes } from '../../utils/parser/definitions';
import { keysToLowerCase } from '../../utils/utils';
import { Input } from '../Atoms/Form';
import { ReadOnlyContext, SearchDialogContext } from '../Core/Contexts';
import type { AnySchema } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { resourceOn } from '../DataModel/resource';
import type { LiteralField, Relationship } from '../DataModel/specifyField';
import { raise } from '../Errors/Crash';
import { fetchPathAsString } from '../Formatters/formatters';
import { collectionPreferences } from '../Preferences/collectionPreferences';
import { userPreferences } from '../Preferences/userPreferences';
import { rememberNumber } from './renumbering';
import { SegmentedField } from './SegmentedField';

export function UiField({
  field,
  ...props
}: {
  readonly id: string | undefined;
  readonly name: string | undefined;
  readonly resource: SpecifyResource<AnySchema> | undefined;
  readonly field: LiteralField | Relationship | undefined;
  readonly parser?: Parser;
  readonly richFieldFormatting?: boolean;
}): JSX.Element {
  return field?.isRelationship === true ? (
    <RelationshipField field={field} {...props} />
  ) : (
    <Field field={field} {...props} />
  );
}

/*
 * If tried to render a -to-many relationship, display a readOnly aggregated
 * collection
 * Display -to-one as a formatted field
 */
function RelationshipField({
  resource,
  field,
  id,
  name,
}: {
  readonly id: string | undefined;
  readonly name: string | undefined;
  readonly resource: SpecifyResource<AnySchema> | undefined;
  readonly field: Relationship;
}): JSX.Element {
  const [formatted, setFormatted] = React.useState<string | false | undefined>(
    undefined
  );
  React.useEffect(() => {
    if (resource === undefined) return undefined;
    let destructorCalled = false;
    const handleChange = (): void =>
      void fetchPathAsString(resource, [field])
        .then((value) =>
          destructorCalled ? undefined : setFormatted(value ?? false)
        )
        .catch(raise);

    const destructor = resourceOn(
      resource,
      `change:${field.name}`,
      handleChange,
      true
    );
    return (): void => {
      destructor();
      destructorCalled = true;
    };
  }, [resource, field]);

  return (
    <Input.Text
      id={id}
      isReadOnly
      name={name}
      value={
        formatted === undefined
          ? commonText.loading()
          : formatted === false
            ? ''
            : formatted.toString()
      }
    />
  );
}

function Field({
  resource,
  id,
  name,
  field,
  parser: defaultParser,
  richFieldFormatting,
}: {
  readonly resource: SpecifyResource<AnySchema> | undefined;
  readonly id: string | undefined;
  readonly name: string | undefined;
  readonly field: LiteralField | undefined;
  readonly parser?: Parser;
  readonly richFieldFormatting?: boolean;
}): JSX.Element {
  const {
    value,
    updateValue: setValue,
    validationRef,
    parser,
  } = useResourceValue(resource, field, defaultParser);
  function updateValue(text: string, reportErrors = true): void {
    if (resource && field && parser.fieldFormats)
      rememberNumber(resource, field, parser.fieldFormats);
    setValue(text, reportErrors);
  }

  /*
   * REFACTOR: consider moving this into useResoruceValue
   *    (it will be added to parser)
   */
  const isInSearchDialog = React.useContext(SearchDialogContext);
  const isReadOnly =
    React.useContext(ReadOnlyContext) ||
    (field?.isReadOnly === true && !isInSearchDialog);

  // Native pattern errors take precedence over the formatter's explanation.
  const validationAttributes = getValidationAttributes(
    parser.pattern && (parser.fieldFormats || field?.getUiFormatter(resource))
      ? { ...parser, pattern: undefined }
      : parser
  );
  const rightAlignClassName = useRightAlignClassName(parser.type, isReadOnly);

  const isNew = resource?.isNew();
  const isCO = resource?.specifyTable.name === 'CollectionObject';
  const isComponent = resource?.specifyTable.name === 'Component';

  const isPartOfCOG = isCO
    ? resource?.get('cojo') !== null && resource?.get('cojo') !== undefined
    : false;

  const hasCOParent = isComponent
    ? resource.get('collectionObject') !== null &&
      resource.get('collectionObject') !== undefined
    : false;

  const isCatNumberField = field?.name === 'catalogNumber';

  // Type changes can replace the formatter without emitting a catalogNumber change.
  const [, refreshFormatter] = React.useReducer(
    (version: number) => version + 1,
    0
  );
  React.useEffect(
    () =>
      isCO && isCatNumberField
        ? resourceOn(
            resource,
            'change:collectionObjectType',
            refreshFormatter,
            false
          )
        : undefined,
    [resource, isCO, isCatNumberField]
  );

  // Check if collection pref wants to inherit primary cat num for empty CO cat num sibilings inside of a COG
  const [displayPrimaryCatNumberPref] = collectionPreferences.use(
    'catalogNumberInheritance',
    'behavior',
    'inheritance'
  );

  // Check if collection pref wants to inherit parent cat num for empty CO cat num children
  const [displayParentCatNumberPref] = collectionPreferences.use(
    'catalogNumberParentInheritance',
    'behavior',
    'inheritance'
  );

  const displayPrimaryCatNumberPlaceHolder =
    isNew === false &&
    isCO &&
    isPartOfCOG &&
    isCatNumberField &&
    displayPrimaryCatNumberPref;

  const displayParentCatNumberPlaceHolder =
    isNew === false &&
    isComponent &&
    hasCOParent &&
    isCatNumberField &&
    displayParentCatNumberPref;

  const [primaryCatalogNumber, setPrimaryCatalogNumber] = React.useState<
    string | null
  >(null);

  const [parentCatalogNumber, setParentCatalogNumber] = React.useState<
    string | null
  >(null);

  React.useEffect(() => {
    if (resource && displayPrimaryCatNumberPlaceHolder) {
      ajax<string | null>('/inheritance/catalog_number_for_sibling/', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: keysToLowerCase(resource.toJSON()),
      })
        .then((response) => {
          setPrimaryCatalogNumber(response.data);
        })
        .catch((error) => {
          console.error('Error fetching catalog number:', error);
        });
    } else if (resource && displayParentCatNumberPlaceHolder) {
      ajax<string | null>('/inheritance/catalog_number_from_parent/', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: keysToLowerCase(resource.toJSON()),
      })
        .then((response) => {
          setParentCatalogNumber(response.data);
        })
        .catch((error) => {
          console.error('Error fetching catalog number:', error);
        });
    }
  }, [
    resource,
    displayPrimaryCatNumberPlaceHolder,
    displayParentCatNumberPlaceHolder,
  ]);

  const customPlaceholder =
    displayPrimaryCatNumberPlaceHolder &&
    typeof primaryCatalogNumber === 'string'
      ? primaryCatalogNumber
      : displayParentCatNumberPlaceHolder &&
          typeof parentCatalogNumber === 'string'
        ? parentCatalogNumber
        : undefined;

  const { placeholder: parserPlaceholder, ...restValidationAttributes } =
    validationAttributes;

  const input = (
    <Input.Generic
      forwardRef={validationRef}
      key={parser.title}
      max={Number.MAX_SAFE_INTEGER}
      name={name}
      placeholder={customPlaceholder ?? parserPlaceholder}
      {...restValidationAttributes}
      className={rightAlignClassName}
      id={id}
      isReadOnly={isReadOnly}
      required={'required' in validationAttributes && !isInSearchDialog}
      tabIndex={isReadOnly ? -1 : undefined}
      value={value?.toString() ?? ''}
      onBlur={
        isReadOnly ? undefined : ({ target }): void => updateValue(target.value)
      }
      onValueChange={(value): void => updateValue(value, false)}
      /*
       * Update data model value before onBlur, as onBlur fires after onSubmit
       * if form is submitted using the ENTER key
       */
      onChange={(event): void => {
        const input = event.target as HTMLInputElement;
        /*
         * Don't show validation errors on value change for input fields until
         * field is blurred, unless user tried to paste a date (see definition
         * of Input.Generic)
         */
        updateValue(input.value, event.type === 'paste');
      }}
    />
  );
  if (
    richFieldFormatting === false ||
    parser.fieldFormats === undefined ||
    isReadOnly ||
    isInSearchDialog
  )
    return input;
  return (
    <SegmentedField
      key={`${resource?.cid}-${parser.title}`}
      id={id}
      name={name}
      formats={parser.fieldFormats}
      value={value?.toString() ?? ''}
      validationRef={validationRef}
      whiteSpaceSensitive={parser.whiteSpaceSensitive}
      maxLength={parser.maxLength}
      required={parser.required}
      onChange={updateValue}
      fallback={input}
    />
  );
}

export function useRightAlignClassName(
  type: Parser['type'],
  isReadOnly: boolean
): string | undefined {
  const [rightAlignNumberFields] = userPreferences.use(
    'form',
    'ui',
    'rightAlignNumberFields'
  );

  /*
   * Disable "text-align: right" in non webkit browsers
   * as they don't support spinner's arrow customization
   */
  return type === 'number' &&
    rightAlignNumberFields &&
    globalThis.navigator.userAgent.toLowerCase().includes('webkit')
    ? `text-right ${isReadOnly ? '' : 'pr-6'}`
    : '';
}
