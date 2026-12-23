import React from 'react';

import { useAsyncState } from '../../hooks/useAsyncState';
import { commonText } from '../../localization/common';
import { formsText } from '../../localization/forms';
import { queryText } from '../../localization/query';
import { ajax } from '../../utils/ajax';
import { Http } from '../../utils/ajax/definitions';
import type { RA } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { Label, Select } from '../Atoms/Form';
import { LoadingContext } from '../Core/Contexts';
import {
  ResourceListTable,
  resourceListClassNames,
} from '../Molecules/ResourceListTable';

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
  onDirtyChange,
  onRecipientsChange,
  onVersionChange,
}: {
  readonly queryId: number;
  readonly onRecipientsChange?: (ids: RA<number>) => void;
  readonly onDirtyChange?: (dirty: boolean) => void;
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
  const [ascending, setAscending] = React.useState(true);
  const [conflict, setConflict] = React.useState(false);
  const loading = React.useContext(LoadingContext);
  const changed =
    draft !== undefined &&
    shares !== undefined &&
    (draft.length !== shares.recipientIds.length ||
      draft.some((id) => !shares.recipientIds.includes(id)));
  React.useEffect(() => {
    onDirtyChange?.(changed);
  }, [changed, onDirtyChange]);
  React.useEffect(() => {
    if (shares !== undefined) onRecipientsChange?.(shares.recipientIds);
  }, [shares, onRecipientsChange]);
  if (shares === undefined) return <p>{commonText.loading()}</p>;
  if (shares.folderSharing === true)
    return <p>{queryText.folderSharingManaged()}</p>;

  const selected = draft ?? shares.recipientIds;
  const users = shares.users ?? [];
  const recipients = users
    .filter(({ id }) => selected.includes(id))
    .sort((left, right) =>
      ascending
        ? left.name.localeCompare(right.name)
        : right.name.localeCompare(left.name)
    );
  const available = users.filter(({ id }) => !selected.includes(id));
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <p className="text-sm">{queryText.querySharingDescription()}</p>
      {conflict && <p role="alert">{formsText.saveConflict()}</p>}
      {shares.canAddRecipients === true && (
        <Label.Block>
          {queryText.addQueryRecipient()}
          <Select
            disabled={available.length === 0}
            value=""
            onValueChange={(value): void => {
              if (value !== '') setDraft([...selected, Number(value)]);
            }}
          >
            <option value="">{queryText.selectQueryRecipient()}</option>
            {available.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Label.Block>
      )}
      <ResourceListTable
        actionsClassName="w-12"
        className="max-h-48"
        columns={[{ label: queryText.queryPeopleWithAccess(), field: 'name' }]}
        empty={recipients.length === 0}
        onSort={(): void => setAscending((previous) => !previous)}
        sortConfig={{ sortField: 'name', ascending }}
      >
        {recipients.map(({ id, name }) => (
          <tr key={id}>
            <td className={resourceListClassNames.cell}>{name}</td>
            <td className={resourceListClassNames.actions}>
              <Button.Icon
                className={resourceListClassNames.action}
                icon="x"
                title={queryText.removeQueryRecipient({ name })}
                onClick={(): void =>
                  setDraft(selected.filter((item) => item !== id))
                }
              />
            </td>
          </tr>
        ))}
      </ResourceListTable>
      {changed && (
        <div className="flex justify-end gap-2">
          <Button.Secondary onClick={(): void => setDraft(undefined)}>
            {commonText.reset()}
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
