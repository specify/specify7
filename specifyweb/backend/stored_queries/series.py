import re
from functools import reduce

from specifyweb.backend.stored_queries.utils import QuerySort

SERIES_MAX_ROWS = 10000

def series_post_query(
        session,
        query,
        limit=40,
        offset=0,
        sort_type=0,
        co_id_cat_num_pair_col_index=0,
        is_count=False
    ):
    """Transform the query results by removing the co_id:catnum pair column
    and adding a co_id colum and formatted catnum range column.
    Sort the results by the first catnum in the range."""

    def parse_catalog_for_comparing(s):
        def check_for_decimal(s):
            decimal_match = re.search(r'\d+\.\d+', s)
            if decimal_match:
                return decimal_match.group()
            return None

        try:
            num = int(s)
            return (num, '', '')
        except ValueError:
            decimal_match_str = check_for_decimal(s)
            if decimal_match_str:
                num, dec = decimal_match_str.split('.')
                match = re.search(rf'(\D*)({num}\.{dec})(.*)', s)
                if match:
                    prefix, number, postfix = match.groups()
                    prefix = prefix if prefix else ''
                    postfix = postfix if postfix else ''
                    return (int(float(number)), prefix, postfix)

            # Match integer-integer string, like "1234-5678" so that the number 12345678 is parsed
            match = re.search(r'^(\d+)-(\d+)$', s)
            if match:
                num1, num2 = match.groups()
                combined_number = int(str(num1) + str(num2))  # Concatenate as strings, then convert to int
                return (combined_number, '', '')

            # Match string-interger string, like "abc-1234" so that the number 1234 is parsed
            match = re.search(r'(\D*)(\d+)', s)
            if match:
                prefix, number = match.groups()
                prefix = prefix if prefix else ''
                return (int(number), prefix, '')

            match = re.search(r'(\D*)(\d+)(.*)', s)
            if match:
                prefix, number, postfix = match.groups()
                prefix = prefix if prefix else ''
                postfix = postfix if postfix else ''
                return (int(number), prefix, postfix)

            return (None, s, '')

    def catalog_sort_key(x):
        num, prefix, postfix = parse_catalog_for_comparing(x[1])
        return (prefix, num, postfix if num is not None else x[1])

    def are_adjacent(cat1, cat2):
        num1, prefix1, postfix1 = parse_catalog_for_comparing(cat1)
        num2, prefix2, postfix2 = parse_catalog_for_comparing(cat2)
        return prefix1 == prefix2 and \
               postfix1 == postfix2 and \
               num1 is not None and \
               num2 is not None and \
               (num1 + 1 == num2 or num1 == num2)

    def group_consecutive_ranges(lst):
        def group_consecutives(acc, x):
            if not acc or not are_adjacent(acc[-1][-1][1], x[1]):
                acc.append([x])
            else:
                acc[-1].append(x)
            return acc

        grouped = reduce(group_consecutives, lst, [])
        return [
            (','.join([x[0] for x in group]),
             f"{group[0][1]} - {group[-1][1]}" if len(group) > 1 else f"{group[0][1]}")
            for group in grouped
        ]

    def process_row(row):
        co_id_cat_num_seq = row[co_id_cat_num_pair_col_index]
        if row[co_id_cat_num_pair_col_index] is None:
            return []

        sorted_pairs = sorted(
            [[item if item else '0'
              for item in pair.split(':')]
              for pair in co_id_cat_num_seq.split(',') if isinstance(co_id_cat_num_seq, str)],
            key=catalog_sort_key
        )
        co_id_cat_num_consecutive_pairs = group_consecutive_ranges(sorted_pairs)
        return [
            [co_id, cat_num_series] + (
                list(row[1:]) if co_id_cat_num_pair_col_index == 0
                else list(row[:co_id_cat_num_pair_col_index]) + list(row[co_id_cat_num_pair_col_index + 1:])
            )
            for co_id, cat_num_series in co_id_cat_num_consecutive_pairs
        ]
    query_results = tuple(session.execute(query).all())
    # Process and flatten the results
    results = [item for sublist in map(process_row, query_results) for item in sublist]

    # Reorder the final results based on sort_type
    if sort_type == 2:
        results = results[::-1]

    if is_count:
        return results

    series_limit = limit if limit else SERIES_MAX_ROWS
    offset = offset if offset else 0
    return results[offset:offset + series_limit]

def contains_catalog_number(query_fields) -> bool:
    for query_field in query_fields:
        if query_field.fieldspec.get_field() and query_field.fieldspec.get_field().name.lower() == 'catalognumber':
            return True
    return False


def get_catalog_number_sorttype(query_fields) -> int:
    cat_num_sort_type = None
    for query_field in query_fields:
        if query_field.fieldspec.get_field() and query_field.fieldspec.get_field().name.lower() == 'catalognumber':
            cat_num_sort_type = query_field.sort_type
            break
    if cat_num_sort_type is None:
        raise ValueError("Expected catalogNumber field in query")
    return cat_num_sort_type


def resolve_count_series_query(session, query, query_fields):
    cat_num_sort_type = QuerySort.NONE
    for query_field in query_fields:
        if query_field.fieldspec.get_field() and query_field.fieldspec.get_field().name.lower() == 'catalognumber':
            cat_num_sort_type = query_field.sort_type
            break
    series_query = series_post_query(
        session=session,
        query=query,
        limit=SERIES_MAX_ROWS,
        offset=0,
        sort_type=cat_num_sort_type,
        is_count=True
    )
    return len(series_query)
