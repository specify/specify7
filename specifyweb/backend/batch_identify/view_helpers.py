import re
from collections.abc import Iterable
from typing import Any, Literal

from django.db.models import IntegerField, Prefetch, Q
from django.db.models.functions import Cast

from specifyweb.specify.models import Collectionobject, Determination
from specifyweb.specify.utils.uiformatters import FormatMismatch, catalog_formats

_YEAR_CATALOG_NUMBER_DELIMITERS = '-/|._:; *$%#@'
_YEAR_CATALOG_NUMBER_DELIMITER_CLASS = re.escape(_YEAR_CATALOG_NUMBER_DELIMITERS)
_STORED_YEAR_CATALOG_NUMBER_RE = re.compile(
    rf'(?<!\d)(?P<year>\d{{4}})[{_YEAR_CATALOG_NUMBER_DELIMITER_CLASS}]+(?P<number>\d+)$'
)
_ENTRY_YEAR_CATALOG_NUMBER_RE = re.compile(
    rf'(?<!\d)(?P<year>\d{{4}})[{_YEAR_CATALOG_NUMBER_DELIMITER_CLASS}]+(?P<number>\d+)(?!\d)'
)
MAX_RESOLVE_COLLECTION_OBJECTS = 1000
_NUMERIC_CATALOG_NUMBER_QUERY_REGEX = r'^[0-9]+$'
_METADATA_KEYS = {
    'id',
    'resource_uri',
    'recordset_info',
    '_tablename',
    'version',
}

CatalogToken = int | Literal['-']
YearBasedCatalogRange = tuple[int, int, int]

def _is_possible_catalog_year(year: int) -> bool:
    return 1000 <= year <= 2999

def _tokenize_catalog_entry(entry: str) -> list[CatalogToken]:
    tokens: list[CatalogToken] = []
    current_number: list[str] = []

    for character in entry:
        if character.isdigit():
            current_number.append(character)
            continue

        if len(current_number) > 0:
            tokens.append(int(''.join(current_number)))
            current_number = []

        if character == '-':
            tokens.append('-')

    if len(current_number) > 0:
        tokens.append(int(''.join(current_number)))

    return tokens

def _split_catalog_line(line: str) -> list[str]:
    # Spaces and semicolons can separate either entries or a year and its number.
    protected = iter(
        match for match in _ENTRY_YEAR_CATALOG_NUMBER_RE.finditer(line)
        if _is_possible_catalog_year(int(match['year']))
    )
    year = next(protected, None)
    parts = []
    start = 0
    for separator in re.finditer(r'[,;]+|(?<![-\s])\s+(?![-\s])', line):
        while year and year.end() <= separator.start():
            year = next(protected, None)
        if year and year.start() <= separator.start():
            continue
        parts.append(line[start:separator.start()])
        start = separator.end()
    parts.append(line[start:])
    return parts


def resolve_catalog_entries(collection, user, entries: list[str]):
    """Resolve identifiers before the range parser can discard their prefixes."""
    entries = list(dict.fromkeys(entry.strip() for entry in entries if entry.strip()))
    if not entries:
        raise ValueError('Provide at least one catalog number.')
    formats = catalog_formats(collection, user)
    # Check whole lines first so embedded delimiters in real identifiers
    # survive. A pasted list can also contain several identifiers per line.
    groups = {line: [part.strip() for part in line.split(',')] for line in entries}
    tokens = {part: _split_catalog_line(part) for parts in groups.values() for part in parts}
    terms = set(entries).union(tokens, *tokens.values())
    candidates = {}
    formatted = set()
    for entry in terms:
        if not entry or entry.isdigit():
            continue
        for type_id, formatter in formats.items():
            if formatter is None:
                continue
            try:
                variant, parts = formatter.parse_input(entry, allow_manual=False)
            except FormatMismatch:
                continue
            if variant.needs_autonumber(parts):
                continue
            formatted.add(entry)
            normalized = variant.canonicalize(parts)
            if normalized != entry:
                candidates.setdefault((normalized.casefold(), type_id), []).append(entry)

    # Fetch candidates in one lookup. Exact stored identifiers always win.
    raw = {term.casefold() for term in terms if term and not term.isdigit()}
    rows = Collectionobject.objects.filter(
        collectionmemberid=collection.id,
        catalognumber__in=raw.union(number for number, _ in candidates),
    ).values_list('id', 'catalognumber', 'collectionobjecttype_id')
    exact, expanded = {}, {}
    for pk, number, cot in rows:
        key = number.casefold()
        exact.setdefault(key, set()).add(pk)
        for term in candidates.get((key, cot if cot in formats else None), []):
            expanded.setdefault(term, set()).add(pk)

    ranges, missing, matches = [], [], set()
    mixed = any(fmt and fmt.alternatives for fmt in formats.values())
    def resolved(term):
        return term.casefold() in exact or term in formatted

    for line, groups_on_line in groups.items():
        parts = [line] if resolved(line) else [
            token for part in groups_on_line for token in ([part] if resolved(part) else tokens[part])
        ]
        for entry in parts:
            if not entry:
                continue
            ids = exact.get(entry.casefold()) or expanded.get(entry)
            if ids:
                matches.update(ids)
            elif (entry in formatted or not any(c.isdigit() for c in entry)
                  or (any(c.isalpha() for c in entry)
                      and (mixed or not re.fullmatch(r"[A-Za-z]+[0-9]{9}", entry)))):
                missing.append(entry)
            else:
                ranges.append(entry)
    numeric, years = parse_catalog_number_requests(ranges) if ranges else ([], {})
    return numeric, years, matches, missing


def parse_catalog_number_requests(
    entries: Iterable[str],
) -> tuple[list[tuple[int, int]], dict[int, list[YearBasedCatalogRange]]]:
    numeric_ranges: list[tuple[int, int]] = []
    year_based_ranges: dict[int, list[YearBasedCatalogRange]] = {}

    for raw_entry in entries:
        entry = raw_entry.strip()
        if entry == '':
            continue

        year_matches = [
            match
            for match in _ENTRY_YEAR_CATALOG_NUMBER_RE.finditer(entry)
            if _is_possible_catalog_year(int(match.group('year')))
        ]
        if len(year_matches) > 0:
            index = 0
            while index < len(year_matches):
                current_match = year_matches[index]
                year = int(current_match.group('year'))
                start_text = current_match.group('number')
                start = int(start_text)
                end = start
                width = len(start_text)

                if index + 1 < len(year_matches):
                    next_match = year_matches[index + 1]
                    if (
                        int(next_match.group('year')) == year
                        and '-' in entry[current_match.end() : next_match.start()]
                    ):
                        end_text = next_match.group('number')
                        end = int(end_text)
                        width = max(width, len(end_text))
                        index += 1

                if start > end:
                    start, end = end, start
                year_based_ranges.setdefault(year, []).append((start, end, width))
                index += 1

        entry_segments: list[str] = []
        cursor = 0
        for match in year_matches:
            entry_segments.append(entry[cursor : match.start()])
            entry_segments.append(' ' * (match.end() - match.start()))
            cursor = match.end()
        entry_segments.append(entry[cursor:])

        numeric_entry = ''.join(entry_segments)
        tokens = _tokenize_catalog_entry(numeric_entry)
        if not any(isinstance(token, int) for token in tokens):
            continue

        index = 0
        while index < len(tokens):
            token = tokens[index]
            if token == '-':
                index += 1
                continue

            start = token
            end = start
            if (
                index + 2 < len(tokens)
                and tokens[index + 1] == '-'
                and isinstance(tokens[index + 2], int)
            ):
                end = tokens[index + 2]
                index += 3
            else:
                index += 1

            if start > end:
                start, end = end, start
            numeric_ranges.append((start, end))

    if len(numeric_ranges) == 0 and len(year_based_ranges) == 0:
        raise ValueError('Provide at least one catalog number.')

    return numeric_ranges, year_based_ranges

def _build_catalog_query(ranges: Iterable[tuple[int, int]]) -> Q:
    range_query = Q()
    for start, end in ranges:
        if start == end:
            range_query |= Q(catalog_number_int=start)
        else:
            range_query |= Q(
                catalog_number_int__gte=start,
                catalog_number_int__lte=end,
            )
    return Q(catalognumber__regex=_NUMERIC_CATALOG_NUMBER_QUERY_REGEX) & range_query

def _build_year_based_catalog_candidate_query(
    year_based_ranges: dict[int, list[YearBasedCatalogRange]]
) -> Q:
    query = Q()
    for year in year_based_ranges:
        query |= Q(
            catalognumber__regex=(
                rf'(^|.*[^0-9]){year}[{_YEAR_CATALOG_NUMBER_DELIMITER_CLASS}]+[0-9]+$'
            )
        )
    return query

def _extract_year_based_catalog_identifier(
    catalog_number: str,
) -> tuple[int, int, int] | None:
    year_match = _STORED_YEAR_CATALOG_NUMBER_RE.search(catalog_number)
    if year_match is None:
        return None

    year = int(year_match.group('year'))
    if not _is_possible_catalog_year(year):
        return None

    number_text = year_match.group('number')
    return year, int(number_text), len(number_text)

def _matches_year_based_ranges(
    year_based_ranges: dict[int, list[YearBasedCatalogRange]],
    catalog_number: str,
) -> bool:
    identifier = _extract_year_based_catalog_identifier(catalog_number)
    if identifier is None:
        return False

    year, sequence_number, _width = identifier
    return any(
        start <= sequence_number <= end
        for start, end, _range_width in year_based_ranges.get(year, [])
    )

def _sort_collection_objects(
    collection_objects: Iterable[Collectionobject],
) -> list[Collectionobject]:
    return sorted(
        collection_objects,
        key=lambda collection_object: (collection_object.catalognumber, collection_object.id),
    )

def find_unmatched_catalog_numbers(
    numeric_ranges: Iterable[tuple[int, int]],
    year_based_ranges: dict[int, list[YearBasedCatalogRange]],
    matched_catalog_numbers: set[int],
    matched_year_based_catalog_numbers: set[tuple[int, int]],
) -> list[str]:
    requested_numbers: set[int] = set()
    for start, end in numeric_ranges:
        requested_numbers.update(range(start, end + 1))

    requested_year_based_numbers: set[tuple[int, int]] = set()
    requested_year_based_widths: dict[tuple[int, int], int] = {}
    for year, ranges in year_based_ranges.items():
        for start, end, width in ranges:
            for number in range(start, end + 1):
                requested_year_based_numbers.add((year, number))
                requested_year_based_widths[(year, number)] = max(
                    requested_year_based_widths.get((year, number), 0),
                    width,
                )

    unmatched_numeric_numbers = sorted(
        requested_numbers - matched_catalog_numbers,
        key=int,
    )
    unmatched_year_based_numbers = sorted(
        requested_year_based_numbers - matched_year_based_catalog_numbers
    )

    return [
        *(str(number) for number in unmatched_numeric_numbers),
        *(
            f'{year:04d}-{number:0{requested_year_based_widths[(year, number)]}d}'
            for year, number in unmatched_year_based_numbers
        ),
    ]

def sanitize_determination_payload(payload: dict[str, Any]) -> dict[str, Any]:
    return {
        key: value
        for key, value in payload.items()
        if key.lower() not in _METADATA_KEYS and key.lower() != 'collectionobject'
    }

def parse_catalog_numbers(request_data: dict[str, Any]) -> list[str]:
    catalog_numbers = request_data.get('catalogNumbers')
    if not isinstance(catalog_numbers, list):
        raise ValueError("'catalogNumbers' must be a list of strings.")
    if not all(isinstance(entry, str) for entry in catalog_numbers):
        raise ValueError("'catalogNumbers' must be a list of strings.")
    return catalog_numbers

def parse_validate_only(request_data: dict[str, Any]) -> bool:
    validate_only = request_data.get('validateOnly', False)
    if not isinstance(validate_only, bool):
        raise ValueError("'validateOnly' must be a boolean.")
    return validate_only

def fetch_collection_objects_by_catalog_requests(
    collection_id: int,
    numeric_ranges: list[tuple[int, int]],
    year_based_ranges: dict[int, list[YearBasedCatalogRange]],
    include_current_determinations: bool = True,
    max_results: int | None = None,
    exact_ids: set[int] | None = None,
) -> list[Collectionobject]:
    queryset = (
        Collectionobject.objects.filter(collectionmemberid=collection_id)
        .exclude(catalognumber__isnull=True)
        .exclude(catalognumber='')
        .select_related('collectionobjecttype__taxontreedef')
        .only(
            'id',
            'catalognumber',
            'collectionobjecttype_id',
            'collectionobjecttype__name',
            'collectionobjecttype__taxontreedef_id',
            'collectionobjecttype__taxontreedef__name',
        )
    )
    if include_current_determinations:
        queryset = queryset.prefetch_related(
            Prefetch(
                'determinations',
                queryset=Determination.objects.only('id', 'iscurrent'),
                to_attr='prefetched_determinations',
            )
        )

    collection_objects_by_id: dict[int, Collectionobject] = {}
    if exact_ids:
        collection_objects_by_id.update((obj.id, obj) for obj in queryset.filter(id__in=exact_ids))
    if len(numeric_ranges) > 0:
        numeric_queryset = (
            queryset.annotate(catalog_number_int=Cast('catalognumber', IntegerField()))
            .filter(_build_catalog_query(numeric_ranges))
            .order_by('catalognumber', 'id')
        )
        for collection_object in numeric_queryset:
            collection_objects_by_id[collection_object.id] = collection_object

    if len(year_based_ranges) > 0:
        year_queryset = queryset.filter(
            _build_year_based_catalog_candidate_query(year_based_ranges)
        ).order_by('catalognumber', 'id')
        for collection_object in year_queryset:
            if _matches_year_based_ranges(year_based_ranges, collection_object.catalognumber):
                collection_objects_by_id[collection_object.id] = collection_object

    collection_objects = _sort_collection_objects(collection_objects_by_id.values())
    if isinstance(max_results, int):
        collection_objects = collection_objects[:max_results]
    return collection_objects

def fetch_collection_objects_by_ids(
    collection_id: int,
    collection_object_ids: list[int],
    order_by_id: bool = False,
) -> tuple[list[Collectionobject], list[int]]:
    queryset = Collectionobject.objects.filter(
        collectionmemberid=collection_id,
        id__in=collection_object_ids,
    ).select_related('collectionobjecttype__taxontreedef')
    if order_by_id:
        queryset = queryset.order_by('id')

    collection_objects = list(queryset)
    existing_collection_object_ids = {
        collection_object.id for collection_object in collection_objects
    }
    missing_collection_object_ids = [
        collection_object_id
        for collection_object_id in collection_object_ids
        if collection_object_id not in existing_collection_object_ids
    ]
    return collection_objects, missing_collection_object_ids

def fetch_matched_catalog_number_identifiers(
    collection_id: int,
    numeric_ranges: list[tuple[int, int]],
    year_based_ranges: dict[int, list[YearBasedCatalogRange]],
) -> tuple[set[int], set[tuple[int, int]]]:
    base_queryset = (
        Collectionobject.objects.filter(collectionmemberid=collection_id)
        .exclude(catalognumber__isnull=True)
        .exclude(catalognumber='')
    )

    matched_numeric_numbers: set[int] = set()
    if len(numeric_ranges) > 0:
        matched_numeric_numbers = {
            catalog_number
            for catalog_number in base_queryset.annotate(
                catalog_number_int=Cast('catalognumber', IntegerField())
            )
            .filter(_build_catalog_query(numeric_ranges))
            .values_list('catalog_number_int', flat=True)
            if isinstance(catalog_number, int)
        }

    matched_year_based_numbers: set[tuple[int, int]] = set()
    if len(year_based_ranges) > 0:
        for catalog_number in (
            base_queryset.filter(
                _build_year_based_catalog_candidate_query(year_based_ranges)
            ).values_list('catalognumber', flat=True)
        ):
            if not isinstance(catalog_number, str):
                continue
            identifier = _extract_year_based_catalog_identifier(catalog_number)
            if identifier is None:
                continue
            year, sequence_number, _width = identifier
            if any(
                start <= sequence_number <= end
                for start, end, _range_width in year_based_ranges.get(year, [])
            ):
                matched_year_based_numbers.add((year, sequence_number))

    return matched_numeric_numbers, matched_year_based_numbers

def extract_matched_catalog_number_identifiers(
    collection_objects: Iterable[Collectionobject],
) -> tuple[set[int], set[tuple[int, int]]]:
    matched_numeric_numbers: set[int] = set()
    matched_year_based_numbers: set[tuple[int, int]] = set()

    for collection_object in collection_objects:
        catalog_number = collection_object.catalognumber
        if not isinstance(catalog_number, str):
            continue

        if catalog_number.isdigit():
            matched_numeric_numbers.add(int(catalog_number))
            continue

        identifier = _extract_year_based_catalog_identifier(catalog_number)
        if identifier is None:
            continue

        year, sequence_number, _width = identifier
        matched_year_based_numbers.add((year, sequence_number))

    return matched_numeric_numbers, matched_year_based_numbers

def extract_current_determination_ids(collection_objects: Iterable[Collectionobject]) -> list[int]:
    current_determination_ids: list[int] = []
    for collection_object in collection_objects:
        determinations = getattr(collection_object, 'prefetched_determinations', [])
        current_determination_id = next(
            (
                determination.id
                for determination in determinations
                if determination.iscurrent is True
            ),
            None,
        )
        if isinstance(current_determination_id, int):
            current_determination_ids.append(current_determination_id)

    return current_determination_ids

def parse_collection_object_ids(request_data: dict[str, Any]) -> list[int]:
    collection_object_ids = request_data.get('collectionObjectIds')
    if not isinstance(collection_object_ids, list):
        raise ValueError("'collectionObjectIds' must be a list of numbers.")
    if not all(
        isinstance(collection_object_id, int)
        for collection_object_id in collection_object_ids
    ):
        raise ValueError("'collectionObjectIds' must be a list of numbers.")

    deduplicated_ids: list[int] = []
    seen: set[int] = set()
    for collection_object_id in collection_object_ids:
        if collection_object_id <= 0 or collection_object_id in seen:
            continue
        seen.add(collection_object_id)
        deduplicated_ids.append(collection_object_id)

    if len(deduplicated_ids) == 0:
        raise ValueError('Provide at least one collection object ID.')

    return deduplicated_ids

def _resolve_collection_object_taxon_tree_def_id(
    collection_object: Collectionobject,
    fallback_taxon_tree_def_id: int | None,
) -> int | None:
    return (
        collection_object.collectionobjecttype.taxontreedef_id
        if collection_object.collectionobjecttype is not None
        else fallback_taxon_tree_def_id
    )

def _resolve_collection_object_taxon_tree_name(
    collection_object: Collectionobject,
    fallback_taxon_tree_name: str | None,
) -> str | None:
    return (
        collection_object.collectionobjecttype.taxontreedef.name
        if collection_object.collectionobjecttype is not None
        else fallback_taxon_tree_name
    )

def has_single_effective_collection_object_taxon_tree(
    collection_objects: Iterable[Collectionobject],
    fallback_taxon_tree_def_id: int | None,
) -> bool:
    effective_taxon_tree_def_ids = {
        _resolve_collection_object_taxon_tree_def_id(
            collection_object,
            fallback_taxon_tree_def_id,
        )
        for collection_object in collection_objects
    }
    if len(effective_taxon_tree_def_ids) == 0:
        return True
    if None in effective_taxon_tree_def_ids:
        return False
    return len(effective_taxon_tree_def_ids) == 1

def build_taxon_tree_groups(
    collection_objects: Iterable[Collectionobject],
    fallback_taxon_tree_def_id: int | None,
    fallback_taxon_tree_name: str | None,
) -> list[dict[str, Any]]:
    grouped: dict[int | None, dict[str, Any]] = {}
    for collection_object in collection_objects:
        tree_def_id = _resolve_collection_object_taxon_tree_def_id(
            collection_object,
            fallback_taxon_tree_def_id,
        )
        tree_name = _resolve_collection_object_taxon_tree_name(
            collection_object,
            fallback_taxon_tree_name,
        )
        group = grouped.setdefault(
            tree_def_id,
            {
                'taxonTreeDefId': tree_def_id,
                'taxonTreeName': tree_name,
                'collectionObjectIds': [],
                'catalogNumbers': [],
                'collectionObjectTypeNames': set(),
            },
        )
        group['collectionObjectIds'].append(collection_object.id)
        if isinstance(collection_object.catalognumber, str):
            group['catalogNumbers'].append(collection_object.catalognumber)

        collection_object_type_name = (
            collection_object.collectionobjecttype.name
            if collection_object.collectionobjecttype is not None
            else None
        )
        if isinstance(collection_object_type_name, str):
            group['collectionObjectTypeNames'].add(collection_object_type_name)
        else:
            group['collectionObjectTypeNames'].add('Default Collection Object Type')

    groups = sorted(
        grouped.values(),
        key=lambda group: (group['taxonTreeName'] is None, group['taxonTreeName'] or ''),
    )
    for group in groups:
        group['collectionObjectIds'] = sorted(group['collectionObjectIds'])
        group['catalogNumbers'] = sorted(group['catalogNumbers'])
        group['collectionObjectTypeNames'] = sorted(group['collectionObjectTypeNames'])
    return groups
