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

// Country names come from localization/common.ts. Keep accents significant
// so custom names like Region remain distinct from Région.
const localizedRankNames: Record<GeoLocateLevel, ReadonlySet<string>> = {
  country: new Set(['страна', 'país', 'pays', 'країна', 'land', 'zemlja']),
  state: new Set([
    'штат',
    'область',
    'région',
    'état',
    'estado',
    'bundesland',
    'kanton',
    'savezna država',
    'delstat',
  ]),
  county: new Set([
    'округ',
    'район',
    'département',
    'comté',
    'condado',
    'bezirk',
    'landkreis',
    'županija',
    'fylke',
  ]),
};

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
): GeoLocateLevel | undefined => {
  const englishLevel = geoLocateLevelForRankName(rankName);
  if (englishLevel !== undefined) return englishLevel;
  if (rankName === undefined) return undefined;
  const normalizedName = rankName.toLowerCase();
  const level = geoLocateLevels[rankId];
  if (level !== undefined)
    return localizedRankNames[level].has(normalizedName) ? level : undefined;
  return (['country', 'state', 'county'] as const).find((candidate) =>
    localizedRankNames[candidate].has(normalizedName)
  );
};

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
