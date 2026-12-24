import React from 'react';

import { useAsyncState } from '../../hooks/useAsyncState';
import { useId } from '../../hooks/useId';
import { commonText } from '../../localization/common';
import { queryText } from '../../localization/query';
import { ajax } from '../../utils/ajax';
import { getUniqueName } from '../../utils/uniquifyName';
import { Button } from '../Atoms/Button';
import { Form, Input, Label, Select } from '../Atoms/Form';
import { Submit } from '../Atoms/Submit';
import { LoadingContext } from '../Core/Contexts';
import { getField } from '../DataModel/helpers';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { tables } from '../DataModel/tables';
import type { SpQuery } from '../DataModel/types';
import { userInformation } from '../InitialContext/userInformation';
import { Dialog, dialogClassNames } from '../Molecules/Dialog';
import {
  canShareFolderWith,
  flattenQueryFolders,
  folderSharing,
  organizeQueryFolders,
  sharingAncestor,
  sharingTitle,
  type FolderSharingPermissions,
  type QueryFolder,
} from '../Toolbar/QueryFolderTree';
import { isModern } from './helpers';

async function doSave(
  query: SpecifyResource<SpQuery>,
  name: string,
  isSaveAs: boolean
): Promise<number> {
  query.set('isFavorite', !isModern(query));
  const clonedQuery = isSaveAs ? await query.clone(true) : query;
  clonedQuery.set('name', name.trim());
  if (isSaveAs) clonedQuery.set('specifyUser', userInformation.resource_uri);
  return clonedQuery
    .save({
      // This may happen in development because React renders each component twice
      errorOnAlreadySaving: false,
    })
    .then(() => clonedQuery.id);
}

export async function cloneSharedQuery(
  query: SpecifyResource<SpQuery>
): Promise<number> {
  const clonedQuery = await query.clone(true);
  const truncatedName = Array.from(query.get('name')).slice(0, 247).join('');
  clonedQuery.set('name', `${truncatedName} - cloned`);
  clonedQuery.set('specifyUser', userInformation.resource_uri);
  clonedQuery.set('isFavorite', !isModern(query));
  return clonedQuery.save().then(() => clonedQuery.id);
}

export function QuerySaveDialog({
  isSaveAs,
  query,
  onClose: handleClose,
  onSaved: handleSaved,
}: {
  readonly isSaveAs: boolean;
  readonly query: SpecifyResource<SpQuery>;
  readonly onClose: () => void;
  readonly onSaved: (queryId: number) => void;
}): JSX.Element | null {
  const id = useId('id');
  const [name, setName] = React.useState<string>((): string =>
    isSaveAs
      ? getUniqueName(
          query.get('name'),
          [query.get('name')],
          getField(tables.SpQuery, 'name').length
        )
      : query.get('name')
  );

  const loading = React.useContext(LoadingContext);

  const [showDialog] = React.useState(() => query.isNew() || isSaveAs);
  const [folderId, setFolderId] = React.useState('');
  const [savedId, setSavedId] = React.useState<number>();
  const [saving, setSaving] = React.useState(false);
  const [folderSaveFailed, setFolderSaveFailed] = React.useState(false);
  const [folderData] = useAsyncState(
    React.useCallback(
      () =>
        showDialog
          ? ajax<{
              readonly folders: readonly QueryFolder[];
              readonly sharingPermissions?: FolderSharingPermissions;
            }>('/stored_query/folders/', {
              headers: { Accept: 'application/json' },
              errorMode: 'silent',
            }).then(
              ({ data }) => data,
              () => undefined
            )
          : undefined,
      [showDialog]
    ),
    false
  );
  const folders = (folderData?.folders ?? []).filter(
    ({ section, isReceived }) => section === 'personal' && !isReceived
  );
  const destination = sharingAncestor(folders, Number(folderId));
  const audience =
    destination === undefined ? undefined : folderSharing(destination);

  async function save(): Promise<void> {
    if (saving) return;
    setSaving(true);
    setFolderSaveFailed(false);
    try {
      const queryId = savedId ?? (await doSave(query, name, isSaveAs));
      setSavedId(queryId);
      if (folderId !== '') {
        try {
          await ajax(`/stored_query/query/${queryId}/folder/`, {
            method: 'POST',
            headers: { Accept: 'application/json' },
            errorMode: 'silent',
            body: {
              folderId: Number(folderId),
              sourceSharing: null,
              destinationSharing:
                destination === undefined
                  ? null
                  : {
                      id: destination.id,
                      group: destination.sharingGroup,
                      scopeId: destination.sharingScopeId ?? null,
                    },
            },
          });
        } catch {
          setFolderSaveFailed(true);
          return;
        }
      }
      handleSaved(queryId);
    } finally {
      setSaving(false);
    }
  }

  React.useEffect(() => {
    if (showDialog) return;
    loading(doSave(query, name, isSaveAs).then(handleSaved));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return showDialog ? (
    <Dialog
      buttons={
        <>
          <Button.DialogClose disabled={saving}>
            {commonText.close()}
          </Button.DialogClose>
          <Submit.Save disabled={saving} form={id('form')}>
            {commonText.save()}
          </Submit.Save>
        </>
      }
      className={{
        container: dialogClassNames.narrowContainer,
      }}
      header={isSaveAs ? queryText.saveClonedQuery() : queryText.saveQuery()}
      onClose={(): void => {
        if (saving) return;
        if (savedId === undefined) handleClose();
        else handleSaved(savedId);
      }}
    >
      {isSaveAs && <p>{queryText.saveClonedQueryDescription()}</p>}
      <Form
        className="contents"
        id={id('form')}
        onSubmit={(): void => loading(save())}
      >
        <Label.Block>
          {getField(tables.SpQuery, 'name').label}
          <Input.Text
            autoComplete="on"
            disabled={saving || savedId !== undefined}
            maxLength={getField(tables.SpQuery, 'name').length}
            name="queryName"
            required
            spellCheck="true"
            value={name}
            onValueChange={setName}
          />
        </Label.Block>
        <Label.Block>
          {queryText.chooseFolder()}
          <Select
            disabled={saving || folders.length === 0}
            value={folderId}
            onValueChange={setFolderId}
          >
            <option value="">{queryText.noFolder()}</option>
            {flattenQueryFolders(organizeQueryFolders(folders)).map(
              ({ folder, depth }) => {
                const shared = sharingAncestor(folders, folder.id);
                return (
                  <option
                    disabled={
                      shared !== undefined &&
                      !canShareFolderWith(
                        folderData?.sharingPermissions,
                        shared.sharingGroup,
                        shared.sharingScopeId
                      )
                    }
                    key={folder.id}
                    value={folder.id}
                  >
                    {`${'-- '.repeat(depth)}${folder.name}`}
                  </option>
                );
              }
            )}
          </Select>
        </Label.Block>
        {audience !== undefined && (
          <p>
            {queryText.queryMoveDestinationAudience({
              audience: sharingTitle(audience),
            })}
          </p>
        )}
        {folderSaveFailed && (
          <p role="alert">{queryText.savedQueryFolderError()}</p>
        )}
      </Form>
    </Dialog>
  ) : null;
}
