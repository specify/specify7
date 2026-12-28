/**
 * Fetch back-end pick lists and define front-end pick lists
 */

import type { LocalizedString } from 'typesafe-i18n';

import { commonText } from '../../localization/common';
import { formsText } from '../../localization/forms';
import { queryText } from '../../localization/query';
import { f } from '../../utils/functools';
import type { IR, R, RA, RR } from '../../utils/types';
import { months } from '../Atoms/Internationalization';
import { addMissingFields } from '../DataModel/addMissingFields';
import { fetchCollection } from '../DataModel/collection';
import { agentTypes, getField } from '../DataModel/helpers';
import type { SerializedResource, TableFields } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { deserializeResource } from '../DataModel/serializers';
import {
  genericTables,
  sortTablesByCaption,
  tables,
} from '../DataModel/tables';
import type { PickList, PickListItem, Tables } from '../DataModel/types';
import { getUiFormatters } from '../FieldFormatters';
import { hasToolPermission } from '../Permissions/helpers';

let pickLists: R<SpecifyResource<PickList> | undefined> = {};

// Unsafe, because pick lists might not be defined yet
export const unsafeGetPickLists = (): typeof pickLists => pickLists;

const agentTypePickListName = '_AgentTypeComboBox';
const agentTypeLabels: RR<keyof typeof agentTypes, LocalizedString> = {
  ORGANIZATION: formsText.organization(),
  PERSON: formsText.person(),
  OTHER: formsText.other(),
  GROUP: formsText.group(),
};

// Form XML can reference enum keys independently of the translated item titles.
const namedValues = f.store<IR<IR<number>>>(() => ({
  [agentTypePickListName]: agentTypes,
}));

export function resolvePickListValue(
  pickListName: string | undefined,
  value: string
): string {
  if (pickListName === undefined) return value;
  const storedValue = namedValues()[pickListName]?.[value.toUpperCase()];
  return storedValue?.toString() ?? value;
}

const pickListTypes = [
  formsText.userDefinedItems(),
  formsText.entireTable(),
  formsText.fieldFromTable(),
] as const;

const auditLogActions = [
  commonText.create(),
  commonText.update(),
  commonText.delete(),
  queryText.treeMerge(),
  queryText.treeMove(),
  queryText.treeSynonymize(),
  queryText.treeDesynonymize(),
  queryText.treeBulkMove(),
] as const;

const pickListSortTypes = f.store(() => [
  commonText.none(),
  getField(tables.PickListItem, 'title').label,
  commonText.ordinal(),
]);

export const userTypes = [
  'Manager',
  'FullAccess',
  'LimitedAccess',
  'Guest',
] as const;

export const collectionObjectGroupTypeTypes = [
  'Discrete',
  'Consolidated',
  'Drill Core',
] as const;

export const PickListTypes = {
  // Items are defined in the PickListItems table
  ITEMS: 0,
  // Items are defined from formatted rows in some table
  TABLE: 1,
  // Items are defined from a column in some table
  FIELDS: 2,
} as const;
export const createPickListItem = (
  // It's weird that value can be null, but that's what the data model says
  value: string | null,
  title: string
): SerializedResource<PickListItem> =>
  addMissingFields('PickListItem', {
    value: value ?? title,
    title: title ?? value,
    timestampCreated: new Date().toJSON(),
  });

export function definePicklist(
  name: string,
  items: RA<SerializedResource<PickListItem>>
): SpecifyResource<PickList> {
  const pickList = new tables.PickList.Resource(
    {},
    {
      noBusinessRules: true,
    }
  );
  pickList.set('name', name);
  pickList.set('readOnly', true);
  pickList.set('isSystem', true);
  pickList.set('type', PickListTypes.ITEMS);
  pickList.set('timestampCreated', new Date().toJSON());
  pickList.set('pickListItems', items);
  return pickList;
}

export const pickListTablesPickList = f.store(() =>
  definePicklist(
    '_TablesByName',
    sortTablesByCaption(Object.values(genericTables), ({ name }) => name).map(
      ({ name, label }) => createPickListItem(name.toLowerCase(), label)
    )
  )
);

export const monthsPickListName = '_Months';

export const monthsPickList = f.store(() =>
  definePicklist(
    monthsPickListName,
    months.map((title, index) =>
      createPickListItem((index + 1).toString(), title)
    )
  )
);

/**
 * Create front-end only pick lists
 *
 * @remarks
 * These have to be defined inside of a function rather than globally
 * because they depend on the data model being loaded
 *
 * Since pick list names must be unique, front-end only pick lists are prefixed
 * with "_". Since these pick lists are front-end only, it is safe to rename
 * them by simply replacing the usages in code if there are any.
 *
 * If a given field has a pick list assigned to it using the schema config,
 * that pick lists would take precedence
 *
 */
export const getFrontEndPickLists = f.store<{
  readonly [TABLE_NAME in keyof Tables]?: {
    readonly [FIELD_NAME in TableFields<
      Tables[TABLE_NAME]
    >]?: SpecifyResource<PickList>;
  };
}>(() => {
  const fullNameDirection = definePicklist('_fullNameDirection', [
    createPickListItem('-1', formsText.reverse()),
    createPickListItem('1', formsText.forward()),
  ]);

  // Like pickListTablesPickList, but indexed by tableId
  const tablesPickList = definePicklist(
    '_Tables',
    sortTablesByCaption(Object.values(genericTables), ({ name }) => name).map(
      ({ tableId, label }) => createPickListItem(tableId.toString(), label)
    )
  );

  const catalogNumberFormatters = definePicklist(
    '_CatalogNumberUIFormatters',
    Object.entries(getUiFormatters())
      .filter(
        ([_, formatter]) =>
          formatter.field ===
          tables.CollectionObject.strictGetLiteralField('catalogNumber')
      )
      .map(([formatterName, _]) =>
        createPickListItem(formatterName, formatterName)
      )
  );

  const frontEndPickLists = {
    Agent: {
      agentType: definePicklist(
        agentTypePickListName,
        Object.entries(agentTypes).map(([agentType, value]) =>
          createPickListItem(value.toString(), agentTypeLabels[agentType])
        )
      ),
    },
    SpAuditLog: {
      action: definePicklist(
        '_AuditLogAction',
        auditLogActions.map((title, index) =>
          createPickListItem(index.toString(), title)
        )
      ),
      tableNum: tablesPickList,
      parentTableNum: tablesPickList,
    },
    PickList: {
      type: definePicklist(
        '_PickListType',
        pickListTypes.map((title, index) =>
          createPickListItem(index.toString(), title)
        )
      ),
      tableName: pickListTablesPickList(),
      sortType: definePicklist(
        '_PickListSortType',
        pickListSortTypes().map((title, index) =>
          createPickListItem(index.toString(), title)
        )
      ),
    },
    SpecifyUser: {
      userType: definePicklist(
        '_UserType',
        userTypes.map((title) => createPickListItem(title, title))
      ),
    },
    CollectionObject: {
      age: definePicklist('_GeologicTimePeriod', [])
        .set('type', PickListTypes.FIELDS)
        .set('tableName', 'geologictimeperiod')
        .set('fieldName', 'name'),
    },
    GeographyTreeDef: { fullNameDirection },
    GeologicTimePeriodTreeDef: { fullNameDirection },
    TectonicUnitTreeDef: { fullNameDirection },
    LithoStratTreeDef: { fullNameDirection },
    StorageTreeDef: { fullNameDirection },
    TaxonTreeDef: { fullNameDirection },
    PrepType: {
      name: definePicklist('_PrepType', [])
        .set('type', PickListTypes.FIELDS)
        .set('tableName', 'preptype')
        .set('fieldName', 'name'),
    },
    CollectionObjectType: {
      name: definePicklist('_CollectionObjectType', [])
        .set('type', PickListTypes.FIELDS)
        .set('tableName', 'collectionobjecttype')
        .set('fieldName', 'name'),
      catalogNumberFormatName: catalogNumberFormatters,
    },
    CollectionObjectGroupType: {
      name: definePicklist('_CollectionObjectGroupType', [])
        .set('type', PickListTypes.FIELDS)
        .set('tableName', 'collectionobjectgrouptype')
        .set('fieldName', 'name'),
      type: definePicklist(
        '_CollectionObjectGroupTypeType',
        collectionObjectGroupTypeTypes.map((title) =>
          createPickListItem(title, title)
        )
      ),
    },
    CollectionRelType: {
      name: definePicklist('_CollectionRelType', [])
        .set('type', PickListTypes.FIELDS)
        .set('tableName', 'collectionreltype')
        .set('fieldName', 'name'),
    },
    SpAppResource: {
      mimeType: definePicklist(
        '_MimeType',
        [
          'application/json',
          'text/xml',
          'jrxml/label',
          'jrxml/report',
          'application/vnd.specify.dwca+xml',
        ].map((mimeType) => createPickListItem(mimeType, mimeType))
      ).set('readOnly', false),
    },
    Collection: {
      catalogNumFormatName: catalogNumberFormatters,
    },
  };

  pickLists = {
    ...pickLists,
    ...Object.fromEntries(
      Object.values(frontEndPickLists)
        .flatMap((entries) => Object.values(entries))
        .map((pickList) => [pickList.get('name'), pickList] as const)
    ),
  };

  return frontEndPickLists;
});

export const fetchPickLists = async (): Promise<
  IR<SpecifyResource<PickList> | undefined>
> =>
  (hasToolPermission('pickLists', 'read')
    ? fetchCollection('PickList', {
        domainFilter: true,
        limit: 0,
      }).then(({ records }) => records)
    : Promise.resolve([])
  ).then(async (records) => {
    getFrontEndPickLists();
    pickLists = {
      ...pickLists,
      ...Object.fromEntries(
        records.map(
          (pickList) => [pickList.name, deserializeResource(pickList)] as const
        )
      ),
    };
    return pickLists;
  });
