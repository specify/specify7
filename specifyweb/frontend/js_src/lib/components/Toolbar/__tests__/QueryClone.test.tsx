import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { commonText } from '../../../localization/common';
import { queryText } from '../../../localization/query';
import { requireContext } from '../../../tests/helpers';
import { overrideAjax } from '../../../tests/ajax';
import * as ajaxUtils from '../../../utils/ajax';
import { icons } from '../../Atoms/Icons';
import * as collection from '../../DataModel/collection';
import { addMissingFields } from '../../DataModel/addMissingFields';
import type { SpecifyResource } from '../../DataModel/legacyTypes';
import { serializeResource } from '../../DataModel/serializers';
import { tables } from '../../DataModel/tables';
import { userInformation } from '../../InitialContext/userInformation';
import type { SpQuery } from '../../DataModel/types';
import { LoadingContext } from '../../Core/Contexts';
import { UnloadProtectsContext } from '../../Router/UnloadProtect';
import * as errors from '../../Errors/Crash';
import * as permissions from '../../Permissions/helpers';
import * as preferenceHooks from '../../Preferences/Hooks';
import * as queryEdit from '../../QueryBuilder/Edit';
import * as queryRefresh from '../../QueryBuilder/useQueryRefresh';
import * as resourceViews from '../../Forms/ResourceView';
import { QueryList, QueryListDialog } from '../Query';
import {
  CreateQueryFolderDialog,
  MoveQueryToFolderDialog,
} from '../QueryFolderDialogs';
import { folderIconDisplayColor, type QueryFolder } from '../QueryFolderTree';

jest.mock('../../QueryBuilder/Save', () => ({
  ...jest.requireActual('../../QueryBuilder/Save'),
  cloneSharedQuery: jest.fn(),
}));

import { cloneSharedQuery } from '../../QueryBuilder/Save';
import { interactionsText } from '../../../localization/interactions';

const mockCloneSharedQuery = jest.mocked(cloneSharedQuery);

requireContext();

let savedFavoriteIds: number[] = [];
let sharedOwnedIds: number[] = [];
let sharedParent = false;
let folderSharingSettings: Pick<
  QueryFolder,
  'sharingGroup' | 'sharingScopeId' | 'sharingScopeName'
>;
beforeEach(() => {
  savedFavoriteIds = [];
  sharedOwnedIds = [];
  sharedParent = false;
  folderSharingSettings = {};
});
overrideAjax('/stored_query/shared-owned/', () => ({
  queryIds: [...sharedOwnedIds],
}));
overrideAjax('/stored_query/favorites/', () => ({
  queryIds: [...savedFavoriteIds],
}));
overrideAjax(
  '/stored_query/query/33/favorite/',
  () => {
    savedFavoriteIds = [...new Set([...savedFavoriteIds, 33])];
    return { queryId: 33 };
  },
  { method: 'POST' }
);
overrideAjax(
  '/stored_query/query/33/unfavorite/',
  () => {
    savedFavoriteIds = savedFavoriteIds.filter((id) => id !== 33);
    return { queryId: 33 };
  },
  { method: 'POST' }
);

const folderSharingPermissions = {
  groups: ['everyone', 'admins', 'division', 'discipline'],
  scopes: {
    collection: [
      { id: 44, name: 'Plants' },
      { id: 10, name: 'First collection' },
      { id: 11, name: 'Second collection' },
    ],
    division: [],
    discipline: [],
  },
} as const;

overrideAjax('/stored_query/folders/', () => ({
  sharingPermissions: userInformation.isadmin
    ? folderSharingPermissions
    : undefined,
  folders: [
    {
      id: 7,
      name: 'Parent',
      parentId: null,
      section: 'personal',
      ...(sharedParent ? { sharingGroup: 'everyone' } : folderSharingSettings),
    },
    { id: 9, name: 'Nested', parentId: 7, section: 'personal' },
    { id: 10, name: 'Grandchild', parentId: 9, section: 'personal' },
    { id: 11, name: 'Other parent', parentId: null, section: 'personal' },
    { id: 12, name: 'Other child', parentId: 11, section: 'personal' },
    { id: 20, name: 'Sharing parent', parentId: null, section: 'sharing' },
    { id: 21, name: 'Shared parent', parentId: null, section: 'shared' },
  ],
}));

overrideAjax('/stored_query/folders/7/sharing/', () => ({
  overwriteRevision: 'reviewed',
  ...folderSharingSettings,
}));
overrideAjax('/stored_query/folders/7/sharing/', {}, { method: 'PUT' });
overrideAjax(
  '/stored_query/folders/7/sharing/',
  { sharingGroup: null },
  { method: 'DELETE' }
);

afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

test('a late folder response updates its row while the latest sharing dialog stays open', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    userInformation,
    'isadmin'
  );
  Object.defineProperty(userInformation, 'isadmin', {
    configurable: true,
    value: true,
  });
  jest
    .spyOn(collection, 'fetchCollection')
    .mockResolvedValue({ records: [], totalCount: 0 });
  const ajax = jest.spyOn(ajaxUtils, 'ajax');
  try {
    render(
      <LoadingContext.Provider
        value={(promise): void => {
          void promise;
        }}
      >
        <UnloadProtectsContext.Provider value={[]}>
          <QueryListDialog
            newQueryUrl="/specify/query/new/"
            onClose={jest.fn()}
          >
            {({ children }) => children}
          </QueryListDialog>
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );
    const first = (await screen.findByText('Other parent')).closest('li')!;
    const latest = screen.getByText('Parent').closest('li')!;
    let finishFirst!: (response: ajaxUtils.AjaxResponseObject<unknown>) => void;
    ajax.mockReturnValueOnce(
      new Promise((resolve) => {
        finishFirst = resolve;
      })
    );
    for (const row of [first, latest]) {
      fireEvent.click(
        within(row).getAllByRole('button', { name: queryText.shareFolder() })[0]
      );
    }
    expect(await screen.findByRole('alert')).toHaveTextContent(
      queryText.folderSharingWarning()
    );
    await act(async () =>
      finishFirst({
        data: { sharingGroup: 'admins', overwriteRevision: null },
        status: 200,
        response: {} as Response,
      })
    );
    expect(
      within(first).getByRole('button', {
        name: queryText.manageFolderSharing(),
      })
    ).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(
      queryText.folderSharingWarning()
    );
  } finally {
    if (descriptor === undefined)
      Reflect.deleteProperty(userInformation, 'isadmin');
    else Object.defineProperty(userInformation, 'isadmin', descriptor);
  }
});

test.each(['none', 'grants changed', 'revoked'] as const)(
  'confirms folder sharing edits and revocation (concurrent change: %s)',
  checkFolderSharingConfirmation
);

async function checkFolderSharingConfirmation(
  concurrentChange: 'none' | 'grants changed' | 'revoked'
): Promise<void> {
  const concurrentRevoke = concurrentChange === 'revoked';
  const descriptor = Object.getOwnPropertyDescriptor(
    userInformation,
    'isadmin'
  );
  Object.defineProperty(userInformation, 'isadmin', {
    configurable: true,
    value: true,
  });
  const scope = serializeResource(
    new tables.Collection.Resource({ id: 44, collectionName: 'Plants' })
  );
  jest
    .spyOn(collection, 'fetchCollection')
    .mockImplementation(async (table) => ({
      records: table === 'Collection' ? [scope] : [],
      totalCount: table === 'Collection' ? 1 : 0,
    }));
  const ajax = jest.spyOn(ajaxUtils, 'ajax');
  try {
    render(
      <LoadingContext.Provider
        value={(promise): void => {
          void promise;
        }}
      >
        <UnloadProtectsContext.Provider value={[]}>
          <QueryListDialog
            newQueryUrl="/specify/query/new/"
            onClose={jest.fn()}
          >
            {({ children }) => children}
          </QueryListDialog>
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );
    const parentName = await screen.findByText('Parent');
    const parent = parentName.closest('li');
    if (parent === null) throw new Error('Parent folder missing');
    fireEvent.click(
      within(parent).getAllByRole('button', {
        name: queryText.shareFolder(),
      })[0]
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      queryText.folderSharingWarning()
    );
    fireEvent.click(screen.getByRole('button', { name: commonText.proceed() }));
    expect(
      screen.getByRole('button', { name: commonText.save() })
    ).toBeDisabled();
    fireEvent.click(
      screen.getByRole('radio', { name: queryText.shareWithAdmins() })
    );
    expect(
      screen.getByRole('button', { name: commonText.save() })
    ).toBeEnabled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: commonText.save() }));
    });
    folderSharingSettings = { sharingGroup: 'admins' };
    const manage = await screen.findByRole('button', {
      name: queryText.manageFolderSharing(),
    });
    expect(manage).toHaveClass('text-red-600');
    expect(
      within(parent).queryByText(queryText.sharingBadgeAdmins())
    ).toBeNull();
    fireEvent.click(within(parent).getByRole('button', { name: 'Parent' }));
    expect(screen.getByText(queryText.sharingBadgeAdmins())).toHaveAttribute(
      'title',
      queryText.sharedWithAdmins()
    );
    fireEvent.click(within(parent).getByRole('button', { name: 'Nested' }));
    expect(screen.getByText(queryText.sharingBadgeAdmins())).toHaveAttribute(
      'title',
      queryText.sharedWithAdmins()
    );
    fireEvent.click(manage);
    expect(
      await screen.findByRole('radio', { name: queryText.shareWithAdmins() })
    ).toBeChecked();
    expect(
      ajax.mock.calls.some(([, options]) => options?.method === 'DELETE')
    ).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: commonText.cancel() }));
    fireEvent.click(manage);
    const collectionHeading = await screen.findByRole('heading', {
      name: tables.Collection.label,
    });
    const collectionSection = collectionHeading.closest('section');
    if (collectionSection === null) throw new Error('Collection scope missing');
    fireEvent.click(
      within(collectionSection).getByRole('radio', {
        name: queryText.shareWithScope({ scopeName: 'Plants' }),
      })
    );
    fireEvent.click(screen.getByRole('button', { name: commonText.save() }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      queryText.folderSharingWarning()
    );
    if (concurrentChange !== 'none') {
      ajax.mockResolvedValueOnce({
        data: 'Folder sharing has changed.',
        status: 409,
        response: {} as Response,
      });
      let resolveReload!: (
        response: ajaxUtils.AjaxResponseObject<unknown>
      ) => void;
      ajax.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveReload = resolve;
        })
      );
      fireEvent.click(
        screen.getByRole('button', { name: commonText.proceed() })
      );
      expect(
        screen.getByRole('button', { name: commonText.proceed() })
      ).toBeDisabled();
      expect(ajax).toHaveBeenLastCalledWith(
        '/stored_query/folders/7/sharing/',
        expect.objectContaining({
          expectedErrors: [409],
          method: 'PUT',
          body: {
            expectedSharingGroup: 'admins',
            expectedSharingScopeId: null,
            sharingGroup: 'collection',
            sharingScopeId: 44,
            overwrite: true,
            overwriteRevision: 'reviewed',
          },
        })
      );
      await waitFor(() =>
        expect(ajax).toHaveBeenLastCalledWith(
          '/stored_query/folders/7/sharing/',
          expect.objectContaining({ waitForPendingGet: true })
        )
      );
      if (concurrentRevoke) folderSharingSettings = {};
      await act(async () => {
        resolveReload({
          data: {
            sharingGroup: concurrentRevoke ? null : 'admins',
            overwriteRevision: 'refreshed',
          },
          status: 200,
          response: {} as Response,
        });
      });
      expect(screen.getByRole('status')).toHaveTextContent(
        queryText.folderSharingConflict()
      );
      if (concurrentRevoke) {
        expect(
          screen.queryByRole('button', { name: queryText.revokeQuerySharing() })
        ).not.toBeInTheDocument();
        fireEvent.click(
          screen.getByRole('button', { name: commonText.proceed() })
        );
      }
      const currentAudience = screen.getByRole('radio', {
        name: concurrentRevoke
          ? queryText.shareWithEveryone()
          : queryText.shareWithAdmins(),
      });
      if (concurrentRevoke) {
        expect(currentAudience).not.toBeChecked();
        expect(
          screen.getByRole('button', { name: commonText.save() })
        ).toBeDisabled();
      } else expect(currentAudience).toBeChecked();
      expect(
        ajax.mock.calls.filter(([, options]) => options?.method === 'PUT')
      ).toHaveLength(2);
      fireEvent.click(
        await screen.findByRole('radio', {
          name: queryText.shareWithScope({ scopeName: 'Plants' }),
        })
      );
      if (concurrentRevoke)
        expect(
          screen.getByRole('button', { name: commonText.save() })
        ).toBeEnabled();
      if (!concurrentRevoke)
        fireEvent.click(
          screen.getByRole('button', { name: commonText.save() })
        );
    }
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', {
          name: concurrentRevoke ? commonText.save() : commonText.proceed(),
        })
      );
    });
    expect(ajax).toHaveBeenCalledWith(
      '/stored_query/folders/7/sharing/',
      expect.objectContaining({
        method: 'PUT',
        body: {
          expectedSharingGroup: concurrentRevoke ? null : 'admins',
          expectedSharingScopeId: null,
          sharingGroup: 'collection',
          sharingScopeId: 44,
          overwrite: true,
          overwriteRevision:
            concurrentChange === 'none' ? 'reviewed' : 'refreshed',
        },
      })
    );
    folderSharingSettings = {
      sharingGroup: 'collection',
      sharingScopeId: 44,
      sharingScopeName: 'Plants',
    };
    expect(screen.getByText('Plants')).toHaveAttribute(
      'title',
      queryText.sharedWithScope({ scopeName: 'Plants' })
    );
    fireEvent.click(
      screen.getByRole('button', { name: queryText.manageFolderSharing() })
    );
    expect(
      await screen.findByRole('radio', {
        name: queryText.shareWithScope({ scopeName: 'Plants' }),
      })
    ).toBeChecked();
    fireEvent.click(
      screen.getByRole('button', { name: queryText.revokeQuerySharing() })
    );
    expect(
      screen.getByText(queryText.revokeFolderSharingDescription())
    ).toBeVisible();
    expect(
      ajax.mock.calls.some(([, options]) => options?.method === 'DELETE')
    ).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: commonText.cancel() }));
    fireEvent.click(
      screen.getByRole('button', { name: queryText.manageFolderSharing() })
    );
    await screen.findByRole('radio', {
      name: queryText.shareWithScope({ scopeName: 'Plants' }),
    });
    fireEvent.click(
      screen.getByRole('button', { name: queryText.revokeQuerySharing() })
    );
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: queryText.revokeQuerySharing() })
      );
    });
    await waitFor(() =>
      expect(
        screen.queryByRole('button', {
          name: queryText.manageFolderSharing(),
        })
      ).not.toBeInTheDocument()
    );
    expect(ajax).toHaveBeenCalledWith(
      '/stored_query/folders/7/sharing/',
      expect.objectContaining({
        method: 'DELETE',
        body: {
          expectedSharingGroup: 'collection',
          expectedSharingScopeId: 44,
        },
      })
    );
  } finally {
    if (descriptor === undefined)
      Reflect.deleteProperty(userInformation, 'isadmin');
    else Object.defineProperty(userInformation, 'isadmin', descriptor);
  }
}

test.each([false, true])(
  'shows folder, favorite and archive icons in order (read-only: %s)',
  (isReadOnly) => {
    const handleMove = jest.fn();
    const query = new tables.SpQuery.Resource<SpQuery>({
      id: 33,
      name: 'Organized query',
      contextName: 'CollectionObject',
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: `/api/specify/specifyuser/${userInformation.id}/`,
    });
    render(
      <table>
        <tbody>
          <QueryList
            query={serializeResource(query)}
            isReadOnly={isReadOnly}
            cloneState={{ confirmClone: false, clonePending: false }}
            onCloneStateChange={jest.fn()}
            onMoveToFolder={handleMove}
          />
        </tbody>
      </table>
    );

    const cells = screen.getAllByRole('cell');
    const actions = cells[cells.length - 1];
    const folderIcon = within(actions).getByRole('button', {
      name: queryText.moveQueryToFolder({ queryName: query.get('name') }),
    });
    const favoriteIcon = within(actions).getByRole('button', {
      name: queryText.favoriteQuery({ queryName: query.get('name') }),
    });
    const archiveIcon = within(actions).getByRole('button', {
      name: queryText.archiveQuery({ queryName: query.get('name') }),
    });
    expect(folderIcon.nextElementSibling).toBe(favoriteIcon);
    expect(favoriteIcon.nextElementSibling).toBe(archiveIcon);
    expect(archiveIcon).toBe(actions.lastElementChild);
    expect(favoriteIcon.querySelector('svg')?.outerHTML).toBe(
      renderToStaticMarkup(icons.star)
    );
    expect(archiveIcon.querySelector('svg')?.outerHTML).toBe(
      renderToStaticMarkup(icons.archive)
    );
    expect(folderIcon.querySelector('svg')?.outerHTML).toBe(
      renderToStaticMarkup(icons.folder)
    );
    fireEvent.click(folderIcon);
    expect(handleMove).toHaveBeenCalledTimes(1);
    const edit = within(actions).queryByRole('button', {
      name: commonText.edit(),
    });
    if (isReadOnly) expect(edit).not.toBeInTheDocument();
    else {
      if (edit === null) throw new Error('Query edit button missing.');
      expect(edit).toBeVisible();
      expect(
        edit.compareDocumentPosition(folderIcon) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    }
  }
);

describe.each([
  ['personal', queryText.yourQueries(), 9, 'Nested'],
  ['shared', queryText.sharedQueries(), 21, 'Shared parent'],
] as const)('moving queries in %s', (section, label, folderId, folderName) => {
  let moved = false;
  overrideAjax(
    '/stored_query/query/33/folder/',
    () => {
      moved = true;
      return { queryId: 33, folderId, section };
    },
    {
      method: 'POST',
      body: {
        folderId,
        ...(section === 'personal'
          ? { sourceSharing: null, destinationSharing: null }
          : {}),
      },
    }
  );

  test('moves out of the main list and persists in the selected folder', async () => {
    moved = false;
    const queryName = 'Query to organize';
    const query = serializeResource(
      new tables.SpQuery.Resource<SpQuery>({
        id: 33,
        name: queryName,
        contextName: 'CollectionObject',
        contextTableId: tables.CollectionObject.tableId,
        specifyUser: `/api/specify/specifyuser/${section === 'shared' ? 2 : userInformation.id}/`,
      })
    );
    const fetch = jest
      .spyOn(collection, 'fetchCollection')
      .mockImplementation(async (_table, _filters, advancedFilters) => {
        const visible =
          (advancedFilters?.query_folder_section ?? 'personal') === section &&
          (advancedFilters?.query_folder_id === folderId
            ? moved
            : advancedFilters?.query_folder_id === undefined && !moved);
        return { records: visible ? [query] : [], totalCount: visible ? 1 : 0 };
      });
    const handleError = jest.fn();
    const view = (
      <LoadingContext.Provider
        value={(promise): void => {
          void promise.catch(handleError);
        }}
      >
        <UnloadProtectsContext.Provider value={[]}>
          <QueryListDialog
            newQueryUrl="/specify/query/new/"
            onClose={jest.fn()}
          >
            {({ children }) => children}
          </QueryListDialog>
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );
    const { unmount } = render(view);
    await screen.findByText('Parent');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: label }));
    });
    await screen.findByRole('link', { name: new RegExp(queryName) });
    fireEvent.click(
      screen.getByRole('button', {
        name: queryText.moveQueryToFolder({ queryName }),
      })
    );
    const move = screen.getByRole('button', { name: queryText.moveQuery() });
    expect(move).toBeDisabled();
    const select = screen.getByRole('combobox', { name: queryText.folders() });
    expect(
      within(select).getByRole('option', { name: new RegExp(folderName) })
    ).toBeInTheDocument();
    for (const otherName of [
      'Parent',
      'Sharing parent',
      'Shared parent',
    ].filter(
      (name) => name !== (section === 'personal' ? 'Parent' : folderName)
    )) {
      expect(
        within(select).queryByRole('option', { name: otherName })
      ).not.toBeInTheDocument();
    }
    fireEvent.change(select, { target: { value: String(folderId) } });
    fireEvent.click(move);
    await waitFor(() =>
      expect(
        screen.queryByRole('link', {
          name: new RegExp(queryName),
        })
      ).not.toBeInTheDocument()
    );
    expect(handleError).not.toHaveBeenCalled();

    const navigation = screen.getByRole('navigation', {
      name: queryText.queries(),
    });
    await act(async () => {
      fireEvent.click(
        within(navigation).getByRole('button', { name: folderName })
      );
    });
    expect(
      await screen.findByRole('link', { name: new RegExp(queryName) })
    ).toBeVisible();
    expect(fetch).toHaveBeenLastCalledWith(
      'SpQuery',
      expect.anything(),
      expect.objectContaining({
        query_folder_section: section,
        query_folder_id: folderId,
      }),
      expect.anything()
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: label }));
    });
    expect(
      screen.queryByRole('link', { name: new RegExp(queryName) })
    ).not.toBeInTheDocument();

    unmount();
    render(view);
    await screen.findByText('Parent');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: label }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: folderName }));
    });
    expect(
      await screen.findByRole('link', { name: new RegExp(queryName) })
    ).toBeVisible();
  });
});

describe('moving shared queries to the main list', () => {
  let inMainList = false;
  overrideAjax(
    '/stored_query/query/33/folder/',
    () => {
      inMainList = true;
      return { queryId: 33, folderId: null, section: 'shared' };
    },
    {
      method: 'POST',
      body: { folderId: null, section: 'shared' },
    }
  );

  test('removes a query from its folder and returns it to Shared Queries', async () => {
    inMainList = false;
    const queryName = 'Query to return to Shared Queries';
    const query = serializeResource(
      new tables.SpQuery.Resource<SpQuery>({
        id: 33,
        name: queryName,
        contextName: 'CollectionObject',
        contextTableId: tables.CollectionObject.tableId,
        specifyUser: '/api/specify/specifyuser/2/',
      })
    );
    const fetch = jest
      .spyOn(collection, 'fetchCollection')
      .mockImplementation(async (_table, _filters, advancedFilters) => {
        const inFolder =
          advancedFilters?.query_folder_section === 'shared' &&
          advancedFilters.query_folder_id === 21;
        const inMain =
          advancedFilters?.query_folder_section === 'shared' &&
          advancedFilters.query_folder_id === undefined;
        const visible = (inFolder && !inMainList) || (inMain && inMainList);
        return { records: visible ? [query] : [], totalCount: visible ? 1 : 0 };
      });
    const ajax = jest.spyOn(ajaxUtils, 'ajax');
    const handleError = jest.fn();
    render(
      <LoadingContext.Provider
        value={(promise): void => {
          void promise.catch(handleError);
        }}
      >
        <UnloadProtectsContext.Provider value={[]}>
          <QueryListDialog
            newQueryUrl="/specify/query/new/"
            onClose={jest.fn()}
          >
            {({ children }) => children}
          </QueryListDialog>
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );
    await screen.findByText('Parent');
    const navigation = screen.getByRole('navigation', {
      name: queryText.queries(),
    });
    await act(async () => {
      fireEvent.click(
        within(navigation).getByRole('button', {
          name: queryText.sharedQueries(),
        })
      );
    });
    await act(async () => {
      fireEvent.click(
        within(navigation).getByRole('button', { name: 'Shared parent' })
      );
    });
    await screen.findByRole('link', { name: new RegExp(queryName) });
    fireEvent.click(
      screen.getByRole('button', {
        name: queryText.moveQueryToFolder({ queryName }),
      })
    );
    const select = screen.getByRole('combobox', {
      name: queryText.folders(),
    });
    expect(
      within(select).getByRole('option', {
        name: queryText.sharedQueries(),
      })
    ).toBeInTheDocument();
    fireEvent.change(select, { target: { value: 'shared-main' } });
    fireEvent.click(
      screen.getByRole('button', { name: queryText.moveQuery() })
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('link', { name: new RegExp(queryName) })
      ).not.toBeInTheDocument()
    );
    await act(async () => {
      fireEvent.click(
        within(navigation).getByRole('button', {
          name: queryText.sharedQueries(),
        })
      );
    });
    expect(
      await screen.findByRole('link', { name: new RegExp(queryName) })
    ).toBeVisible();
    expect(ajax).toHaveBeenCalledWith(
      '/stored_query/query/33/folder/',
      expect.objectContaining({
        method: 'POST',
        body: { folderId: null, section: 'shared' },
      })
    );
    expect(handleError).not.toHaveBeenCalled();
    const lastFetch = fetch.mock.calls[fetch.mock.calls.length - 1];
    if (lastFetch === undefined) throw new Error('Query was not refreshed.');
    expect(lastFetch[2]).toEqual(
      expect.objectContaining({
        query_archive: 'false',
        query_folder_section: 'shared',
        query_sharing: 'shared',
      })
    );
    expect(lastFetch[2]).not.toHaveProperty('query_folder_id');
  });
});

test('a failed move keeps the query in its list and allows retrying', async () => {
  const queryName = 'Query with failed move';
  const query = serializeResource(
    new tables.SpQuery.Resource<SpQuery>({
      id: 34,
      name: queryName,
      contextName: 'CollectionObject',
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: `/api/specify/specifyuser/${userInformation.id}/`,
    })
  );
  const fetch = jest
    .spyOn(collection, 'fetchCollection')
    .mockResolvedValue({ records: [query], totalCount: 1 });
  const handleError = jest.fn();
  render(
    <LoadingContext.Provider
      value={(promise): void => {
        void promise.catch(handleError);
      }}
    >
      <UnloadProtectsContext.Provider value={[]}>
        <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
          {({ children }) => children}
        </QueryListDialog>
      </UnloadProtectsContext.Provider>
    </LoadingContext.Provider>
  );
  await screen.findByText('Parent');
  await screen.findByRole('link', { name: new RegExp(queryName) });
  fireEvent.click(
    screen.getByRole('button', {
      name: queryText.moveQueryToFolder({ queryName }),
    })
  );
  fireEvent.change(
    screen.getByRole('combobox', { name: queryText.folders() }),
    {
      target: { value: '9' },
    }
  );
  const error = new Error('Move failed');
  jest.spyOn(ajaxUtils, 'ajax').mockRejectedValueOnce(error);
  fireEvent.click(screen.getByRole('button', { name: queryText.moveQuery() }));
  await waitFor(() => expect(handleError).toHaveBeenCalledWith(error));
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: queryText.moveQuery() })
    ).toBeEnabled()
  );
  expect(
    screen.getByRole('link', { name: new RegExp(queryName) })
  ).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(1);
});

test.each([true, false])(
  'refreshes favorite markers on focus (initial favorite: %s)',
  async (initiallyFavorite) => {
    const query = serializeResource(
      new tables.SpQuery.Resource<SpQuery>({
        id: 33,
        name: 'Favorite query',
        contextTableId: tables.CollectionObject.tableId,
        specifyUser: userInformation.resource_uri,
      })
    );
    savedFavoriteIds = initiallyFavorite ? [query.id] : [];
    jest.spyOn(collection, 'fetchCollection').mockResolvedValue({
      records: [query],
      totalCount: 1,
    });
    const ajax = jest.spyOn(ajaxUtils, 'ajax');
    render(
      <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
        {({ children }) => children}
      </QueryListDialog>
    );
    const initialStar = await screen.findByRole('button', {
      name: initiallyFavorite
        ? queryText.favoritedQuery({ queryName: query.name })
        : queryText.favoriteQuery({ queryName: query.name }),
    });
    await waitFor(() =>
      expect(initialStar).toHaveAttribute(
        'aria-pressed',
        String(initiallyFavorite)
      )
    );
    savedFavoriteIds = initiallyFavorite ? [] : [query.id];
    await act(async () => fireEvent(window, new Event('focus')));
    const refreshedStar = await screen.findByRole('button', {
      name: initiallyFavorite
        ? queryText.favoriteQuery({ queryName: query.name })
        : queryText.favoritedQuery({ queryName: query.name }),
    });
    expect(refreshedStar).toHaveAttribute(
      'aria-pressed',
      String(!initiallyFavorite)
    );
    if (initiallyFavorite) expect(refreshedStar).toBeEnabled();
    expect(ajax).toHaveBeenCalledWith(
      '/stored_query/favorites/',
      expect.objectContaining({ waitForPendingGet: true })
    );
  }
);

test('refreshes the query list after favoriting while keeping its rows mounted', async () => {
  const query = serializeResource(
    new tables.SpQuery.Resource<SpQuery>({
      id: 33,
      name: 'Favorite query',
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: userInformation.resource_uri,
    })
  );
  let releaseRefresh!: () => void;
  const refreshGate = new Promise<void>((resolve) => {
    releaseRefresh = resolve;
  });
  let fetchCount = 0;
  const fetch = jest
    .spyOn(collection, 'fetchCollection')
    .mockImplementation(async () => {
      fetchCount += 1;
      if (fetchCount > 1) await refreshGate;
      return { records: [query], totalCount: 1 };
    });
  render(
    <LoadingContext.Provider
      value={(promise): void => {
        void promise;
      }}
    >
      <UnloadProtectsContext.Provider value={[]}>
        <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
          {({ children }) => children}
        </QueryListDialog>
      </UnloadProtectsContext.Provider>
    </LoadingContext.Provider>
  );
  const row = await screen.findByRole('link', {
    name: new RegExp(query.name),
  });
  const favorite = await screen.findByRole('button', {
    name: queryText.favoriteQuery({ queryName: query.name }),
  });
  await waitFor(() => expect(favorite).toBeEnabled());

  fireEvent.click(favorite);
  try {
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('link', { name: new RegExp(query.name) })).toBe(
      row
    );
    expect(fetch.mock.calls[1]?.[3]).toEqual(
      expect.objectContaining({ waitForPendingGet: true })
    );
    expect(
      screen.getByRole('button', {
        name: queryText.favoritedQuery({ queryName: query.name }),
      })
    ).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await act(async () => releaseRefresh());
  }
});

test('refreshes folder sharing on focus for the tree and move dialog', async () => {
  const query = serializeResource(
    new tables.SpQuery.Resource<SpQuery>({
      id: 33,
      name: 'Query to move',
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: userInformation.resource_uri,
    })
  );
  jest.spyOn(collection, 'fetchCollection').mockResolvedValue({
    records: [query],
    totalCount: 1,
  });
  const ajax = jest.spyOn(ajaxUtils, 'ajax');
  render(
    <UnloadProtectsContext.Provider value={[]}>
      <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
        {({ children }) => children}
      </QueryListDialog>
    </UnloadProtectsContext.Provider>
  );
  await screen.findByText('Parent');
  sharedParent = true;
  await act(async () => fireEvent(window, new Event('focus')));
  const parent = screen.getByText('Parent').closest('li');
  if (parent === null) throw new Error('Parent folder missing');
  expect(
    within(parent).getByRole('button', {
      name: queryText.manageFolderSharing(),
    })
  ).toBeVisible();
  expect(ajax).toHaveBeenCalledWith(
    '/stored_query/folders/',
    expect.objectContaining({ waitForPendingGet: true })
  );
  const move = screen.getByRole('button', {
    name: queryText.moveQueryToFolder({ queryName: query.name }),
  });
  await waitFor(() => expect(move).toBeEnabled());
  fireEvent.click(move);
  fireEvent.change(
    screen.getByRole('combobox', { name: queryText.folders() }),
    {
      target: { value: '9' },
    }
  );
  expect(
    screen.getByText(/destination audience: shared with everyone/i)
  ).toBeVisible();
});

test.each([false, true])(
  'a favorite refresh started before a local change cannot undo it (removing: %s)',
  async (removing) => {
    const query = serializeResource(
      new tables.SpQuery.Resource<SpQuery>({
        id: 33,
        name: 'Local favorite',
        contextTableId: tables.CollectionObject.tableId,
        specifyUser: userInformation.resource_uri,
      })
    );
    savedFavoriteIds = removing ? [query.id] : [];
    jest.spyOn(collection, 'fetchCollection').mockResolvedValue({
      records: [query],
      totalCount: 1,
    });
    render(
      <LoadingContext.Provider
        value={(promise): void => {
          void promise;
        }}
      >
        <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
          {({ children }) => children}
        </QueryListDialog>
      </LoadingContext.Provider>
    );
    await screen.findByText('Parent');
    if (removing)
      fireEvent.click(
        screen.getByRole('button', { name: queryText.favorites() })
      );
    const star = await screen.findByRole('button', {
      name: removing
        ? queryText.removeFavoriteQuery({ queryName: query.name })
        : queryText.favoriteQuery({ queryName: query.name }),
    });
    await waitFor(() => expect(star).toBeEnabled());

    let release!: () => void;
    let captured!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const oldResponseCaptured = new Promise<void>((resolve) => {
      captured = resolve;
    });
    const originalAjax = ajaxUtils.ajax;
    let holdNext = true;
    jest.spyOn(ajaxUtils, 'ajax').mockImplementation((url, options) => {
      const request = originalAjax(url, options);
      if (url !== '/stored_query/favorites/' || !holdNext) return request;
      holdNext = false;
      return request.then(async (response) => {
        captured();
        await gate;
        return response;
      });
    });
    try {
      await act(async () => fireEvent(window, new Event('focus')));
      await oldResponseCaptured;
      await act(async () => fireEvent.click(star));
      await waitFor(() =>
        expect(savedFavoriteIds).toEqual(removing ? [] : [query.id])
      );
      if (removing)
        await act(async () =>
          fireEvent.click(
            screen.getByRole('button', { name: queryText.yourQueries() })
          )
        );
      const expectedName = removing
        ? queryText.favoriteQuery({ queryName: query.name })
        : queryText.favoritedQuery({ queryName: query.name });
      await screen.findByRole('button', { name: expectedName });
      await act(async () => release());
      const finalStar = screen.getByRole('button', { name: expectedName });
      expect(finalStar).toHaveAttribute('aria-pressed', String(!removing));
      if (removing) expect(finalStar).toBeEnabled();
    } finally {
      release();
    }
  }
);

test('favorites include queries from folders and different types and persist after reopening', async () => {
  const owned = serializeResource(
    new tables.SpQuery.Resource<SpQuery>({
      id: 34,
      name: 'Owned favorite',
      contextName: 'CollectionObject',
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: `/api/specify/specifyuser/${userInformation.id}/`,
    })
  );
  const shared = serializeResource(
    new tables.SpQuery.Resource<SpQuery>({
      id: 33,
      name: 'Shared favorite',
      contextName: 'CollectionObject',
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: `/api/specify/specifyuser/${userInformation.id + 1}/`,
    })
  );
  savedFavoriteIds = [owned.id];
  const fetch = jest
    .spyOn(collection, 'fetchCollection')
    .mockImplementation(async (_table, _filters, advanced) => {
      const records =
        advanced?.query_favorites === 'true'
          ? [owned, shared].filter((query) =>
              savedFavoriteIds.includes(query.id)
            )
          : advanced?.query_folder_section === 'shared' &&
              advanced.query_folder_id === 21
            ? [shared]
            : [];
      return { records, totalCount: records.length };
    });
  const handleError = jest.fn();
  const view = (
    <LoadingContext.Provider
      value={(promise): void => {
        void promise.catch(handleError);
      }}
    >
      <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
        {({ children }) => children}
      </QueryListDialog>
    </LoadingContext.Provider>
  );
  const { unmount } = render(view);
  await screen.findByText('Parent');
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: queryText.sharedQueries() })
    );
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Shared parent' }));
  });
  const star = screen.getByRole('button', {
    name: queryText.favoriteQuery({ queryName: shared.name }),
  });
  await waitFor(() => expect(star).toBeEnabled());
  fireEvent.click(star);
  await waitFor(() => expect(star).toHaveAttribute('aria-pressed', 'true'));
  expect(star).toBeDisabled();
  expect(screen.getByRole('link', { name: /Shared favorite/ })).toBeVisible();
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: queryText.favorites() })
    );
  });
  expect(screen.getByRole('link', { name: /Owned favorite/ })).toBeVisible();
  expect(screen.getByRole('link', { name: /Shared favorite/ })).toBeVisible();
  expect(
    screen.getByRole('button', { name: queryText.favorites() })
  ).toHaveAttribute('aria-current', 'page');
  expect(fetch.mock.calls.at(-1)?.[2]).toEqual({
    query_favorites: 'true',
    query_archive: 'false',
  });
  expect(fetch.mock.calls.at(-1)?.[1]).not.toHaveProperty('specifyUser');

  unmount();
  render(view);
  await screen.findByText('Parent');
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: queryText.favorites() })
    );
  });
  expect(screen.getByRole('link', { name: /Owned favorite/ })).toBeVisible();
  expect(
    screen.getByRole('button', {
      name: queryText.removeFavoriteQuery({ queryName: shared.name }),
    })
  ).toHaveAttribute('aria-pressed', 'true');
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', {
        name: queryText.removeFavoriteQuery({ queryName: shared.name }),
      })
    );
  });
  expect(
    await screen.findByRole('link', { name: /Owned favorite/ })
  ).toBeVisible();
  expect(
    screen.queryByRole('link', { name: /Shared favorite/ })
  ).not.toBeInTheDocument();
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: queryText.sharedQueries() })
    );
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Shared parent' }));
  });
  expect(screen.getByRole('link', { name: /Shared favorite/ })).toBeVisible();
  expect(
    screen.getByRole('button', {
      name: queryText.favoriteQuery({ queryName: shared.name }),
    })
  ).toHaveAttribute('aria-pressed', 'false');
  await act(async () => {
    fireEvent.click(
      screen.getByRole('button', { name: queryText.yourQueries() })
    );
  });
  expect(
    screen.getByRole('button', { name: queryText.favorites() })
  ).not.toHaveAttribute('aria-current');
  expect(
    screen.queryByRole('link', { name: /Owned favorite/ })
  ).not.toBeInTheDocument();
  expect(handleError).not.toHaveBeenCalled();
});

test.each([false, true])(
  'a failed favorite request preserves its status (removing: %s)',
  async (removing) => {
    const queryName = 'Favorite failure';
    const query = serializeResource(
      new tables.SpQuery.Resource<SpQuery>({
        id: 34,
        name: queryName,
        contextName: 'CollectionObject',
        contextTableId: tables.CollectionObject.tableId,
        specifyUser: `/api/specify/specifyuser/${userInformation.id}/`,
      })
    );
    jest
      .spyOn(collection, 'fetchCollection')
      .mockResolvedValue({ records: [query], totalCount: 1 });
    const handleError = jest.fn();
    if (removing) savedFavoriteIds = [query.id];
    render(
      <LoadingContext.Provider
        value={(promise): void => {
          void promise.catch(handleError);
        }}
      >
        <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
          {({ children }) => children}
        </QueryListDialog>
      </LoadingContext.Provider>
    );
    if (removing) {
      await screen.findByText('Parent');
      await act(async () => {
        fireEvent.click(
          screen.getByRole('button', { name: queryText.favorites() })
        );
      });
    }
    const star = await screen.findByRole('button', {
      name: removing
        ? queryText.removeFavoriteQuery({ queryName })
        : queryText.favoriteQuery({ queryName }),
    });
    await waitFor(() => expect(star).toBeEnabled());
    const error = new Error('Favorite failed');
    jest.spyOn(ajaxUtils, 'ajax').mockRejectedValueOnce(error);
    fireEvent.click(star);
    await waitFor(() => expect(handleError).toHaveBeenCalledWith(error));
    await waitFor(() => expect(star).toBeEnabled());
    expect(star).toHaveAttribute('aria-pressed', String(removing));
    expect(
      screen.getByRole('link', { name: /Favorite failure/ })
    ).toBeVisible();
  }
);

describe('archiving personal queries', () => {
  const section = 'personal';
  const label = queryText.yourQueries();
  const folderName = 'Parent';
  let archived = false;
  overrideAjax(
    '/stored_query/query/33/archive/',
    () => {
      archived = true;
      savedFavoriteIds = savedFavoriteIds.filter((id) => id !== 33);
      return { queryId: 33 };
    },
    { method: 'POST' }
  );
  overrideAjax(
    '/stored_query/query/33/restore/',
    () => {
      archived = false;
      return { queryId: 33 };
    },
    { method: 'POST' }
  );

  test('removes the query from normal lists and persists in Archive', async () => {
    archived = false;
    const queryName = 'Query to archive';
    const query = serializeResource(
      new tables.SpQuery.Resource<SpQuery>({
        id: 33,
        name: queryName,
        contextName: 'CollectionObject',
        contextTableId: tables.CollectionObject.tableId,
        specifyUser: `/api/specify/specifyuser/${userInformation.id}/`,
      })
    );
    savedFavoriteIds = [query.id];
    const fetch = jest
      .spyOn(collection, 'fetchCollection')
      .mockImplementation(async (_table, _filters, advanced) => {
        const visible =
          advanced?.query_archive === 'true'
            ? archived
            : !archived &&
              advanced?.query_folder_id === undefined &&
              ((advanced?.query_folder_section ?? 'personal') === section ||
                advanced?.query_favorites === 'true');
        return { records: visible ? [query] : [], totalCount: visible ? 1 : 0 };
      });
    const handleError = jest.fn();
    const view = (
      <LoadingContext.Provider
        value={(promise): void => {
          void promise.catch(handleError);
        }}
      >
        <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
          {({ children }) => children}
        </QueryListDialog>
      </LoadingContext.Provider>
    );
    const { unmount } = render(view);
    await screen.findByText('Parent');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: label }));
    });
    const box = screen.getByRole('button', {
      name: queryText.archiveQuery({ queryName }),
    });
    expect(box).toBeEnabled();
    fireEvent.click(box);
    await waitFor(() =>
      expect(
        screen.queryByRole('link', {
          name: new RegExp(queryName),
        })
      ).not.toBeInTheDocument()
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: folderName }));
    });
    expect(
      screen.queryByRole('link', { name: new RegExp(queryName) })
    ).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: queryText.favorites() })
      );
    });
    expect(
      screen.queryByRole('link', { name: new RegExp(queryName) })
    ).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: queryText.archive() })
      );
    });
    expect(
      screen.getByRole('link', { name: new RegExp(queryName) })
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: queryText.archive() })
    ).toHaveAttribute('aria-current', 'page');
    expect(
      screen.getByRole('button', {
        name: queryText.restoreQuery({ queryName }),
      })
    ).toBeEnabled();
    expect(
      screen
        .getByRole('button', {
          name: queryText.restoreQuery({ queryName }),
        })
        .querySelector('svg')?.outerHTML
    ).toBe(renderToStaticMarkup(icons.restore));
    const archivedStar = screen.getByRole('button', {
      name: queryText.favoriteQuery({ queryName }),
    });
    expect(archivedStar).toBeDisabled();
    expect(archivedStar).toHaveAttribute('aria-pressed', 'false');
    expect(fetch.mock.calls.at(-1)?.[2]).toEqual({ query_archive: 'true' });
    unmount();
    render(view);
    await screen.findByText('Parent');
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: queryText.archive() })
      );
    });
    expect(
      screen.getByRole('link', { name: new RegExp(queryName) })
    ).toBeVisible();
    expect(
      screen.getByRole('button', {
        name: queryText.favoriteQuery({ queryName }),
      })
    ).toBeDisabled();
    fireEvent.click(
      screen.getByRole('button', {
        name: queryText.restoreQuery({ queryName }),
      })
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('link', {
          name: new RegExp(queryName),
        })
      ).not.toBeInTheDocument()
    );
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: queryText.yourQueries() })
      );
    });
    expect(
      screen.getByRole('link', { name: new RegExp(queryName) })
    ).toBeVisible();
    expect(fetch.mock.calls.at(-1)?.[2]).toEqual({
      query_archive: 'false',
      query_folder_section: 'personal',
      query_sharing: 'owned',
    });
    expect(handleError).not.toHaveBeenCalled();
  });
});

test('owned shared queries appear in Your Queries with sharing indicators', async () => {
  const queryName = 'Owned sharing query';
  const query = serializeResource(
    new tables.SpQuery.Resource<SpQuery>({
      id: 33,
      name: queryName,
      contextName: 'CollectionObject',
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: `/api/specify/specifyuser/${userInformation.id}/`,
    })
  );
  const groupedQuery = serializeResource(
    new tables.SpQuery.Resource<SpQuery>({
      id: 34,
      name: 'Folder shared query',
      contextName: 'CollectionObject',
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: `/api/specify/specifyuser/${userInformation.id}/`,
    })
  );
  const privateQuery = serializeResource(
    new tables.SpQuery.Resource<SpQuery>({
      id: 35,
      name: 'Private query',
      contextName: 'CollectionObject',
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: `/api/specify/specifyuser/${userInformation.id}/`,
    })
  );
  sharedOwnedIds = [query.id, groupedQuery.id];
  jest.spyOn(collection, 'fetchCollection').mockResolvedValue({
    records: [query, groupedQuery, privateQuery],
    totalCount: 3,
  });
  render(
    <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
      {({ children }) => children}
    </QueryListDialog>
  );
  await screen.findByText('Parent');
  expect(
    screen.queryByRole('button', { name: queryText.queriesIShare() })
  ).toBeNull();
  await waitFor(() =>
    expect(
      screen.getAllByRole('img', { name: queryText.queryIsShared() })
    ).toHaveLength(2)
  );
  for (const name of [queryName, groupedQuery.name]) {
    const row = screen
      .getByRole('link', { name: new RegExp(name) })
      .closest('tr');
    if (row === null) throw new Error('Query row missing');
    expect(
      within(row).getByRole('img', { name: queryText.queryIsShared() })
    ).toBeVisible();
  }
  const privateRow = screen
    .getByRole('link', { name: /Private query/ })
    .closest('tr');
  if (privateRow === null) throw new Error('Private query row missing');
  expect(
    within(privateRow).queryByRole('img', { name: queryText.queryIsShared() })
  ).toBeNull();
  expect(
    screen.getByRole('button', {
      name: queryText.archiveQuery({ queryName }),
    })
  ).toBeDisabled();
});

test('refreshes the sharing indicator after individual sharing changes', async () => {
  const query = serializeResource(
    new tables.SpQuery.Resource<SpQuery>({
      id: 33,
      name: 'Updated query',
      contextName: 'CollectionObject',
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: `/api/specify/specifyuser/${userInformation.id}/`,
    })
  );
  jest.spyOn(collection, 'fetchCollection').mockResolvedValue({
    records: [query],
    totalCount: 1,
  });
  jest.spyOn(queryRefresh, 'useQueryRefresh').mockReturnValue({
    savedQuery: { current: query },
    refreshQuery: jest.fn(),
    conflictDialog: null,
  });
  jest
    .spyOn(queryEdit, 'QueryEditButton')
    .mockImplementation(({ onRefresh }) => (
      <button type="button" onClick={() => onRefresh()}>
        Update sharing
      </button>
    ));
  render(
    <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
      {({ children }) => children}
    </QueryListDialog>
  );
  const archive = await screen.findByRole('button', {
    name: queryText.archiveQuery({ queryName: query.name }),
  });
  await waitFor(() => expect(archive).toBeEnabled());
  expect(
    screen.queryByRole('img', { name: queryText.queryIsShared() })
  ).toBeNull();
  sharedOwnedIds = [query.id];
  fireEvent.click(screen.getByRole('button', { name: 'Update sharing' }));
  await screen.findByRole('img', { name: queryText.queryIsShared() });
  expect(archive).toBeDisabled();
  sharedOwnedIds = [];
  fireEvent.click(screen.getByRole('button', { name: 'Update sharing' }));
  await waitFor(() => expect(archive).toBeEnabled());
  expect(
    screen.queryByRole('img', { name: queryText.queryIsShared() })
  ).toBeNull();
});

describe('moving an individually shared query into a shared folder', () => {
  overrideAjax(
    '/stored_query/query/33/folder/',
    { queryId: 33, folderId: 9, section: 'personal' },
    { method: 'POST' }
  );

  test.each([false, true])(
    'reloads sharing after a move conflict and requires a new review (initial shared folder: %s)',
    async (initiallySharedFolder) => {
      sharedParent = initiallySharedFolder;
      const query = serializeResource(
        new tables.SpQuery.Resource<SpQuery>({
          id: 33,
          name: 'Conflicting move',
          contextTableId: tables.CollectionObject.tableId,
          specifyUser: userInformation.resource_uri,
        })
      );
      jest.spyOn(collection, 'fetchCollection').mockResolvedValue({
        records: [query],
        totalCount: 1,
      });
      const ajax = jest.spyOn(ajaxUtils, 'ajax');
      const handleError = jest.fn();
      render(
        <LoadingContext.Provider
          value={(promise): void => {
            void promise.catch(handleError);
          }}
        >
          <UnloadProtectsContext.Provider value={[]}>
            <QueryListDialog
              newQueryUrl="/specify/query/new/"
              onClose={jest.fn()}
            >
              {({ children }) => children}
            </QueryListDialog>
          </UnloadProtectsContext.Provider>
        </LoadingContext.Provider>
      );
      const moveButton = await screen.findByRole('button', {
        name: queryText.moveQueryToFolder({ queryName: query.name }),
      });
      await waitFor(() => expect(moveButton).toBeEnabled());
      fireEvent.click(moveButton);
      fireEvent.change(
        screen.getByRole('combobox', { name: queryText.folders() }),
        { target: { value: '9' } }
      );
      sharedParent = true;
      sharedOwnedIds = [33];
      let resolveSharing!: (
        response: ajaxUtils.AjaxResponseObject<unknown>
      ) => void;
      const overwriteConflict = {
        data: 'Sharing conflict',
        status: 409,
        response: new Response(null, {
          headers: { 'X-Overwrite-Revision': 'reviewed' },
        }),
      };
      ajax.mockResolvedValueOnce(
        initiallySharedFolder
          ? overwriteConflict
          : {
              data: 'Sharing conflict',
              status: 409,
              response: new Response(null, {
                headers: { 'X-Source-Sharing-Id': 'null' },
              }),
            }
      );
      ajax.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSharing = resolve;
        })
      );
      fireEvent.click(
        screen.getByRole('button', { name: queryText.moveQuery() })
      );
      if (initiallySharedFolder)
        expect(screen.getByRole('alert')).toHaveTextContent(
          queryText.queryMoveAudienceWarning()
        );

      if (initiallySharedFolder)
        fireEvent.click(
          screen.getByRole('button', { name: commonText.proceed() })
        );

      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent(
          queryText.queryMoveConflict()
        )
      );
      await waitFor(() =>
        expect(
          screen.getByRole('combobox', { name: queryText.folders() })
        ).toBeDisabled()
      );
      await act(async () => {
        resolveSharing({
          data: { queryIds: [33] },
          status: 200,
          response: {} as Response,
        });
      });
      await screen.findByRole('img', { name: queryText.queryIsShared() });
      const select = await screen.findByRole('combobox', {
        name: queryText.folders(),
      });
      await waitFor(() => expect(select).toBeEnabled());
      expect(select).toHaveValue('');
      const moveCalls = () =>
        ajax.mock.calls.filter(
          ([url, options]) =>
            url === '/stored_query/query/33/folder/' &&
            options.method === 'POST'
        );
      expect(moveCalls()).toHaveLength(1);
      expect(moveCalls()[0][1].body).toEqual({
        folderId: 9,
        sourceSharing: null,
        destinationSharing: initiallySharedFolder
          ? { id: 7, group: 'everyone', scopeId: null }
          : null,
      });
      expect(moveCalls()[0][1].expectedErrors).toContain(409);
      expect(ajax).toHaveBeenCalledWith(
        '/stored_query/folders/',
        expect.objectContaining({ waitForPendingGet: true })
      );
      expect(ajax).toHaveBeenCalledWith(
        '/stored_query/shared-owned/',
        expect.objectContaining({ waitForPendingGet: true })
      );
      fireEvent.change(select, { target: { value: '9' } });
      fireEvent.click(
        screen.getByRole('button', { name: queryText.moveQuery() })
      );
      expect(screen.getAllByRole('alert')[1]).toHaveTextContent(
        queryText.folderSharingWarning()
      );
      expect(moveCalls()).toHaveLength(1);
      if (initiallySharedFolder) {
        await act(async () => {
          fireEvent.click(
            screen.getByRole('button', { name: commonText.proceed() })
          );
        });
        expect(moveCalls()).toHaveLength(2);
        expect(moveCalls()[1][1].body).toEqual({
          folderId: 9,
          sourceSharing: null,
          destinationSharing: { id: 7, group: 'everyone', scopeId: null },
          overwrite: true,
          overwriteRevision: 'reviewed',
        });
      } else {
        let resolveOverwriteRefresh!: (
          response: ajaxUtils.AjaxResponseObject<unknown>
        ) => void;
        ajax.mockResolvedValueOnce(overwriteConflict);
        ajax.mockReturnValueOnce(
          new Promise((resolve) => {
            resolveOverwriteRefresh = resolve;
          })
        );
        await act(async () => {
          fireEvent.click(
            screen.getByRole('button', { name: commonText.proceed() })
          );
        });
        await waitFor(() =>
          expect(
            screen.getByRole('combobox', { name: queryText.folders() })
          ).toBeDisabled()
        );
        await act(async () => {
          resolveOverwriteRefresh({
            data: { queryIds: [33] },
            status: 200,
            response: {} as Response,
          });
        });
        await screen.findByRole('img', { name: queryText.queryIsShared() });
        const refreshedSelect = await screen.findByRole('combobox', {
          name: queryText.folders(),
        });
        await waitFor(() => expect(refreshedSelect).toBeEnabled());
        expect(refreshedSelect).toHaveValue('');
        expect(moveCalls()).toHaveLength(2);
        expect(moveCalls()[1][1].body).toMatchObject({
          folderId: 9,
          sourceSharing: null,
          destinationSharing: { id: 7, group: 'everyone', scopeId: null },
          overwrite: true,
        });
        fireEvent.change(refreshedSelect, { target: { value: '9' } });
        fireEvent.click(
          screen.getByRole('button', { name: queryText.moveQuery() })
        );
        expect(screen.getAllByRole('alert')[1]).toHaveTextContent(
          queryText.folderSharingWarning()
        );
        await act(async () => {
          fireEvent.click(
            screen.getByRole('button', { name: commonText.proceed() })
          );
        });
        expect(moveCalls()).toHaveLength(3);
        expect(moveCalls()[2][1].body).toEqual({
          folderId: 9,
          sourceSharing: null,
          destinationSharing: { id: 7, group: 'everyone', scopeId: null },
          overwrite: true,
          overwriteRevision: 'reviewed',
        });
      }
      expect(handleError).not.toHaveBeenCalled();
    }
  );

  test('confirms before sharing a private query with the destination audience', async () => {
    sharedParent = true;
    const query = serializeResource(
      new tables.SpQuery.Resource<SpQuery>({
        id: 33,
        name: 'Private query',
        contextTableId: tables.CollectionObject.tableId,
        specifyUser: userInformation.resource_uri,
      })
    );
    jest.spyOn(collection, 'fetchCollection').mockResolvedValue({
      records: [query],
      totalCount: 1,
    });
    const ajax = jest.spyOn(ajaxUtils, 'ajax');
    render(
      <LoadingContext.Provider
        value={(promise): void => {
          void promise;
        }}
      >
        <UnloadProtectsContext.Provider value={[]}>
          <QueryListDialog
            newQueryUrl="/specify/query/new/"
            onClose={jest.fn()}
          >
            {({ children }) => children}
          </QueryListDialog>
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );
    const moveButton = await screen.findByRole('button', {
      name: queryText.moveQueryToFolder({ queryName: query.name }),
    });
    await waitFor(() => expect(moveButton).toBeEnabled());
    fireEvent.click(moveButton);
    fireEvent.change(
      screen.getByRole('combobox', { name: queryText.folders() }),
      {
        target: { value: '9' },
      }
    );
    expect(screen.getByText(/shared with everyone/i)).toBeVisible();
    fireEvent.click(
      screen.getByRole('button', { name: queryText.moveQuery() })
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      /shared with everyone/i
    );
    expect(
      ajax.mock.calls.some(
        ([url, options]) =>
          url === '/stored_query/query/33/folder/' && options.method === 'POST'
      )
    ).toBe(false);
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: commonText.proceed() })
      );
    });
    expect(ajax).toHaveBeenCalledWith(
      '/stored_query/query/33/folder/',
      expect.objectContaining({
        body: {
          folderId: 9,
          sourceSharing: null,
          destinationSharing: { id: 7, group: 'everyone', scopeId: null },
        },
      })
    );
  });

  test('asks before overwriting the existing shares', async () => {
    sharedParent = true;
    sharedOwnedIds = [33];
    const query = serializeResource(
      new tables.SpQuery.Resource<SpQuery>({
        id: 33,
        name: 'Individually shared',
        contextName: 'CollectionObject',
        contextTableId: tables.CollectionObject.tableId,
        specifyUser: `/api/specify/specifyuser/${userInformation.id}/`,
      })
    );
    jest.spyOn(collection, 'fetchCollection').mockResolvedValue({
      records: [query],
      totalCount: 1,
    });
    const ajax = jest.spyOn(ajaxUtils, 'ajax');
    render(
      <LoadingContext.Provider
        value={(promise): void => {
          void promise;
        }}
      >
        <UnloadProtectsContext.Provider value={[]}>
          <QueryListDialog
            newQueryUrl="/specify/query/new/"
            onClose={jest.fn()}
          >
            {({ children }) => children}
          </QueryListDialog>
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );
    await screen.findByRole('img', { name: queryText.queryIsShared() });
    fireEvent.click(
      screen.getByRole('button', {
        name: queryText.moveQueryToFolder({ queryName: query.name }),
      })
    );
    fireEvent.change(
      screen.getByRole('combobox', { name: queryText.folders() }),
      {
        target: { value: '9' },
      }
    );
    fireEvent.click(
      screen.getByRole('button', { name: queryText.moveQuery() })
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      queryText.folderSharingWarning()
    );
    expect(
      ajax.mock.calls.some(
        ([url, options]) =>
          url === '/stored_query/query/33/folder/' && options.method === 'POST'
      )
    ).toBe(false);
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: commonText.proceed() })
      );
    });
    expect(ajax).toHaveBeenCalledWith(
      '/stored_query/query/33/folder/',
      expect.objectContaining({
        body: {
          folderId: 9,
          overwrite: true,
          sourceSharing: null,
          destinationSharing: { id: 7, group: 'everyone', scopeId: null },
        },
      })
    );
  });
});

describe('query move audience changes', () => {
  const everyone: QueryFolder = {
    id: 1,
    name: 'Everyone',
    parentId: null,
    section: 'personal',
    sharingGroup: 'everyone',
  };
  const folders: QueryFolder[] = [
    everyone,
    { id: 2, name: 'Nested', parentId: 1, section: 'personal' },
    { id: 3, name: 'Private', parentId: null, section: 'personal' },
    { ...everyone, id: 4, name: 'Other everyone' },
    {
      id: 5,
      name: 'First collection',
      parentId: null,
      section: 'personal',
      sharingGroup: 'collection',
      sharingScopeId: 10,
      sharingScopeName: 'First collection',
    },
    {
      id: 6,
      name: 'Second collection',
      parentId: null,
      section: 'personal',
      sharingGroup: 'collection',
      sharingScopeId: 11,
      sharingScopeName: 'Second collection',
    },
    {
      id: 7,
      name: 'Same collection',
      parentId: null,
      section: 'personal',
      sharingGroup: 'collection',
      sharingScopeId: 10,
      sharingScopeName: 'First collection',
    },
    {
      id: 8,
      name: 'Admins',
      parentId: null,
      section: 'personal',
      sharingGroup: 'admins',
    },
  ];
  test.each([
    [undefined, false, true, 3, false, false, 'Private (only you)'],
    [undefined, false, true, 2, true, false, 'Shared with everyone'],
    [everyone, true, true, 2, false, false, 'Shared with everyone'],
    [everyone, true, true, 4, false, false, 'Shared with everyone'],
    [everyone, true, true, 3, true, false, 'Private (only you)'],
    [everyone, true, true, 8, true, false, 'Shared with Admins'],
    [folders[4], true, true, 7, false, false, 'Shared with "First collection"'],
    [folders[4], true, true, 6, true, false, 'Shared with "Second collection"'],
    [undefined, true, true, 3, false, false, 'Existing individual recipients'],
    [undefined, true, true, 2, true, true, 'Shared with everyone'],
    [undefined, true, false, 2, false, false, 'Unchanged'],
  ] as const)(
    'compares current and destination audiences',
    (
      currentSharingFolder,
      isShared,
      isPersonal,
      folderId,
      confirm,
      overwrite,
      audience
    ) => {
      const onMove = jest.fn();
      render(
        <UnloadProtectsContext.Provider value={[]}>
          <MoveQueryToFolderDialog
            sharingPermissions={folderSharingPermissions}
            currentSharingFolder={currentSharingFolder}
            folders={folders.map((folder) => ({ folder, depth: 0 }))}
            isPersonal={isPersonal}
            isShared={isShared}
            pending={false}
            queryName="Query"
            onClose={jest.fn()}
            onMove={onMove}
          />
        </UnloadProtectsContext.Provider>
      );
      fireEvent.change(
        screen.getByRole('combobox', { name: queryText.folders() }),
        {
          target: { value: String(folderId) },
        }
      );
      expect(
        screen.getByText(queryText.queryMoveDestinationAudience({ audience }))
      ).toBeVisible();
      fireEvent.click(
        screen.getByRole('button', { name: queryText.moveQuery() })
      );
      if (confirm) {
        expect(onMove).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toHaveTextContent(audience);
        fireEvent.click(
          screen.getByRole('button', { name: commonText.proceed() })
        );
      }
      expect(onMove).toHaveBeenCalledWith(folderId, overwrite);
    }
  );

  test.each([
    ['private owner', false, true, undefined, [3], [1, 2, 4, 5]],
    ['shared-folder owner', false, true, everyone, [1, 2, 3], [4, 5]],
    ['administrator', true, true, undefined, [1, 2, 3, 4, 5], []],
    ['shared query organizer', false, false, undefined, [1, 2, 3, 4, 5], []],
  ] as const)(
    'restricts destination folders for %s',
    (
      _description,
      isAdmin,
      isPersonal,
      currentSharingFolder,
      enabled,
      disabled
    ) => {
      const descriptor = Object.getOwnPropertyDescriptor(
        userInformation,
        'isadmin'
      );
      Object.defineProperty(userInformation, 'isadmin', {
        configurable: true,
        value: isAdmin,
      });
      try {
        const onMove = jest.fn();
        render(
          <UnloadProtectsContext.Provider value={[]}>
            <MoveQueryToFolderDialog
              sharingPermissions={
                isAdmin ? folderSharingPermissions : undefined
              }
              currentSharingFolder={currentSharingFolder}
              folders={folders.map((folder) => ({ folder, depth: 0 }))}
              isPersonal={isPersonal}
              isShared={currentSharingFolder !== undefined}
              pending={false}
              queryName="Query"
              onClose={jest.fn()}
              onMove={onMove}
            />
          </UnloadProtectsContext.Provider>
        );
        const select = screen.getByRole('combobox', {
          name: queryText.folders(),
        });
        for (const id of enabled)
          expect(
            within(select).getByRole('option', { name: folders[id - 1].name })
          ).toBeEnabled();
        for (const id of disabled)
          expect(
            within(select).getByRole('option', { name: folders[id - 1].name })
          ).toBeDisabled();
        if (!isAdmin && isPersonal) {
          const allowed = enabled[0];
          fireEvent.change(select, { target: { value: String(allowed) } });
          fireEvent.click(
            screen.getByRole('button', { name: queryText.moveQuery() })
          );
          expect(onMove).toHaveBeenCalledWith(allowed, false);
          fireEvent.change(select, { target: { value: String(disabled[0]) } });
          expect(
            screen.getByRole('button', { name: queryText.moveQuery() })
          ).toBeDisabled();
        }
      } finally {
        if (descriptor === undefined)
          Reflect.deleteProperty(userInformation, 'isadmin');
        else Object.defineProperty(userInformation, 'isadmin', descriptor);
      }
    }
  );
});

test('a submitted move cannot be dismissed until the request finishes', () => {
  const onClose = jest.fn();
  const props = {
    folders: [],
    queryName: 'Query',
    isShared: false,
    isPersonal: true,
    currentSharingFolder: undefined,
    onClose,
    onMove: jest.fn(),
  };
  const { rerender } = render(
    <UnloadProtectsContext.Provider value={[]}>
      <MoveQueryToFolderDialog {...props} pending submitting />
    </UnloadProtectsContext.Provider>
  );
  expect(
    screen.getByRole('button', { name: commonText.cancel() })
  ).toBeDisabled();
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape', keyCode: 27 });
  expect(onClose).not.toHaveBeenCalled();
  rerender(
    <UnloadProtectsContext.Provider value={[]}>
      <MoveQueryToFolderDialog {...props} pending={false} sharingConflict />
    </UnloadProtectsContext.Provider>
  );
  fireEvent.click(screen.getByRole('button', { name: commonText.cancel() }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('uses the selected source folder when restricting moves for a non-admin', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    userInformation,
    'isadmin'
  );
  Object.defineProperty(userInformation, 'isadmin', {
    configurable: true,
    value: false,
  });
  try {
    sharedParent = true;
    sharedOwnedIds = [33];
    const query = serializeResource(
      new tables.SpQuery.Resource<SpQuery>({
        id: 33,
        name: 'Shared folder query',
        contextTableId: tables.CollectionObject.tableId,
        specifyUser: userInformation.resource_uri,
      })
    );
    jest.spyOn(collection, 'fetchCollection').mockResolvedValue({
      records: [query],
      totalCount: 1,
    });
    render(
      <UnloadProtectsContext.Provider value={[]}>
        <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
          {({ children }) => children}
        </QueryListDialog>
      </UnloadProtectsContext.Provider>
    );
    const navigation = screen.getByRole('navigation', {
      name: queryText.queries(),
    });
    fireEvent.click(
      await within(navigation).findByRole('button', { name: 'Nested' })
    );
    const move = await screen.findByRole('button', {
      name: queryText.moveQueryToFolder({ queryName: query.name }),
    });
    await waitFor(() => expect(move).toBeEnabled());
    fireEvent.click(move);
    const select = screen.getByRole('combobox', { name: queryText.folders() });
    expect(
      within(select).getByRole('option', { name: /grandchild/i })
    ).toBeEnabled();
    expect(
      within(select).getByRole('option', { name: /other parent/i })
    ).toBeEnabled();
  } finally {
    if (descriptor === undefined)
      Reflect.deleteProperty(userInformation, 'isadmin');
    else Object.defineProperty(userInformation, 'isadmin', descriptor);
  }
});

test('shared queries cannot be archived, including from Favorites', async () => {
  const queryName = 'Someone else query';
  const query = serializeResource(
    new tables.SpQuery.Resource<SpQuery>({
      id: 33,
      name: queryName,
      contextName: 'CollectionObject',
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: `/api/specify/specifyuser/${userInformation.id + 1}/`,
    })
  );
  savedFavoriteIds = [query.id];
  jest
    .spyOn(collection, 'fetchCollection')
    .mockResolvedValue({ records: [query], totalCount: 1 });
  render(
    <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
      {({ children }) => children}
    </QueryListDialog>
  );
  await screen.findByText('Parent');
  for (const label of [queryText.sharedQueries(), queryText.favorites()]) {
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: label }));
    });
    expect(
      screen.getByRole('button', {
        name: queryText.archiveQuery({ queryName }),
      })
    ).toBeDisabled();
  }
});

test('a failed archive reports the error and keeps the query in its list', async () => {
  const queryName = 'Archive failure';
  const query = serializeResource(
    new tables.SpQuery.Resource<SpQuery>({
      id: 34,
      name: queryName,
      contextName: 'CollectionObject',
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: `/api/specify/specifyuser/${userInformation.id}/`,
    })
  );
  const fetch = jest
    .spyOn(collection, 'fetchCollection')
    .mockResolvedValue({ records: [query], totalCount: 1 });
  const handleError = jest.fn();
  render(
    <LoadingContext.Provider
      value={(promise): void => {
        void promise.catch(handleError);
      }}
    >
      <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
        {({ children }) => children}
      </QueryListDialog>
    </LoadingContext.Provider>
  );
  const box = await screen.findByRole('button', {
    name: queryText.archiveQuery({ queryName }),
  });
  const error = new Error('Archive failed');
  jest.spyOn(ajaxUtils, 'ajax').mockRejectedValueOnce(error);
  fireEvent.click(box);
  await waitFor(() => expect(handleError).toHaveBeenCalledWith(error));
  await waitFor(() => expect(box).toBeEnabled());
  expect(
    screen.getByRole('link', { name: new RegExp(queryName) })
  ).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('shows query sections as icon navigation on the left', async () => {
  jest
    .spyOn(collection, 'fetchCollection')
    .mockResolvedValue({ records: [], totalCount: 0 });
  jest.spyOn(permissions, 'hasTablePermission').mockReturnValue(true);

  await act(async () => {
    render(
      <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
        {({ children }) => children}
      </QueryListDialog>
    );
    await Promise.resolve();
  });

  const navigation = screen.getByRole('navigation', {
    name: queryText.queries(),
  });
  const sectionButtons = within(navigation).getAllByRole('button');
  const typeButtons = sectionButtons.slice(0, 2);
  expect(typeButtons.map(({ textContent }) => textContent?.trim())).toEqual([
    queryText.yourQueries(),
    queryText.sharedQueries(),
  ]);
  const sectionIcons = typeButtons.map(
    (button) => button.querySelector('svg')?.outerHTML
  );
  expect(sectionIcons).toEqual([
    renderToStaticMarkup(icons.folder),
    renderToStaticMarkup(icons.globe),
  ]);
  expect(
    navigation.compareDocumentPosition(screen.getByRole('table')) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
  expect(typeButtons[0]).toHaveAttribute('aria-current', 'page');
  const folderSection = within(navigation).getByRole('region', {
    name: queryText.folders(),
  });
  expect(
    within(folderSection).getByRole('heading', {
      name: queryText.folders(),
    })
  ).toBeVisible();
  const [divider, footerDivider] = within(navigation).getAllByRole('separator');
  expect(
    divider.compareDocumentPosition(folderSection) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
  const favoriteHeading = within(navigation).getByRole('heading', {
    name: queryText.favorites(),
  });
  const archiveHeading = within(navigation).getByRole('heading', {
    name: queryText.archive(),
  });
  expect(
    footerDivider.compareDocumentPosition(favoriteHeading) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
  expect(
    favoriteHeading.compareDocumentPosition(archiveHeading) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy();
  expect(archiveHeading.parentElement).toBe(navigation.lastElementChild);
  expect(favoriteHeading.querySelector('svg')?.outerHTML).toBe(
    renderToStaticMarkup(icons.star)
  );
  expect(archiveHeading.querySelector('svg')?.outerHTML).toBe(
    renderToStaticMarkup(icons.archive)
  );
  expect(await within(folderSection).findByText('Parent')).toBeVisible();
  expect(
    within(folderSection).getByRole('button', {
      name: queryText.addFolder(),
    })
  ).toBeEnabled();
});

test('resizes query navigation with pointer and keyboard', async () => {
  jest
    .spyOn(collection, 'fetchCollection')
    .mockResolvedValue({ records: [], totalCount: 0 });
  render(
    <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
      {({ children }) => children}
    </QueryListDialog>
  );
  const navigation = screen.getByRole('navigation', {
    name: queryText.queries(),
  });
  const pane = navigation.parentElement;
  const handle = screen.getByRole('separator', {
    name: queryText.resizeQueryNavigation(),
  });
  const splitter = pane?.parentElement;
  if (pane === null || splitter == null)
    throw new Error('Query navigation splitter missing');
  Object.defineProperty(splitter, 'clientWidth', {
    configurable: true,
    value: 800,
  });
  fireEvent(window, new Event('resize'));
  const bounds = jest.spyOn(pane, 'getBoundingClientRect');
  bounds.mockReturnValue(new DOMRect(0, 0, 176, 400));
  Object.defineProperty(handle, 'setPointerCapture', {
    configurable: true,
    value: jest.fn(),
  });
  const pointer = (type: string, clientX: number): void => {
    const event = new MouseEvent(type, { bubbles: true, clientX, button: 0 });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    fireEvent(handle, event);
  };
  expect(pane).toHaveStyle({ width: '176px' });

  pointer('pointerdown', 176);
  pointer('pointermove', 260);
  pointer('pointerup', 260);
  expect(pane).toHaveStyle({ width: '260px' });
  const parentFolder = await within(navigation).findByRole('button', {
    name: 'Parent',
  });
  await act(async () => {
    fireEvent.click(parentFolder);
  });
  expect(screen.getByRole('heading', { name: 'Parent' })).toBeVisible();
  expect(pane).toHaveStyle({ width: '260px' });

  bounds.mockReturnValue(new DOMRect(0, 0, 260, 400));
  pointer('pointerdown', 260);
  pointer('pointermove', 10);
  pointer('pointerup', 10);
  expect(pane).toHaveStyle({ width: '120px' });
  fireEvent.keyDown(handle, { key: 'ArrowRight' });
  expect(pane).toHaveStyle({ width: '130px' });
  bounds.mockReturnValue(new DOMRect(0, 0, 130, 400));
  pointer('pointerdown', 130);
  pointer('pointermove', 1000);
  pointer('pointerup', 1000);
  expect(pane).toHaveStyle({ width: '560px' });
  expect(handle).toHaveAttribute('aria-valuenow', '560');
  fireEvent.keyDown(handle, { key: 'ArrowRight' });
  expect(pane).toHaveStyle({ width: '560px' });

  Object.defineProperty(splitter, 'clientWidth', {
    configurable: true,
    value: 300,
  });
  fireEvent(window, new Event('resize'));
  expect(pane).toHaveStyle({ width: '210px' });
  expect(handle).toHaveAttribute('aria-valuemax', '210');
  bounds.mockReturnValue(new DOMRect(0, 0, 210, 400));
  pointer('pointerdown', 210);
  pointer('pointermove', 210);
  pointer('pointerup', 210);
  Object.defineProperty(splitter, 'clientWidth', {
    configurable: true,
    value: 800,
  });
  fireEvent(window, new Event('resize'));
  expect(pane).toHaveStyle({ width: '560px' });
  bounds.mockReturnValue(new DOMRect(0, 0, 560, 400));
  pointer('pointerdown', 560);
  pointer('pointerup', 500);
  expect(pane).toHaveStyle({ width: '500px' });
});

describe('personal folder creation', () => {
  overrideAjax(
    '/stored_query/folders/',
    { id: 8, name: 'Child', parentId: 7, section: 'personal' },
    {
      method: 'POST',
      body: {
        name: 'Child',
        parentId: 7,
        section: 'personal',
        icon: null,
        iconColor: null,
      },
    }
  );

  test('creates a named nested folder and rejects an empty name', async () => {
    const handleError = jest.fn();
    jest
      .spyOn(collection, 'fetchCollection')
      .mockResolvedValue({ records: [], totalCount: 0 });
    jest.spyOn(permissions, 'hasTablePermission').mockReturnValue(true);

    render(
      <LoadingContext.Provider
        value={(promise): void => {
          void promise.catch(handleError);
        }}
      >
        <UnloadProtectsContext.Provider value={[]}>
          <QueryListDialog
            newQueryUrl="/specify/query/new/"
            onClose={jest.fn()}
          >
            {({ children }) => children}
          </QueryListDialog>
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );

    await screen.findByText('Parent');
    fireEvent.click(
      screen.getByRole('button', { name: queryText.addFolder() })
    );

    const nameInput = screen.getByRole('textbox', {
      name: queryText.folderName(),
    });
    const saveButton = screen.getByRole('button', { name: commonText.save() });
    expect(saveButton).toBeDisabled();

    fireEvent.change(nameInput, { target: { value: '   ' } });
    expect(saveButton).toBeDisabled();
    fireEvent.change(nameInput, { target: { value: ' Child ' } });
    fireEvent.change(
      screen.getByRole('combobox', { name: queryText.parentFolder() }),
      { target: { value: '7' } }
    );
    expect(saveButton).toBeEnabled();
    fireEvent.click(saveButton);

    const child = await screen.findByText('Child');
    const parentFolder = screen.getByText('Parent').closest('li');
    if (parentFolder === null)
      throw new Error('Parent folder list item missing.');
    expect(within(parentFolder).getByText('Child')).toBeVisible();
    expect(child).toBeVisible();
    expect(handleError).not.toHaveBeenCalled();
  });

  test('an older focus refresh cannot remove a newly created folder', async () => {
    jest
      .spyOn(collection, 'fetchCollection')
      .mockResolvedValue({ records: [], totalCount: 0 });
    const ajax = jest.spyOn(ajaxUtils, 'ajax');
    render(
      <LoadingContext.Provider
        value={(promise): void => {
          void promise;
        }}
      >
        <UnloadProtectsContext.Provider value={[]}>
          <QueryListDialog
            newQueryUrl="/specify/query/new/"
            onClose={jest.fn()}
          >
            {({ children }) => children}
          </QueryListDialog>
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );
    await screen.findByText('Parent');
    let resolveFolders!: (
      response: ajaxUtils.AjaxResponseObject<unknown>
    ) => void;
    ajax.mockResolvedValueOnce({
      data: { queryIds: [] },
      status: 200,
      response: {} as Response,
    });
    ajax.mockResolvedValueOnce({
      data: { queryIds: [] },
      status: 200,
      response: {} as Response,
    });
    ajax.mockReturnValueOnce(
      new Promise((resolve) => (resolveFolders = resolve))
    );
    fireEvent(window, new Event('focus'));
    await waitFor(() => expect(resolveFolders).toBeDefined());
    fireEvent.click(
      screen.getByRole('button', { name: queryText.addFolder() })
    );
    fireEvent.change(
      screen.getByRole('textbox', { name: queryText.folderName() }),
      {
        target: { value: 'Child' },
      }
    );
    fireEvent.change(
      screen.getByRole('combobox', { name: queryText.parentFolder() }),
      {
        target: { value: '7' },
      }
    );
    fireEvent.click(screen.getByRole('button', { name: commonText.save() }));
    expect(await screen.findByText('Child')).toBeVisible();
    await act(async () => {
      resolveFolders({
        data: { folders: [] },
        status: 200,
        response: {} as Response,
      });
    });
    expect(screen.getByText('Child')).toBeVisible();
  });
});

test('confirms overwriting individual shares before moving a folder under sharing', () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    userInformation,
    'isadmin'
  );
  Object.defineProperty(userInformation, 'isadmin', {
    configurable: true,
    value: true,
  });
  const folder: QueryFolder = {
    id: 1,
    name: 'Private',
    parentId: null,
    section: 'personal',
  };
  const shared: QueryFolder = {
    id: 2,
    name: 'Shared',
    parentId: null,
    section: 'personal',
    sharingGroup: 'everyone',
  };
  const onSave = jest.fn();
  try {
    render(
      <UnloadProtectsContext.Provider value={[]}>
        <CreateQueryFolderDialog
          sharingPermissions={folderSharingPermissions}
          folder={folder}
          folders={[folder, shared].map((item) => ({ folder: item, depth: 0 }))}
          pending={false}
          onClose={jest.fn()}
          onSave={onSave}
        />
      </UnloadProtectsContext.Provider>
    );
    fireEvent.change(
      screen.getByRole('combobox', { name: queryText.parentFolder() }),
      {
        target: { value: '2' },
      }
    );
    fireEvent.click(screen.getByRole('button', { name: commonText.save() }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      queryText.folderMoveSharingWarning()
    );
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: commonText.proceed() }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        confirmSharing: true,
        newSharingId: 2,
        overwrite: true,
      })
    );
  } finally {
    if (descriptor === undefined)
      Reflect.deleteProperty(userInformation, 'isadmin');
    else Object.defineProperty(userInformation, 'isadmin', descriptor);
  }
});

test('allows non-admin folder moves within the same inherited sharing folder', () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    userInformation,
    'isadmin'
  );
  Object.defineProperty(userInformation, 'isadmin', {
    configurable: true,
    value: false,
  });
  const shared: QueryFolder = {
    id: 1,
    name: 'Shared',
    parentId: null,
    section: 'personal',
    sharingGroup: 'everyone',
  };
  const folder: QueryFolder = {
    id: 2,
    name: 'Current',
    parentId: shared.id,
    section: 'personal',
  };
  const destination: QueryFolder = {
    id: 3,
    name: 'Destination',
    parentId: shared.id,
    section: 'personal',
  };
  const onSave = jest.fn();
  try {
    render(
      <UnloadProtectsContext.Provider value={[]}>
        <CreateQueryFolderDialog
          folder={folder}
          folders={[shared, folder, destination].map((item) => ({
            folder: item,
            depth: 0,
          }))}
          pending={false}
          onClose={jest.fn()}
          onSave={onSave}
        />
      </UnloadProtectsContext.Provider>
    );
    fireEvent.change(
      screen.getByRole('textbox', { name: queryText.folderName() }),
      { target: { value: 'Draft name' } }
    );
    fireEvent.change(
      screen.getByRole('combobox', { name: queryText.parentFolder() }),
      { target: { value: destination.id.toString() } }
    );
    const save = screen.getByRole('button', { name: commonText.save() });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Draft name', parentId: destination.id })
    );
  } finally {
    if (descriptor === undefined)
      Reflect.deleteProperty(userInformation, 'isadmin');
    else Object.defineProperty(userInformation, 'isadmin', descriptor);
  }
});

test('flags a refreshed shared destination without discarding folder edits', () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    userInformation,
    'isadmin'
  );
  Object.defineProperty(userInformation, 'isadmin', {
    configurable: true,
    value: false,
  });
  const shared: QueryFolder = {
    id: 1,
    name: 'Shared',
    parentId: null,
    section: 'personal',
    sharingGroup: 'everyone',
  };
  const folder: QueryFolder = {
    id: 2,
    name: 'Current',
    parentId: shared.id,
    section: 'personal',
  };
  const destination: QueryFolder = {
    id: 3,
    name: 'Destination',
    parentId: shared.id,
    section: 'personal',
  };
  const otherShared: QueryFolder = {
    id: 4,
    name: 'Other shared',
    parentId: null,
    section: 'personal',
    sharingGroup: 'admins',
  };
  const onSave = jest.fn();
  const renderDialog = (folders: readonly QueryFolder[]) => (
    <UnloadProtectsContext.Provider value={[]}>
      <CreateQueryFolderDialog
        folder={folder}
        folders={folders.map((item) => ({ folder: item, depth: 0 }))}
        pending={false}
        onClose={jest.fn()}
        onSave={onSave}
      />
    </UnloadProtectsContext.Provider>
  );
  try {
    const { rerender } = render(renderDialog([shared, folder, destination]));
    const name = screen.getByRole('textbox', {
      name: queryText.folderName(),
    });
    fireEvent.change(name, { target: { value: 'Unsaved name' } });
    const parent = screen.getByRole('combobox', {
      name: queryText.parentFolder(),
    });
    fireEvent.change(parent, { target: { value: destination.id.toString() } });
    expect(
      screen.getByRole('button', { name: commonText.save() })
    ).toBeEnabled();

    rerender(
      renderDialog([
        shared,
        folder,
        { ...destination, parentId: otherShared.id },
        otherShared,
      ])
    );

    expect(name).toHaveValue('Unsaved name');
    expect(parent).toHaveValue(destination.id.toString());
    expect(
      screen.getByRole('button', { name: commonText.save() })
    ).toBeDisabled();
    expect(
      within(parent).getByRole('option', { name: destination.name })
    ).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  } finally {
    if (descriptor === undefined)
      Reflect.deleteProperty(userInformation, 'isadmin');
    else Object.defineProperty(userInformation, 'isadmin', descriptor);
  }
});

test('disables Proceed when the selected destination is no longer permitted', () => {
  const descriptor = Object.getOwnPropertyDescriptor(
    userInformation,
    'isadmin'
  );
  Object.defineProperty(userInformation, 'isadmin', {
    configurable: true,
    value: true,
  });
  const shared: QueryFolder = {
    id: 1,
    name: 'Shared',
    parentId: null,
    section: 'personal',
    sharingGroup: 'everyone',
  };
  const folder: QueryFolder = {
    id: 2,
    name: 'Current',
    parentId: shared.id,
    section: 'personal',
  };
  const destination: QueryFolder = {
    id: 3,
    name: 'Other shared',
    parentId: null,
    section: 'personal',
    sharingGroup: 'admins',
  };
  const onSave = jest.fn();
  try {
    const props = {
      folder,
      folders: [shared, folder, destination].map((item) => ({
        folder: item,
        depth: 0,
      })),
      conflictCount: 1,
      pending: false,
      onClose: jest.fn(),
      onSave,
    };
    const { rerender } = render(
      <UnloadProtectsContext.Provider value={[]}>
        <CreateQueryFolderDialog
          {...props}
          sharingPermissions={
            userInformation.isadmin ? folderSharingPermissions : undefined
          }
        />
      </UnloadProtectsContext.Provider>
    );
    fireEvent.change(
      screen.getByRole('combobox', { name: queryText.parentFolder() }),
      { target: { value: destination.id.toString() } }
    );
    fireEvent.click(screen.getByRole('button', { name: commonText.save() }));
    expect(
      screen.getByRole('button', { name: commonText.proceed() })
    ).toBeEnabled();

    Object.defineProperty(userInformation, 'isadmin', {
      configurable: true,
      value: false,
    });
    rerender(
      <UnloadProtectsContext.Provider value={[]}>
        <CreateQueryFolderDialog
          {...props}
          sharingPermissions={
            userInformation.isadmin ? folderSharingPermissions : undefined
          }
        />
      </UnloadProtectsContext.Provider>
    );

    expect(
      screen.getByRole('button', { name: commonText.proceed() })
    ).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  } finally {
    if (descriptor === undefined)
      Reflect.deleteProperty(userInformation, 'isadmin');
    else Object.defineProperty(userInformation, 'isadmin', descriptor);
  }
});

test('selects and colors a critter SVG for a new folder', () => {
  const onSave = jest.fn();
  render(
    <UnloadProtectsContext.Provider value={[]}>
      <CreateQueryFolderDialog
        folders={[]}
        pending={false}
        onClose={jest.fn()}
        onSave={onSave}
      />
    </UnloadProtectsContext.Provider>
  );
  fireEvent.change(
    screen.getByRole('textbox', { name: queryText.folderName() }),
    { target: { value: 'Birds' } }
  );
  fireEvent.change(
    screen.getByRole('textbox', { name: queryText.searchFolderIcons() }),
    { target: { value: 'Bird' } }
  );
  fireEvent.click(
    screen.getByRole('button', {
      name: queryText.selectFolderIcon({ iconName: 'Bird' }),
    })
  );
  fireEvent.click(
    screen.getByRole('button', {
      name: queryText.selectFolderIconColor({
        colorName: commonText.blue(),
      }),
    })
  );
  fireEvent.click(screen.getByRole('button', { name: commonText.save() }));
  expect(onSave).toHaveBeenCalledWith({
    name: 'Birds',
    parentId: null,
    icon: 'svg:critterBird',
    iconColor: '#007bff',
  });
});

test('disables folder fields while saving and re-enables them after failure', () => {
  const props = {
    folders: [],
    onClose: jest.fn(),
    onSave: jest.fn(),
  };
  const { rerender } = render(
    <UnloadProtectsContext.Provider value={[]}>
      <CreateQueryFolderDialog {...props} pending={false} />
    </UnloadProtectsContext.Provider>
  );
  const controls = [
    screen.getByRole('textbox', { name: queryText.folderName() }),
    screen.getByRole('combobox', { name: queryText.parentFolder() }),
    screen.getByRole('textbox', { name: queryText.searchFolderIcons() }),
    screen.getByRole('button', {
      name: queryText.selectFolderIcon({
        iconName: queryText.defaultFolderIcon(),
      }),
    }),
    screen.getByRole('button', {
      name: queryText.selectFolderIconColor({
        colorName: commonText.blue(),
      }),
    }),
  ];
  rerender(
    <UnloadProtectsContext.Provider value={[]}>
      <CreateQueryFolderDialog {...props} pending />
    </UnloadProtectsContext.Provider>
  );
  controls.forEach((control) => expect(control).toBeDisabled());
  rerender(
    <UnloadProtectsContext.Provider value={[]}>
      <CreateQueryFolderDialog {...props} pending={false} />
    </UnloadProtectsContext.Provider>
  );
  controls.forEach((control) => expect(control).toBeEnabled());
});

describe.each([
  [queryText.sharedQueries(), 'Shared parent', 'Shared child', 21, 'shared'],
])(
  'keeps folders and parent options scoped to %s',
  (label, parent, child, parentId, section) => {
    overrideAjax(
      '/stored_query/folders/',
      { id: parentId + 2, name: child, parentId, section },
      {
        method: 'POST',
        body: { name: child, parentId, section, icon: null, iconColor: null },
      }
    );

    test('keeps its tree and parent options separate', async () => {
      const handleError = jest.fn();
      jest
        .spyOn(collection, 'fetchCollection')
        .mockResolvedValue({ records: [], totalCount: 0 });
      jest.spyOn(permissions, 'hasTablePermission').mockReturnValue(true);

      render(
        <LoadingContext.Provider
          value={(promise): void => {
            void promise.catch(handleError);
          }}
        >
          <UnloadProtectsContext.Provider value={[]}>
            <QueryListDialog
              newQueryUrl="/specify/query/new/"
              onClose={jest.fn()}
            >
              {({ children }) => children}
            </QueryListDialog>
          </UnloadProtectsContext.Provider>
        </LoadingContext.Provider>
      );

      await screen.findByText('Parent');
      expect(screen.queryByText(parent)).not.toBeInTheDocument();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: label }));
      });
      expect(screen.getByText(parent)).toBeVisible();
      expect(screen.queryByText('Parent')).not.toBeInTheDocument();
      expect(screen.queryByText('Nested')).not.toBeInTheDocument();
      fireEvent.click(
        screen.getByRole('button', { name: queryText.addFolder() })
      );
      const parentSelect = screen.getByRole('combobox', {
        name: queryText.parentFolder(),
      });
      expect(
        within(parentSelect)
          .getAllByRole('option')
          .map((option) => option.textContent)
      ).toEqual([queryText.topLevelFolder(), parent]);
      fireEvent.change(
        screen.getByRole('textbox', {
          name: queryText.folderName(),
        }),
        { target: { value: child } }
      );
      fireEvent.change(parentSelect, { target: { value: parentId } });
      fireEvent.click(screen.getByRole('button', { name: commonText.save() }));
      await screen.findByText(child);

      for (const otherLabel of [
        queryText.yourQueries(),
        queryText.sharedQueries(),
      ].filter((otherLabel) => otherLabel !== label)) {
        await act(async () => {
          fireEvent.click(screen.getByRole('button', { name: otherLabel }));
        });
        expect(screen.queryByText(child)).not.toBeInTheDocument();
      }
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: label }));
      });
      expect(screen.getByText(child)).toBeVisible();
      expect(handleError).not.toHaveBeenCalled();
    });
  }
);

overrideAjax(
  '/stored_query/folders/9/',
  {
    id: 9,
    name: 'Renamed',
    parentId: 11,
    section: 'personal',
    icon: 'svg:star',
    iconColor: '#007bff',
  },
  {
    method: 'PUT',
    body: {
      name: 'Renamed',
      parentId: 11,
      icon: 'svg:star',
      iconColor: '#007bff',
      confirmSharing: true,
      previousSharingId: null,
      newSharingId: null,
      previousSharingGroup: null,
      previousSharingScopeId: null,
      newSharingGroup: null,
      newSharingScopeId: null,
    },
  }
);

test('preserves folder edits and requires a fresh audience review after a move conflict', async () => {
  const useDarkMode = jest
    .spyOn(preferenceHooks, 'useDarkMode')
    .mockReturnValue(true);
  const descriptor = Object.getOwnPropertyDescriptor(
    userInformation,
    'isadmin'
  );
  Object.defineProperty(userInformation, 'isadmin', {
    configurable: true,
    value: true,
  });
  sharedParent = true;
  const ajax = jest.spyOn(ajaxUtils, 'ajax');
  const reportError = jest
    .spyOn(errors, 'raise')
    .mockImplementation(() => undefined);
  jest
    .spyOn(collection, 'fetchCollection')
    .mockResolvedValue({ records: [], totalCount: 0 });
  try {
    render(
      <LoadingContext.Provider
        value={(promise): void => {
          void promise;
        }}
      >
        <UnloadProtectsContext.Provider value={[]}>
          <QueryListDialog
            newQueryUrl="/specify/query/new/"
            onClose={jest.fn()}
          >
            {({ children }) => children}
          </QueryListDialog>
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );
    expect(
      screen.queryByRole('button', { name: queryText.editFolder() })
    ).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Nested' }));
    const editFolderButton = screen.getByRole('button', {
      name: queryText.editFolder(),
    });
    expect(
      screen.getByRole('heading', { name: 'Nested' }).nextElementSibling
    ).toBe(editFolderButton);
    fireEvent.click(editFolderButton);
    const parents = screen.getByRole('combobox', {
      name: queryText.parentFolder(),
    });
    expect(
      within(parents).getByRole('option', { name: /Grandchild/ })
    ).toBeDisabled();
    fireEvent.change(parents, { target: { value: '11' } });
    fireEvent.change(
      screen.getByRole('textbox', { name: queryText.folderName() }),
      {
        target: { value: 'Renamed' },
      }
    );
    fireEvent.change(
      screen.getByRole('textbox', { name: queryText.searchFolderIcons() }),
      {
        target: { value: 'star' },
      }
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: queryText.selectFolderIcon({ iconName: 'star' }),
      })
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: queryText.selectFolderIconColor({
          colorName: commonText.blue(),
        }),
      })
    );
    fireEvent.click(screen.getByRole('button', { name: commonText.save() }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      queryText.folderMoveSharingWarning()
    );
    expect(
      ajax.mock.calls.some(([, options]) => options?.method === 'PUT')
    ).toBe(false);
    ajax.mockResolvedValueOnce({
      status: 409,
      data: '',
      response: { headers: new Headers() } as Response,
    });
    const reloadError = new Error('Folder reload failed');
    ajax.mockRejectedValueOnce(reloadError);
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: commonText.proceed() })
      );
    });
    expect(screen.getByRole('status')).toHaveTextContent(
      queryText.folderMoveConflict()
    );
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        queryText.folderReloadFailed({ error: reloadError.message })
      )
    );
    expect(reportError).toHaveBeenCalledWith(reloadError);
    const save = screen.getByRole('button', { name: commonText.save() });
    expect(save).toBeDisabled();
    expect(
      screen.getByRole('button', { name: commonText.cancel() })
    ).toBeEnabled();
    expect(
      screen.getByRole('button', { name: queryText.retryFolderReload() })
    ).toBeEnabled();
    expect(
      screen.getByRole('textbox', { name: queryText.folderName() })
    ).toHaveValue('Renamed');
    expect(
      screen.getByRole('combobox', { name: queryText.parentFolder() })
    ).toHaveValue('11');
    const folders = [
      { id: 7, name: 'Parent', parentId: null, section: 'personal' },
      { id: 9, name: 'Nested', parentId: 7, section: 'personal' },
      { id: 11, name: 'Other parent', parentId: null, section: 'personal' },
    ];
    let finishReload!: (
      response: ajaxUtils.AjaxResponseObject<unknown>
    ) => void;
    ajax.mockReturnValueOnce(
      new Promise((resolve) => {
        finishReload = resolve;
      })
    );
    fireEvent.click(
      screen.getByRole('button', { name: queryText.retryFolderReload() })
    );
    expect(save).toBeDisabled();
    await act(async () =>
      finishReload({ data: { folders }, status: 200, response: {} as Response })
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(screen.getByRole('alert')).toHaveTextContent(
      queryText.folderMoveSharingDetails({
        previous: queryText.folderNotShared(),
        next: queryText.folderNotShared(),
      })
    );
    expect(
      ajax.mock.calls.filter(([, options]) => options?.method === 'PUT')
    ).toHaveLength(1);
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: commonText.proceed() })
      );
    });
    const renamed = await screen.findByRole('button', { name: 'Renamed' });
    expect(renamed.querySelector('svg')?.parentElement).toHaveStyle({
      color: folderIconDisplayColor('#007bff', true, true),
    });
    expect(ajax).toHaveBeenCalledWith(
      '/stored_query/folders/9/',
      expect.objectContaining({
        method: 'PUT',
        body: expect.objectContaining({
          name: 'Renamed',
          icon: 'svg:star',
          iconColor: '#007bff',
          parentId: 11,
          confirmSharing: true,
          previousSharingId: null,
          newSharingId: null,
        }),
      })
    );
  } finally {
    useDarkMode.mockRestore();
    if (descriptor !== undefined)
      Object.defineProperty(userInformation, 'isadmin', descriptor);
  }
});

test('collapses folders independently and preserves nested collapse state', async () => {
  jest
    .spyOn(collection, 'fetchCollection')
    .mockResolvedValue({ records: [], totalCount: 0 });

  render(
    <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
      {({ children }) => children}
    </QueryListDialog>
  );

  const parent = (await screen.findByText('Parent')).closest('li');
  const nested = screen.getByText('Nested').closest('li');
  if (parent === null || nested === null)
    throw new Error('Folder list item missing.');
  const nestedToggle = within(nested).getByRole('button', {
    name: queryText.collapseFolder({ folderName: 'Nested' }),
  });
  fireEvent.click(nestedToggle);
  expect(nestedToggle).toHaveAttribute('aria-expanded', 'false');
  expect(nestedToggle.querySelector('svg')?.outerHTML).toBe(
    renderToStaticMarkup(icons.chevronRight)
  );
  expect(screen.getByText('Grandchild')).not.toBeVisible();

  const parentToggle = within(parent).getByRole('button', {
    name: queryText.collapseFolder({ folderName: 'Parent' }),
  });
  expect(parentToggle).toHaveAttribute('aria-controls');
  expect(
    screen.getByRole('button', {
      name: queryText.collapseFolder({ folderName: 'Other parent' }),
    })
  ).toBeVisible();
  fireEvent.click(parentToggle);
  expect(screen.getByText('Nested')).not.toBeVisible();
  expect(screen.getByText('Other child')).toBeVisible();
  expect(screen.getByText('Parent')).toBeVisible();
  fireEvent.click(parentToggle);
  expect(parentToggle).toHaveAttribute('aria-expanded', 'true');
  expect(parentToggle.querySelector('svg')?.outerHTML).toBe(
    renderToStaticMarkup(icons.chevronDown)
  );
  expect(screen.getByText('Nested')).toBeVisible();
  expect(screen.getByText('Grandchild')).not.toBeVisible();

  fireEvent.click(nestedToggle);
  expect(screen.getByText('Grandchild')).toBeVisible();
});

test('focus refresh ignores an older in-flight shared query result', async () => {
  const fetch = jest
    .spyOn(collection, 'fetchCollection')
    .mockResolvedValueOnce({ records: [], totalCount: 0 });
  let resolveOld!: (value: { records: []; totalCount: number }) => void;
  let resolveRefresh!: (value: { records: []; totalCount: number }) => void;
  let resolveLatest!: (value: { records: []; totalCount: number }) => void;
  fetch
    .mockReturnValueOnce(new Promise((resolve) => (resolveOld = resolve)))
    .mockReturnValueOnce(new Promise((resolve) => (resolveRefresh = resolve)))
    .mockReturnValueOnce(new Promise((resolve) => (resolveLatest = resolve)));

  render(
    <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
      {({ children, records, totalCount }) => (
        <>
          {children}
          <div aria-label="Query count" role="status">
            {records === undefined ? 'loading' : totalCount}
          </div>
        </>
      )}
    </QueryListDialog>
  );
  await waitFor(() =>
    expect(
      screen.getByRole('status', { name: 'Query count' })
    ).toHaveTextContent('0')
  );

  fireEvent.click(
    screen.getByRole('button', { name: queryText.sharedQueries() })
  );
  expect(fetch).toHaveBeenCalledTimes(2);
  fireEvent(window, new Event('focus'));
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls[2][3]).toEqual({ waitForPendingGet: true });
  fireEvent(window, new Event('focus'));
  expect(fetch).toHaveBeenCalledTimes(4);

  await act(async () => resolveLatest({ records: [], totalCount: 2 }));
  expect(screen.getByRole('status', { name: 'Query count' })).toHaveTextContent(
    '2'
  );
  await act(async () => resolveRefresh({ records: [], totalCount: 3 }));
  await act(async () => resolveOld({ records: [], totalCount: 1 }));
  expect(screen.getByRole('status', { name: 'Query count' })).toHaveTextContent(
    '2'
  );
});

test('keeps an open query draft when window focus refreshes the list', async () => {
  const query = addMissingFields('SpQuery', {
    id: 33,
    version: 1,
    name: 'Original query',
    remarks: 'Original remarks',
    contextTableId: tables.CollectionObject.tableId,
    specifyUser: userInformation.resource_uri,
    fields: [],
  });
  const fetch = jest
    .spyOn(collection, 'fetchCollection')
    .mockResolvedValue({ records: [query], totalCount: 1 });
  const editor = jest
    .spyOn(resourceViews, 'ResourceView')
    .mockImplementation(({ onClose }) => (
      <button type="button" onClick={onClose}>
        Close editor
      </button>
    ));
  render(
    <UnloadProtectsContext.Provider value={[]}>
      <QueryListDialog newQueryUrl="/specify/query/new/" onClose={jest.fn()}>
        {({ children }) => children}
      </QueryListDialog>
    </UnloadProtectsContext.Provider>
  );
  fireEvent.click(
    await screen.findByRole('button', { name: commonText.edit() })
  );
  const draft = editor.mock.calls.at(-1)![0]
    .resource as SpecifyResource<SpQuery>;
  act(() => {
    draft.set('name', 'Unsaved name');
    draft.set('remarks', 'Unsaved remarks');
  });
  const refreshed = { ...query, name: 'Updated query', version: 2 };
  fetch.mockResolvedValue({
    records: [refreshed],
    totalCount: 1,
  });

  await act(async () => fireEvent(window, new Event('focus')));

  expect(screen.getByRole('link', { name: /updated query/i })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Close editor' })).toBeVisible();
  expect(editor.mock.calls.at(-1)![0].resource).toBe(draft);
  expect(draft.get('name')).toBe('Unsaved name');
  expect(draft.get('remarks')).toBe('Unsaved remarks');
});

test.each(['success', 'failure'] as const)(
  'preserves shared-query clone state across refreshes and resets it on %s',
  async (outcome) => {
    const queryName = 'Useful query';
    const query = new tables.SpQuery.Resource<SpQuery>({
      id: 33,
      name: queryName,
      contextName: 'CollectionObject',
      contextTableId: tables.CollectionObject.tableId,
      specifyUser: '/api/specify/specifyuser/2/',
    });
    const resource = serializeResource(query);
    const handleError = jest.fn();
    const response = { records: [resource], totalCount: 1 };
    const fetch = jest
      .spyOn(collection, 'fetchCollection')
      .mockResolvedValue(response);
    jest.spyOn(permissions, 'hasToolPermission').mockReturnValue(true);

    async function startRefresh(
      expectCloneDialog = false
    ): Promise<() => void> {
      let finishRefresh!: () => void;
      fetch.mockReturnValueOnce(
        new Promise((resolve) => {
          finishRefresh = (): void => resolve(response);
        })
      );
      await act(async () => {
        fireEvent(window, new Event('focus'));
      });
      expect(screen.getByRole('link', { name: /useful query/i })).toBeVisible();
      if (expectCloneDialog)
        expect(
          screen.getByText(queryText.confirmCloneSharedQuery({ queryName }))
        ).toBeVisible();
      return finishRefresh;
    }

    render(
      <LoadingContext.Provider
        value={(promise): void => {
          void promise.catch(handleError);
        }}
      >
        <UnloadProtectsContext.Provider value={[]}>
          <QueryListDialog
            newQueryUrl="/specify/query/new/"
            onClose={jest.fn()}
          >
            {({ children }) => children}
          </QueryListDialog>
        </UnloadProtectsContext.Provider>
      </LoadingContext.Provider>
    );

    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: queryText.sharedQueries() })
      );
    });
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: queryText.cloneSharedQuery() })
      );
    });
    expect(
      screen.getByText(queryText.confirmCloneSharedQuery({ queryName }))
    ).toBeVisible();
    const finishConfirmationRefresh = await startRefresh(true);
    await act(async () => finishConfirmationRefresh());
    expect(
      screen.getByText(queryText.confirmCloneSharedQuery({ queryName }))
    ).toBeVisible();
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: commonText.cancel() })
      );
    });
    expect(
      screen.queryByText(queryText.confirmCloneSharedQuery({ queryName }))
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /useful query/i })).toBeVisible();
    expect(mockCloneSharedQuery).not.toHaveBeenCalled();

    let resolveClone!: (id: number) => void;
    let rejectClone!: (error: Error) => void;
    mockCloneSharedQuery.mockReturnValue(
      new Promise<number>((resolve, reject) => {
        resolveClone = resolve;
        rejectClone = reject;
      })
    );
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: queryText.cloneSharedQuery() })
      );
    });
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', {
          name: interactionsText.continue(),
        })
      );
    });
    await waitFor(() => expect(mockCloneSharedQuery).toHaveBeenCalledTimes(1));
    expect(mockCloneSharedQuery).toHaveBeenCalledWith(
      expect.objectContaining({ id: query.id })
    );
    const finishPendingRefresh = await startRefresh(true);
    await act(async () => finishPendingRefresh());
    const continueButton = screen.getByRole('button', {
      name: interactionsText.continue(),
    });
    expect(continueButton).toBeDisabled();
    fireEvent.click(continueButton);
    expect(mockCloneSharedQuery).toHaveBeenCalledTimes(1);

    const finishCompletionRefresh = await startRefresh(true);
    const error = new Error('Clone failed');
    await act(async () => {
      if (outcome === 'success') resolveClone(101);
      else rejectClone(error);
    });
    await act(async () => finishCompletionRefresh());
    expect(screen.getByRole('link', { name: /useful query/i })).toBeVisible();
    if (outcome === 'success') {
      expect(
        screen.queryByText(queryText.confirmCloneSharedQuery({ queryName }))
      ).not.toBeInTheDocument();
      expect(handleError).not.toHaveBeenCalled();
    } else {
      expect(
        screen.getByRole('button', { name: interactionsText.continue() })
      ).toBeEnabled();
      expect(
        screen.getByText(queryText.confirmCloneSharedQuery({ queryName }))
      ).toBeVisible();
      expect(handleError).toHaveBeenCalledWith(error);
    }
  }
);
