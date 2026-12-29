import type { LocalizedString } from 'typesafe-i18n';

import { ajax } from '../../utils/ajax';
import type { RA } from '../../utils/types';
import { filterArray, localized } from '../../utils/types';
import { toTable } from '../DataModel/helpers';
import type { AnySchema, SerializedRecord } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { formatUrl } from '../Router/queryString';

/*
 * FEATURE: consider replacing this with Query Builder
 *   Unfortunately, express search query syntax does not match query builder's
 *   syntax so behavior would differ.
 */
export const queryCbxExtendedSearch = async <SCHEMA extends AnySchema>(
  templateResource: SpecifyResource<SCHEMA>,
  forceCollection: number | undefined,
  options?: {
    readonly hostTaxonRelationship: number | undefined;
    readonly offset?: number;
    readonly limit?: number;
  }
): Promise<RA<SpecifyResource<SCHEMA>>> =>
  ajax<RA<SerializedRecord<SCHEMA>>>(
    formatUrl(
      `/express_search/querycbx/${templateResource.specifyTable.name.toLowerCase()}/`,
      {
        ...Object.fromEntries(
          filterArray(
            Object.entries(templateResource.toJSON()).map(([key, value]) => {
              const field = templateResource.specifyTable.getField(key);
              return field && !field.isRelationship && Boolean(value)
                ? [key, value]
                : undefined;
            })
          )
        ),
        forceCollection,
        ...options,
      }
    ),
    {
      headers: { Accept: 'application/json' },
    }
  ).then(({ data: results }) =>
    results.map((result) => new templateResource.specifyTable.Resource(result))
  );

/** Use the lookup label without fetching the full Taxon record. */
export function hostTaxonLabel(
  resource: SpecifyResource<AnySchema>
): LocalizedString {
  const taxon = toTable(resource, 'Taxon')!;
  return localized(taxon.get('fullName') ?? taxon.get('name'));
}
