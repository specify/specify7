import type { RA } from '../../utils/types';
import {
  getTreeDefinitionItems,
  getTreeDefinitions,
} from '../InitialContext/treeRanks';
import type { MappingPath } from '../WbPlanView/Mapper';
import {
  formatTreeDefinition,
  formatTreeRank,
  getNameFromTreeDefinitionName,
  getNameFromTreeRankName,
  valueIsTreeDefinition,
  valueIsTreeRank,
} from '../WbPlanView/mappingHelpers';

type GeoLocateLevel = 'country' | 'state' | 'county';

/**
 * Standard Specify Geography ranks; intermediate custom ranks may be inserted.
 * geoLocateLevels maps Specify’s standard geography rank IDs to GEOLocate’s
 * three structured geography fields: country, state, and county. English
 * names take precedence when IDs are occupied; IDs also recognize localized
 * standard ranks, such as Pays.
 */
const geoLocateLevels: Partial<Record<number, GeoLocateLevel>> = {
  200: 'country',
  300: 'state',
  400: 'county',
} as const;

export const hasGeographyMetadata = (): boolean =>
  getTreeDefinitionItems('Geography', true, 'all') !== undefined;

const getGeographyDefinitions = () =>
  hasGeographyMetadata() ? getTreeDefinitions('Geography', 'all') : [];

const geoLocateLevelForRankName = (
  rankName?: string
): GeoLocateLevel | undefined => {
  const name = rankName?.toLowerCase();
  return name === 'country' || name === 'state' || name === 'county'
    ? name
    : undefined;
};

export const geoLocateLevel = (
  rankId: number,
  rankName?: string
): GeoLocateLevel | undefined =>
  geoLocateLevelForRankName(rankName) ?? geoLocateLevels[rankId];

export function geographyRankPaths(): RA<MappingPath> {
  return getGeographyDefinitions().flatMap(({ definition, ranks }) =>
    ranks
      .filter(({ rankId, name }) => geoLocateLevel(rankId, name) !== undefined)
      .flatMap(({ name }) => [
        ['Locality', 'geography', formatTreeRank(name), 'name'],
        [
          'Locality',
          'geography',
          formatTreeDefinition(definition.name),
          formatTreeRank(name),
          'name',
        ],
      ])
  );
}

export function geoLocateLevelForPath(
  path: MappingPath
): ReturnType<typeof geoLocateLevel> {
  if (
    path[0] !== 'locality' ||
    path[1] !== 'geography' ||
    path.at(-1) !== 'name' ||
    !valueIsTreeRank(path.at(-2)) ||
    (path.length !== 4 &&
      !(path.length === 5 && valueIsTreeDefinition(path[2])))
  )
    return undefined;

  const rankName = getNameFromTreeRankName(path.at(-2)!).toLowerCase();
  if (!hasGeographyMetadata()) return geoLocateLevelForRankName(rankName);

  const definitionName =
    path.length === 5
      ? getNameFromTreeDefinitionName(path[2]).toLowerCase()
      : undefined;
  const rankIds = new Set(
    getGeographyDefinitions()
      .filter(
        ({ definition }) =>
          definitionName === undefined ||
          definition.name.toLowerCase() === definitionName
      )
      .flatMap(({ ranks }) =>
        ranks
          .filter(({ name }) => name.toLowerCase() === rankName)
          .map(({ rankId }) => rankId)
      )
  );
  const levels = new Set(
    [...rankIds].map((rankId) => geoLocateLevel(rankId, rankName))
  );
  if (levels.size > 1)
    console.warn(`Ambiguous Geography rank in mapping: ${path.join('.')}`);
  return levels.size === 1 ? [...levels][0] : undefined;
}
