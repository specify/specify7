import React from 'react';

import { useAsyncState } from '../../hooks/useAsyncState';
import { f } from '../../utils/functools';
import { defined, localized } from '../../utils/types';
import { Input } from '../Atoms/Form';
import { fetchCollection } from '../DataModel/collection';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { idFromUrl } from '../DataModel/resource';
import { schema } from '../DataModel/schema';
import { tables } from '../DataModel/tables';
import type { CollectingEventAttribute } from '../DataModel/types';
import type { FormType } from '../FormParse';
import { userInformation } from '../InitialContext/userInformation';
import { fetchUserPermissions } from '../Permissions';
import { hasTreeAccess } from '../Permissions/helpers';
import { QueryComboBox } from '../QueryComboBox';
import type { TypeSearch } from '../QueryComboBox/spec';
import { postProcessTypeSearch } from '../QueryComboBox/spec';

const hostTaxonTypeSearch = f.store<TypeSearch>(() =>
  defined(
    postProcessTypeSearch({
      name: localized('HostTaxon'),
      table: tables.Taxon,
      searchFields: ['fullName'],
      displayFields: ['fullName'],
      format: localized('%s'),
      formatter: localized('Taxon'),
      query: undefined,
    }),
    'Unable to parse host taxon type search'
  )
);

export function HostTaxon({
  resource,
  relationship,
  id,
  isRequired,
  formType,
}: {
  readonly resource: SpecifyResource<CollectingEventAttribute>;
  readonly relationship: string;
  readonly id: string | undefined;
  readonly isRequired: boolean;
  readonly formType: FormType;
}): JSX.Element | null {
  const [relation] = useAsyncState(
    React.useCallback(async () => {
      const { records } = await fetchCollection('CollectionRelType', {
        limit: 1,
        name: relationship,
        leftSideCollection: schema.domainLevelIds.collection,
        domainFilter: false,
      });
      const relation = records[0];
      const target = idFromUrl(relation?.rightSideCollection ?? '');
      if (target === undefined) return undefined;
      const available = userInformation.availableCollections.some(
        ({ id }) => id === target
      );
      if (available) await fetchUserPermissions(target);
      return {
        target,
        id: relation.id,
        canOpen: available && hasTreeAccess('Taxon', 'read', target),
      };
    }, [relationship]),
    false
  );
  return relation === undefined ? (
    <Input.Text isReadOnly />
  ) : hasTreeAccess('Taxon', 'read') ? (
    <QueryComboBox
      field={tables.CollectingEventAttribute.strictGetRelationship('hostTaxon')}
      forceCollection={relation.target}
      formType={formType}
      hasEditButton={relation.canOpen}
      hostTaxonRelationship={relation.canOpen ? undefined : relation.id}
      id={id}
      isRequired={isRequired}
      relatedTable={tables.Taxon}
      resource={resource}
      typeSearch={hostTaxonTypeSearch()}
    />
  ) : null;
}
