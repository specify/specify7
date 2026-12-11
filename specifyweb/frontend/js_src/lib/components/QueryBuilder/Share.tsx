import React from 'react';

import { useAsyncState } from '../../hooks/useAsyncState';
import { commonText } from '../../localization/common';
import { formsText } from '../../localization/forms';
import { queryText } from '../../localization/query';
import { ajax } from '../../utils/ajax';
import { Http } from '../../utils/ajax/definitions';
import type { RA } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { Input, Label } from '../Atoms/Form';
import { LoadingContext } from '../Core/Contexts';

type QueryShareUser = { readonly id: number; readonly name: string };
type QuerySharesUpdate = {
  readonly recipientIds: RA<number>;
  readonly version: number;
};
type QueryShares = QuerySharesUpdate & {
  readonly users?: RA<QueryShareUser>;
  readonly canAddRecipients?: boolean;
  readonly folderSharing?: boolean;
};

export function QuerySharingActions({
  queryId,
  onVersionChange,
}: {
  readonly queryId: number;
  readonly onVersionChange: (version: number) => void;
}): JSX.Element {
  const url = `/stored_query/query/${queryId}/shares/`;
  const fetchShares = React.useCallback(
    async () =>
      ajax<QueryShares>(url, {
        headers: { Accept: 'application/json' },
      }).then(({ data }) => data),
    [url]
  );
  const [shares, setShares] = useAsyncState(fetchShares, false);
  const [draft, setDraft] = React.useState<RA<number>>();
  const [search, setSearch] = React.useState('');
  const [conflict, setConflict] = React.useState(false);
  const loading = React.useContext(LoadingContext);
  if (shares === undefined) return <p>{commonText.loading()}</p>;
  if (shares.folderSharing === true)
    return <p>{queryText.folderSharingManaged()}</p>;

  const selected = draft ?? shares.recipientIds;
  const users = shares.users ?? [];
  const searchTerm = search.trim().toLocaleLowerCase();
  const matches = users.filter(
    ({ id, name }) =>
      !selected.includes(id) && name.toLocaleLowerCase().includes(searchTerm)
  );
  const changed =
    selected.length !== shares.recipientIds.length ||
    selected.some((id) => !shares.recipientIds.includes(id));
  return (
    <section className="flex min-w-0 flex-col gap-2 border-t border-gray-200 pt-3 dark:border-neutral-700">
      <h3 className="font-semibold">{queryText.queryPeopleWithAccess()}</h3>
      <p className="text-sm">{queryText.querySharingDescription()}</p>
      {conflict && <p role="alert">{formsText.saveConflict()}</p>}
      {selected.length === 0 ? (
        <p className="text-sm">{queryText.noQueryRecipients()}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {users
            .filter(({ id }) => selected.includes(id))
            .map(({ id, name }) => (
              <li
                className="flex items-center gap-2 rounded bg-gray-100 px-2 py-1 text-sm dark:bg-neutral-800"
                key={id}
              >
                {name}
                <Button.LikeLink
                  aria-label={queryText.removeQueryRecipient({ name })}
                  onClick={(): void =>
                    setDraft(selected.filter((item) => item !== id))
                  }
                >
                  <span aria-hidden>×</span>
                </Button.LikeLink>
              </li>
            ))}
        </ul>
      )}
      {shares.canAddRecipients === true && (
        <Label.Block>
          {queryText.searchQueryRecipients()}
          <Input.Text value={search} onValueChange={setSearch} />
        </Label.Block>
      )}
      {searchTerm !== '' &&
        (matches.length === 0 ? (
          <p>{commonText.noResults()}</p>
        ) : (
          <ul className="max-h-36 overflow-auto">
            {matches.map(({ id, name }) => (
              <li key={id}>
                <Button.LikeLink
                  onClick={(): void => {
                    setDraft([...selected, id]);
                    setSearch('');
                  }}
                >
                  <span>{name}</span>
                </Button.LikeLink>
              </li>
            ))}
          </ul>
        ))}
      {changed && (
        <div className="flex justify-end gap-2">
          <Button.Secondary onClick={(): void => setDraft(undefined)}>
            {commonText.cancel()}
          </Button.Secondary>
          <Button.Success
            onClick={(): void =>
              loading(
                ajax<QuerySharesUpdate>(url, {
                  method: 'PUT',
                  headers: { Accept: 'application/json' },
                  expectedErrors: [Http.CONFLICT],
                  body: { recipientIds: selected, version: shares.version },
                }).then(async ({ data, status }) => {
                  if (status === Http.CONFLICT) {
                    setShares(await fetchShares());
                    setConflict(true);
                  } else {
                    setShares({ ...shares, ...data });
                    setConflict(false);
                    onVersionChange(data.version);
                  }
                  setDraft(undefined);
                })
              )
            }
          >
            {queryText.saveQuerySharing()}
          </Button.Success>
        </div>
      )}
    </section>
  );
}
