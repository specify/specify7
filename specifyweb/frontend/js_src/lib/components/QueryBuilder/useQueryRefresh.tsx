import React from 'react';

import { commonText } from '../../localization/common';
import { formsText } from '../../localization/forms';
import { queryText } from '../../localization/query';
import { hijackBackboneAjax } from '../../utils/ajax/backboneAjax';
import { overwriteReadOnly } from '../../utils/types';
import { Button } from '../Atoms/Button';
import { Label, Select } from '../Atoms/Form';
import { LoadingContext } from '../Core/Contexts';
import type { SerializedResource } from '../DataModel/helperTypes';
import type { SpecifyResource } from '../DataModel/legacyTypes';
import { serializeResource } from '../DataModel/serializers';
import { tables } from '../DataModel/tables';
import type { SpQuery } from '../DataModel/types';
import { Dialog } from '../Molecules/Dialog';
import { reconcileQuery, type QueryResolutions } from './reconcileQuery';

export type QueryRefreshEvent = {
  readonly baseline: SerializedResource<SpQuery>;
  readonly server: SerializedResource<SpQuery>;
  readonly resolutions: QueryResolutions;
};

type PendingRefresh = {
  readonly resource: SpecifyResource<SpQuery>;
  readonly snapshot: SerializedResource<SpQuery>;
};

type FailedRefresh = {
  readonly minimumVersion: number | undefined;
  readonly error: string;
};

const isOlderVersion = (
  snapshot: SerializedResource<SpQuery>,
  version: number | null | undefined
): boolean =>
  typeof snapshot.version === 'number' &&
  typeof version === 'number' &&
  snapshot.version < version;

export function useQueryRefresh(
  resource: SpecifyResource<SpQuery>,
  getLocal = (): SerializedResource<SpQuery> => serializeResource(resource),
  onRefreshed?: (definition: SerializedResource<SpQuery>) => void,
  metadataRefreshSource?: SpecifyResource<SpQuery>
): {
  readonly savedQuery: React.MutableRefObject<SerializedResource<SpQuery>>;
  readonly refreshQuery: (minimumVersion?: number) => void;
  readonly conflictDialog: JSX.Element | null;
} {
  const savedQuery = React.useRef(serializeResource(resource));
  const activeResource = React.useRef(resource);
  const binding = React.useRef<object>();
  // Read edits made while the reload request was in flight.
  const latest = React.useRef({ getLocal, onRefreshed });
  latest.current = { getLocal, onRefreshed };
  const [pending, setPending] = React.useState<PendingRefresh>();
  const pendingRef = React.useRef<PendingRefresh>();
  const [failedRefresh, setFailedRefresh] = React.useState<FailedRefresh>();
  const refreshAttempt = React.useRef(0);
  const [resolutions, setResolutions] = React.useState<QueryResolutions>({});
  const [outdated, setOutdated] = React.useState(false);
  const loading = React.useContext(LoadingContext);

  function updatePending(value: PendingRefresh | undefined): void {
    pendingRef.current = value;
    setPending(value);
  }

  React.useLayoutEffect(() => {
    const token = {};
    binding.current = token;
    activeResource.current = resource;
    savedQuery.current = serializeResource(resource);
    pendingRef.current = undefined;
    setPending(undefined);
    setFailedRefresh(undefined);
    setResolutions({});
    setOutdated(false);
    return (): void => {
      if (binding.current === token) binding.current = undefined;
    };
  }, [resource]);

  function isStale(server: SerializedResource<SpQuery>): boolean {
    return (
      isOlderVersion(server, savedQuery.current.version) ||
      isOlderVersion(server, resource.get('version')) ||
      (pendingRef.current?.resource === resource &&
        isOlderVersion(server, pendingRef.current.snapshot.version))
    );
  }

  function reconcile(
    server: SerializedResource<SpQuery>,
    choices: QueryResolutions = {},
    token = binding.current
  ): void {
    if (
      token === undefined ||
      binding.current !== token ||
      activeResource.current !== resource ||
      isStale(server)
    )
      return;
    const result = reconcileQuery(
      savedQuery.current,
      latest.current.getLocal(),
      server,
      choices
    );
    if (result.conflicts.length > 0) {
      updatePending({ resource, snapshot: server });
      setResolutions(choices);
      setOutdated(false);
    } else {
      const baseline = savedQuery.current;
      savedQuery.current = server;
      // Metadata saves send the complete query. Keep the exact server field records.
      const definition =
        metadataRefreshSource === undefined
          ? result.definition
          : { ...result.definition, fields: server.fields };
      resource.bulkSet(definition);
      if (binding.current !== token) return;
      /*
       * A sharing change can advance the server version without changing the
       * definition. Applying such server-only changes is not a local edit,
       * so it must not leave the resource marked as needing a save.
       */
      if (!result.retainsLocalChanges) {
        overwriteReadOnly(resource, 'needsSaved', false);
        resource.trigger('clean');
      }
      const event: QueryRefreshEvent = {
        baseline,
        server,
        resolutions: choices,
      };
      resource.trigger('query:refreshed', event);
      if (binding.current !== token) return;
      latest.current.onRefreshed?.(definition);
      updatePending(undefined);
      setOutdated(false);
    }
  }
  React.useLayoutEffect(() => {
    if (metadataRefreshSource === undefined) return undefined;
    const handleRefresh = ({ server }: QueryRefreshEvent): void =>
      reconcile(server);
    metadataRefreshSource.on('query:refreshed', handleRefresh);
    return (): void => {
      metadataRefreshSource.off('query:refreshed', handleRefresh);
    };
  }, [metadataRefreshSource, resource]);
  const pendingSnapshot =
    pending?.resource === resource ? pending.snapshot : undefined;
  const conflicts =
    pendingSnapshot === undefined || outdated
      ? []
      : reconcileQuery(savedQuery.current, getLocal(), pendingSnapshot)
          .conflicts;

  function refreshQuery(minimumVersion?: number): void {
    const token = binding.current;
    if (token === undefined) return;
    const attempt = ++refreshAttempt.current;
    setFailedRefresh(undefined);
    const fetchSnapshot = async (staleAttempts = 0): Promise<void> => {
      let server: SpecifyResource<SpQuery>;
      try {
        server = await hijackBackboneAjax(
          [],
          () => new tables.SpQuery.Resource({ id: resource.id }).fetch(),
          undefined,
          'silent'
        );
      } catch (error) {
        if (binding.current === token && refreshAttempt.current === attempt)
          setFailedRefresh({
            minimumVersion,
            error: error instanceof Error ? error.message : String(error),
          });
        return;
      }
      if (binding.current !== token) return;
      const snapshot = serializeResource(server);
      if (isOlderVersion(snapshot, minimumVersion)) {
        // Superseded requests can still apply a fresh snapshot, but only the
        // current request should retry or report a failure.
        if (refreshAttempt.current !== attempt) return;
        if (staleAttempts < 2) return fetchSnapshot(staleAttempts + 1);
        setFailedRefresh({
          minimumVersion,
          error: queryText.queryRefreshOutdated(),
        });
        return;
      }
      reconcile(snapshot, {}, token);
    };
    loading(
      // A new resource bypasses fetch()'s populated-instance cache.
      fetchSnapshot()
    );
  }

  return {
    savedQuery,
    refreshQuery,
    conflictDialog:
      failedRefresh !== undefined ? (
        <Dialog
          header={queryText.queryRefreshFailedTitle()}
          onClose={(): void => setFailedRefresh(undefined)}
          buttons={
            <>
              <Button.DialogClose>{commonText.close()}</Button.DialogClose>
              <Button.Success
                onClick={(): void => refreshQuery(failedRefresh.minimumVersion)}
              >
                {queryText.retryQueryRefresh()}
              </Button.Success>
            </>
          }
        >
          <p role="alert">
            {queryText.queryRefreshFailed({ error: failedRefresh.error })}
          </p>
        </Dialog>
      ) : pendingSnapshot === undefined ? null : (
        <Dialog
          header={formsText.saveConflict()}
          onClose={(): void => {
            updatePending(undefined);
            setOutdated(false);
          }}
          buttons={
            <>
              <Button.DialogClose>{commonText.cancel()}</Button.DialogClose>
              <Button.Success
                disabled={
                  outdated ||
                  conflicts.some(({ path }) => resolutions[path] === undefined)
                }
                onClick={(): void => {
                  if (activeResource.current !== resource) return;
                  if (isStale(pendingSnapshot)) setOutdated(true);
                  else reconcile(pendingSnapshot, resolutions);
                }}
              >
                {commonText.apply()}
              </Button.Success>
            </>
          }
        >
          {outdated ? (
            <p role="alert">{queryText.queryRefreshOutdated()}</p>
          ) : (
            <p>{queryText.queryRefreshConflict()}</p>
          )}
          {conflicts.map(({ path, local, server }) => (
            <Label.Block key={path}>
              {path}
              <pre>
                {queryText.localQueryChanges()}: {JSON.stringify(local)}
              </pre>
              <pre>
                {queryText.serverQueryChanges()}: {JSON.stringify(server)}
              </pre>
              <Select
                value={resolutions[path] ?? ''}
                onValueChange={(value): void => {
                  if (value === 'local' || value === 'server')
                    setResolutions({
                      ...resolutions,
                      [path]: value === 'local' ? 'local' : 'server',
                    });
                }}
              >
                <option value="" disabled>
                  {queryText.chooseQueryChanges()}
                </option>
                <option value="local">{queryText.localQueryChanges()}</option>
                <option value="server">{queryText.serverQueryChanges()}</option>
              </Select>
            </Label.Block>
          ))}
        </Dialog>
      ),
  };
}
