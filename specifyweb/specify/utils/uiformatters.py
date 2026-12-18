"""
Supports autonumbering mechanism
"""


import json
import logging
import re
import subprocess
import sys
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import NamedTuple
from collections.abc import Callable, Iterator, Sequence
from xml.etree import ElementTree

from django.core.exceptions import ObjectDoesNotExist
from django.db import connection
from django.db.models import IntegerField
from django.db.models.functions import Cast

logger = logging.getLogger(__name__)

from specifyweb.backend.context.app_resource import get_app_resource
from specifyweb.specify.datamodel import Table

from ..models import Splocalecontaineritem as Item
from ..api.filter_by_col import filter_by_collection

class AutonumberOverflowException(Exception):
    pass

ScopedFormatter = Callable[[Table, str], str]

class ScopeInfo(NamedTuple):
    db_id_field: str
    id: int
    scope: str
    django_id_field: str

def local_numbering_scope(objs, collection):
    if objs.model._meta.model_name == 'geocoorddetail':
        return objs.filter(locality__discipline=collection.discipline)
    return filter_by_collection(objs, collection)


def get_autonumber_group_filter(model, collection, format_name: str, check_shared=None):
    default = lambda objs: local_numbering_scope(objs, collection)

    scope_info = (
        ScopeInfo('collectionid', collection.id, 'coll', 'collectionmemberid') if hasattr(model, 'collectionmemberid') else
        ScopeInfo('disciplineid', collection.discipline.id, 'dsp', 'discipline_id') if hasattr(model, 'discipline_id') else
        ScopeInfo('divisionid', collection.discipline.division.id, 'div', 'division_id') if hasattr(model, 'division_id') else
        None
    )

    logger.info("autonumbering with %s and format_name = %r", scope_info, format_name)

    if scope_info is None or scope_info.db_id_field is None or scope_info.id is None:
        logger.debug("using default collection based autonumbering b/c of missing scope_info fields")
        return default

    sql = '''
    select distinct m.{db_id_field} from autonumsch_{scope} a
    inner join autonumberingscheme ans on ans.autonumberingschemeid = a.autonumberingschemeid
    inner join autonumsch_{scope} m on m.autonumberingschemeid = ans.autonumberingschemeid
    where a.{db_id_field} = %(gid)s and formatname = %(format_name)s
    '''.format(**scope_info._asdict())

    cursor = connection.cursor()
    try:
        cursor.execute(sql, {'gid': scope_info.id, 'format_name': format_name})
        rows = cursor.fetchall()
    finally:
        cursor.close()

    if len(rows) > 0:
        ids = [row[0] for row in rows]
        if check_shared and len(ids) > 1:
            check_shared(scope_info.scope, set(ids) - {scope_info.id})
        an_filter = {scope_info.django_id_field + '__in': ids}
        logger.debug("using %s for autonumber filtering", an_filter)
        return lambda objs: objs.filter(**an_filter)
    else:
        logger.debug("using default collection based autonumbering b/c no autonumsch was found")
        return default

class FormatMismatch(ValueError):
    status_code = 400

    def __init__(self, *args: object, value: str, formatter: str) -> None:
        super().__init__(*args)
        self.value = value
        self.formatter = formatter

class UIFormatter(NamedTuple):
    model_name: str
    field_name: str
    fields: list["Field"]
    format_name: str
    alternatives: tuple["UIFormatter", ...] = ()
    input_template: str | None = None

    def parse_regexp(self, *, abbreviated=False) -> str:
        patterns = []
        for i, field in enumerate(self.fields):
            pattern = field.wild_or_value_regexp()
            if abbreviated and isinstance(field, NumericField):
                # Do not guess where adjacent variable-width digits split.
                def has_boundary(step):
                    j = i + step
                    while 0 <= j < len(self.fields):
                        other = self.fields[j]
                        if isinstance(other, (ConstantField, SeparatorField)):
                            if re.search(r'[^0-9]', other.value or ''):
                                return True
                        elif not isinstance(other, YearField):
                            return isinstance(other, AlphaField)
                        j += step
                    return True

                if has_boundary(-1) and has_boundary(1):
                    pattern = f'{pattern}|[0-9]{{1,{field.size}}}'
            patterns.append(f'(?P<part{i}>{pattern})')
        return '^' + ''.join(patterns) + '$'

    def _match(self, value: str, *, abbreviated=False) -> Sequence[str] | None:
        if not isinstance(value, str):
            return None
        try:
            # A wrapper capture would renumber backreferences in standalone regexes.
            if len(self.fields) == 1 and isinstance(self.fields[0], RegexField):
                return (value,) if re.fullmatch(self.fields[0].wild_or_value_regexp(), value, re.ASCII) else None
            # Match the ASCII character classes used by the editor and overlap checker.
            match = re.fullmatch(self.parse_regexp(abbreviated=abbreviated), value, re.ASCII)
        except re.error as exc:
            raise FormatMismatch("Invalid regular expression", value=repr(value), formatter=self.format_name) from exc
        if match is None:
            return None
        return tuple(
            match[f'part{i}'].zfill(field.size) if abbreviated and isinstance(field, NumericField)
            else match[f'part{i}']
            for i, field in enumerate(self.fields)
        )

    def parse(self, value: str) -> Sequence[str]:
        parts = self._match(value)
        if parts is None:
            raise FormatMismatch(f"value {repr(value)} doesn't match formatter {self.value()}", value=repr(value), formatter=self.value())
        return parts

    def variants(self) -> Iterator["UIFormatter"]:
        yield self
        for variant in self.alternatives:
            # A schema assignment can reuse the definition on another field.
            yield variant._replace(model_name=self.model_name, field_name=self.field_name)

    @property
    def is_automatic(self) -> bool:
        return any(field.can_autonumber() for field in self.fields)

    def parse_input(self, value: str, *, allow_manual: bool = True) -> tuple["UIFormatter", Sequence[str]]:
        # An automatic sequence owns its exact values and masks. Otherwise the
        # first exact manual match preserves the input before any zero padding.
        for abbreviated in (False, True):
            match = None
            for variant in self.variants():
                if match is not None and not abbreviated and not variant.is_automatic:
                    continue
                parts = variant._match(value, abbreviated=abbreviated)
                if parts is None:
                    continue
                if match is not None and (abbreviated or match[0].is_automatic):
                    reason = "Ambiguous abbreviation" if abbreviated else "Ambiguous format"
                    raise FormatMismatch(reason, value=repr(value), formatter=self.format_name)
                match = variant, parts
            if match is not None:
                return match

            # Standalone regex sequences allow literal legacy identifiers.
            if (allow_manual and isinstance(value, str) and not self.alternatives and len(self.fields) == 1
                    and isinstance(self.fields[0], RegexSequenceField)):
                return self, (value,)

        if not self.alternatives:
            return self, self.parse(value)
        raise FormatMismatch("No matching format", value=repr(value), formatter=self.format_name)

    def value(self) -> str:
        return ''.join(f.value or '' for f in self.fields)

    def autonumber_placeholder(self) -> str | None:
        for variant in self.variants():
            if variant.is_automatic:
                placeholder = variant._placeholder()
                if placeholder is not None:
                    return placeholder
        return None

    def _placeholder(self) -> str | None:
        value = self.input_template if self.input_template is not None else self.value()
        try:
            parsed = self.parse(value)
        except FormatMismatch:
            return None
        return value if self.needs_autonumber(parsed) else None

    def needs_autonumber(self, vals: Sequence[str]) -> bool:
        for f, v in zip(self.fields, vals):
            if f.is_wild(v):
                logger.debug("found wild field: %s with value: %s", f, v)
                return True
        logger.debug("no wild fields found")
        return False

    def autonumber_regexp(self, vals: Sequence[str]) -> str:
        return '^{}$'.format(''.join(
            f'({field.value_regexp() if field.is_wild(val) else re.escape(val)})'
            for field, val in zip(self.fields, vals)
        ))

    def fillin_year(self, vals: Sequence[str], year: int | None=None) -> list[str]:
        if year is None:
            year = date.today().year

        return [
            ("%d" % year) if field.by_year and field.is_wild(val) else val
            for field, val in zip(self.fields, vals)
        ]

    def autonumber_queryset(self, collection, model, with_year: list[str], check_shared=None):
        fieldname = self.field_name.lower()
        group_filter = get_autonumber_group_filter(model, collection, self.format_name, check_shared)
        # SQL's $ can match before a final newline. Only full primary matches
        # are candidates for the sequence.
        sequence_pattern = self.autonumber_regexp(with_year)[:-1] + r'\z'
        objs = model.objects.filter(**{fieldname + '__regex': sequence_pattern}).exclude(**{fieldname: ''})
        order = Cast(fieldname, IntegerField()).desc() if self.numeric_catalog else '-' + fieldname
        return group_filter(objs).order_by(order)

    @property
    def numeric_catalog(self) -> bool:
        return len(self.fields) == 1 and isinstance(self.fields[0], CNNField)

    def fill_vals_after(self, prior: str, request: Sequence[str] | None = None) -> list[str]:

        def inc_val(field: Field, val: str) -> str:
            size = field.size
            prefix = ''
            if isinstance(field, RegexSequenceField):
                prefix, val = val[:-size], val[-size:]
            format_code = f"%0{size}d"
            new_val = format_code % (1 + int(val))
            if len(new_val) > size:
                raise AutonumberOverflowException(
                    'created value: %s longer than limit: %d current max: %s' %
                    (new_val, size, prior))
            return prefix + new_val

        return [
            inc_val(field, val) if field.inc and (request is None or field.is_wild(request[i])) else val
            for i, (field, val) in enumerate(zip(self.fields, self.parse(prior)))
        ]

    def fill_vals_no_prior(self, vals: Sequence[str]) -> list[str]:
        return [
            field.first_value() if field.is_wild(val) else val
            for field, val in zip(self.fields, vals)
        ]

    def canonicalize(self, values: Sequence[str]) -> str:
        return ''.join([field.canonicalize(value) for field, value in zip(self.fields, values)])

class Field(NamedTuple):
    size: int
    value: str
    inc: bool
    by_year: bool

    def can_autonumber(self) -> bool:
        return self.inc or self.by_year

    def first_value(self) -> str:
        return "1".zfill(self.size)

    def wild_regexp(self) -> str:
        return re.escape(self.value)

    def value_regexp(self) -> str:
        return self.wild_regexp()

    def is_wild(self, value: str) -> bool:
        logger.debug("%s checking if value %s is wild", self, value)
        return bool(re.match("^%s$" % self.wild_regexp(), value) and not
                    re.match("^%s$" % self.value_regexp(), value))

    def wild_or_value_regexp(self) -> str:
        if self.can_autonumber():
            return f'{self.wild_regexp()}|{self.value_regexp()}'
        else:
            return self.value_regexp()

    def canonicalize(self, value: str) -> str:
        return value

class NumericField(Field):
    def __new__(cls, size, value=None, inc=False, by_year=False):
        value = size * '#'
        return Field.__new__(cls, size, value, inc, by_year)

    def value_regexp(self) -> str:
        return r'[0-9]{%d}' % self.size

class YearField(Field):
    def value_regexp(self) -> str:
        return r'[0-9]{%d}' % self.size

class AlphaNumField(Field):
    def value_regexp(self) -> str:
        return r'[a-zA-Z0-9]{%d}' % self.size

class AnyCharField(Field):
    def value_regexp(self) -> str:
        return r'.{%d}' % self.size

class RegexField(Field):
    def value_regexp(self) -> str:
        pattern = self.value
        if pattern.startswith('/'):
            pattern = pattern[1:]
        if pattern.startswith('^'):
            pattern = pattern[1:]
        if pattern.endswith('/'):
            pattern = pattern[:-1]
        if pattern.endswith('$'):
            pattern = pattern[:-1]
        return pattern

class RegexSequenceField(Field):
    """One literal prefix and an exact-width ASCII decimal suffix."""

    def value_regexp(self) -> str:
        return re.escape(self.value[:-self.size]) + f'[0-9]{{{self.size}}}'

    def is_wild(self, value: str) -> bool:
        return value == self.value

    def first_value(self) -> str:
        return self.value[:-self.size] + super().first_value()


class AlphaField(Field):
    def value_regexp(self) -> str:
        return r'[a-zA-Z]{%d}' % self.size

class ConstantField(Field):
    def is_wild(self, value: str) -> bool:
        return False

    def value_regexp(self) -> str:
        return self.wild_regexp()

class SeparatorField(Field):
    def is_wild(self, value: str) -> bool:
        return False

    def value_regexp(self) -> str:
        return self.wild_regexp()

class CNNField(NumericField):
    # CNN stands for Catalog Number Numeric, Specify's numeric catalog number formatter.
    def __new__(cls):
        return NumericField.__new__(cls, size=9, inc=9)

    def value_regexp(self) -> str:
        return r'[0-9]{0,%d}' % self.size

    def canonicalize(self, value: str) -> str:
        return value.zfill(self.size)


def _formatter_root(collection, user) -> ElementTree.Element:
    xml, _, _ = get_app_resource(collection, user, "UIFormatters")
    return ElementTree.XML(xml)


def get_uiformatter_by_name(collection, user, formatter_name: str) -> UIFormatter | None:
    return resolve_formatter(_formatter_root(collection, user), formatter_name)


def resolve_formatter(root, formatter_name, fallback=None, *, validate=True):
    node = next((node for node in root.iter('format') if node.get('name') == formatter_name), None)
    if node is None and fallback:
        return resolve_formatter(root, fallback, validate=validate)
    if node is None:
        return None
    formatter = read_formatter(node)
    if validate and formatter is not None and formatter.alternatives:
        validate_formats(formatter)
    return formatter


def read_formatter(node: ElementTree.Element) -> UIFormatter | None:
    name = node.attrib['name']
    external = (node.findtext('external') or '').strip()
    if external:
        if external.split('.')[-1] != 'CatalogNumberUIFieldFormatter':
            return None
        primary = UIFormatter('CollectionObject', 'CatalogNumber', [CNNField()], name)
    else:
        primary = UIFormatter(
            node.attrib['class'].split('.')[-1],
            node.attrib.get('fieldname') or node.attrib['fieldName'],
            list(map(new_field, node.findall('field'))), name,
        )

    def variant(element, fields):
        template = ''.join(
            str(date.today().year) if isinstance(field, YearField) and field.value == 'YEAR' and not field.by_year
            else (part.get('pattern') or field.value or '') if isinstance(field, RegexField)
            else field.value or ''
            for field, part in zip(fields, element.findall('field'))
        )
        return primary._replace(fields=fields, input_template=template)

    alternatives = tuple(
        variant(child, list(map(new_field, child.findall('field'))))
        for child in node.findall('alternative') if child.find('field') is not None
    )
    base = primary if external else variant(node, primary.fields)
    return base._replace(alternatives=alternatives)


@lru_cache(maxsize=256)
def format_conflict(patterns: tuple[str, ...]) -> tuple[int, int] | None:
    """Bound conversion and intersection together, once per distinct definition."""
    worker = Path(__file__).with_name('format_overlap.py')
    try:
        result = subprocess.run(
            [sys.executable, '-I', str(worker)], input=json.dumps(patterns), text=True,
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True, timeout=2,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        raise ValueError("Format too large to check or unsupported") from exc
    conflict = json.loads(result.stdout)
    return tuple(conflict) if conflict else None


def validate_formats(formatter: UIFormatter) -> None:
    automatic = []
    try:
        for index, variant in enumerate(formatter.variants(), start=1):
            # As in _match, keep backreference numbering intact for a lone regex.
            if len(variant.fields) == 1 and isinstance(variant.fields[0], RegexField):
                re.compile(variant.fields[0].value_regexp(), re.ASCII)
            else:
                re.compile(variant.parse_regexp(), re.ASCII)
            if variant.is_automatic:
                automatic.append((index, variant))
        if len(automatic) < 2:
            return
        conflict = format_conflict(tuple(
            ''.join(f'(?:{field.wild_or_value_regexp()})' for field in variant.fields)
            for _, variant in automatic
        ))
    except (ValueError, RecursionError, re.error, OverflowError) as exc:
        raise FormatMismatch("Cannot check formats for overlap", value=formatter.format_name,
                             formatter=formatter.format_name) from exc
    if conflict:
        left, right = (automatic[position - 1][0] for position in conflict)
        raise FormatMismatch(f"Formats {left} and {right} overlap", value=formatter.format_name,
                             formatter=formatter.format_name)


def new_field(node) -> Field:
    Field = {
        'constant': ConstantField,
        'alpha': AlphaField,
        'numeric': NumericField,
        'year': YearField,
        'alphanumeric': AlphaNumField,
        'anychar': AnyCharField,
        'regex': RegexField,
        'separator': SeparatorField
        }[node.attrib['type']]
    field = Field(
        size = int(node.attrib['size']) if 'size' in node.attrib else None,
        value = node.attrib.get('value', None),
        inc = node.attrib.get('inc', 'false') == 'true',
        by_year = node.attrib.get('byyear', node.attrib.get('byYear')) == 'true')
    if not isinstance(field, RegexField) or not field.inc:
        return field
    pattern = field.value_regexp()
    match = re.fullmatch(r'([A-Za-z0-9 _-]*)(?:\[0-9\]|\\d)\{([1-9][0-9]{0,2})\}', pattern)
    if not match:
        # Match the editor: unsupported sequence shapes stay manual regexes.
        return field._replace(inc=False)
    prefix, width = match.groups()
    return RegexSequenceField(int(width), prefix + '#' * int(width), True, False)


def get_uiformatters(collection, obj, user, field_names: set[str] | None = None) -> list[UIFormatter]:
    tablename = obj.__class__.__name__
    include_catalog = tablename.lower() == 'collectionobject' and (
        field_names is None or 'catalognumber' in field_names
    )
    assignments = Item.objects.filter(
        container__discipline=collection.discipline,
        container__name=tablename.lower(),
        format__isnull=False,
    ).exclude(container__name='collectionobject', name='catalognumber')
    if field_names is not None:
        assignments = assignments.filter(name__in=field_names)

    fields = assignments.values_list('name', 'format')
    if not fields and not include_catalog:
        return []
    root = _formatter_root(collection, user)
    uiformatters = [
        formatter._replace(model_name=tablename, field_name=field_name)
        for field_name, format_name in fields
        if (formatter := resolve_formatter(root, format_name)) is not None
    ]
    if include_catalog:
        cat_num_format = getattr(getattr(obj, 'collectionobjecttype', None), 'catalognumberformatname', None)
        cat_num_formatter = _catalog_formatter(root, collection, cat_num_format)
        if cat_num_formatter is not None:
            uiformatters.append(cat_num_formatter)

    logger.debug("uiformatters for %s: %s", tablename, uiformatters)
    return uiformatters

def get_uiformatter(
    collection,
    tablename: str,
    fieldname: str,
    format_name: str | None = None,
    user=None,
) -> UIFormatter | None:

    if format_name:
        formatter = get_uiformatter_by_name(collection, user, format_name)
    elif tablename.lower() == "collectionobject" and fieldname.lower() == "catalognumber":
        formatter = get_catalognumber_format(collection, None, user)
    else:
        try:
            field_format = Item.objects.get(
                container__discipline=collection.discipline,
                container__name=tablename.lower(),
                name=fieldname.lower(),
                format__isnull=False).format
        except ObjectDoesNotExist:
            return None
        formatter = get_uiformatter_by_name(collection, user, field_format)

    return (
        formatter._replace(model_name=tablename, field_name=fieldname)
        if formatter is not None else None
    )

def _catalog_default(collection):
    default = collection.catalognumformatname
    if not default:
        default = Item.objects.filter(
            container__discipline=collection.discipline, container__schematype=0,
            container__name__iexact='CollectionObject', name__iexact='catalogNumber',
        ).values_list('format', flat=True).first()
    return default


def get_catalognumber_format(
    collection, format_name: str | None, user
) -> UIFormatter | None:
    return _catalog_formatter(_formatter_root(collection, user), collection, format_name)


def _catalog_formatter(root, collection, format_name: str | None) -> UIFormatter | None:
    # An explicit unrestricted string format resolves to None. Only inherit
    # the collection format for missing definitions.
    formatter = resolve_formatter(root, format_name, _catalog_default(collection))
    return (
        formatter._replace(model_name='CollectionObject', field_name='CatalogNumber')
        if formatter is not None else None
    )


def catalog_formats(collection, user, *, validate=True):
    try:
        return _catalog_formats(collection, user, validate=validate)
    except (KeyError, ValueError, ElementTree.ParseError):
        if validate:
            raise
        # Read-only searches and their result columns can still use literal values.
        return {None: None}


def _catalog_formats(collection, user, *, validate):
    """Resolve each assigned catalog format once, including type overrides."""
    root = _formatter_root(collection, user)
    default = _catalog_default(collection)
    by_name = {default: resolve_formatter(root, default, validate=validate)}
    by_type = {None: by_name[default]}
    for cot in collection.cotypes.all():
        name = cot.catalognumberformatname
        if name and name != default:
            if name not in by_name:
                by_name[name] = resolve_formatter(root, name, default, validate=validate)
            by_type[cot.id] = by_name[name]
    return by_type


def catalog_search_values(formatter: UIFormatter | None, term: str) -> set[str]:
    """Expand exact search terms without inventing editable parts like a year."""
    values = {term}
    if formatter is None:
        return values
    literal = False
    for variant in formatter.variants():
        try:
            parts = variant._match(term)
            if parts and not variant.needs_autonumber(parts):
                # A manual match must not hide a padded CatalogNumberNumeric match.
                canonical = variant.canonicalize(parts)
                values.add(canonical)
                literal |= canonical == term
        except FormatMismatch:
            continue
    if literal:
        return values
    for variant in formatter.variants():
        try:
            parts = variant._match(term, abbreviated=True)
        except FormatMismatch:
            # An invalid legacy regex must not suppress literal or sibling lookups.
            continue
        if parts and not variant.needs_autonumber(parts):
            values.add(variant.canonicalize(parts))
        if not term.isascii() or not term.isdigit():
            continue
        editable = [f for f in variant.fields if not isinstance(f, (ConstantField, SeparatorField))]
        if len(editable) == 1 and isinstance(editable[0], NumericField) and len(term) <= editable[0].size:
            values.add(''.join(term.zfill(f.size) if f is editable[0] else f.value for f in variant.fields))
    return values


def numeric_catalog_format(formatter: UIFormatter | None) -> bool:
    # Only the built-in numeric field defines insignificant leading zeros.
    # Fixed-width custom identifiers must retain theirs in text exports.
    return formatter is not None and all(
        len(variant.fields) == 1 and isinstance(variant.fields[0], CNNField)
        for variant in formatter.variants()
    )


def all_numeric_catnum_formats(collection, user=None) -> bool:
    return all(map(numeric_catalog_format, catalog_formats(collection, user, validate=False).values()))
