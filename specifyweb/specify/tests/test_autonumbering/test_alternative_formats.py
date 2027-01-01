from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch
from xml.etree import ElementTree

from specifyweb.backend.workbench.upload.parsing import WorkBenchParseFailure, parse_value
from specifyweb.backend.workbench.upload.scoping import extend_columnoptions
from specifyweb.backend.workbench.upload.upload import do_upload
from specifyweb.backend.workbench.upload.upload_plan_schema import parse_column_options
from specifyweb.backend.workbench.upload.upload_result import ParseFailures
from specifyweb.backend.workbench.upload.upload_table import UploadTable
from specifyweb.specify.api.crud import post_resource, put_resource
from specifyweb.specify.api.serializers import uri_for_model
from specifyweb.specify.models import (
    Accession, Collectionobject, Spappresource, Spappresourcedata,
    Spappresourcedir, Splocalecontainer, Splocalecontaineritem,
)
from specifyweb.specify.tests.test_api import ApiTests, ApiTransactionTests
from specifyweb.specify.utils.uiformatters import (
    AutonumberOverflowException, FormatMismatch, get_catalognumber_format, get_uiformatter, read_formatter,
)


NUMERIC = '<external>CatalogNumberUIFieldFormatter</external>'
STRING = '<external>CatalogNumberStringUIFieldFormatter</external>'
PREFIXED = '<field type="constant" value="HERP-" size="5"/><field type="numeric" size="9" inc="true"/>'


def definitions(primary, alternative=''):
    extra = f'<alternative>{alternative}</alternative>' if alternative else ''
    return f"""<formats>
      <format name="test" class="CollectionObject" fieldname="catalogNumber">{primary}{extra}</format>
      <format name="CatalogNumberString">{STRING}</format>
    </formats>""", 'text/xml', None


class CatalogFormats(TestCase):
    def test_exact_search_does_not_expand_another_series(self):
        from specifyweb.specify.utils.uiformatters import catalog_search_values
        xml = definitions('<field type="numeric" size="3"/>', '<field type="numeric" size="5"/>')[0]
        formatter = read_formatter(ElementTree.fromstring(xml)[0])
        self.assertEqual(catalog_search_values(formatter, '123'), {'123'})
        self.assertEqual(catalog_search_values(formatter, '1'), {'1', '001', '00001'})

    def test_manual_match_keeps_numeric_catalog_search_padding(self):
        from specifyweb.specify.utils.uiformatters import catalog_search_values
        xml = definitions(NUMERIC, '<field type="regex" value="[0-9]+"/>')[0]
        numeric = read_formatter(ElementTree.fromstring(xml)[0])
        self.assertEqual(catalog_search_values(numeric, '10'), {'10', '000000010'})

    def test_single_manual_year_defaults_to_current_year(self):
        from datetime import date
        xml = definitions('<field type="year" value="YEAR" size="4" byYear="false"/>'
                          '<field type="separator" size="1" value="-"/>'
                          '<field type="numeric" size="3" inc="true"/>')[0]
        formatter = read_formatter(ElementTree.fromstring(xml)[0])
        self.assertEqual(formatter.autonumber_placeholder(), f'{date.today().year}-###')

    def test_automatic_year_is_resolved_at_allocation(self):
        xml = definitions('<field type="year" value="YEAR" size="4" byYear="true"/>'
                          '<field type="separator" size="1" value="-"/>'
                          '<field type="numeric" size="3" inc="true"/>',
                          '<field type="constant" size="3" value="OLD"/>')[0]
        formatter = read_formatter(ElementTree.fromstring(xml)[0])
        self.assertEqual(formatter.autonumber_placeholder(), 'YEAR-###')
        self.assertEqual(formatter.fillin_year(formatter.parse('YEAR-###'), 2027), ['2027', '-', '###'])
        self.assertEqual(formatter.fillin_year(formatter.parse('2026-###'), 2027), ['2026', '-', '###'])

    def test_year_between_numbers_requires_fixed_width(self):
        digits = '<field type="numeric" size="2"/>'
        xml = definitions(digits + '<field type="year" size="4" value="YEAR"/>' + digits)[0]
        formatter = read_formatter(ElementTree.fromstring(xml)[0])
        with self.assertRaises(FormatMismatch):
            formatter.parse_input('1234567')
        self.assertEqual(formatter.parse_input('12345678')[1], ('12', '3456', '78'))

    def test_single_sequence_uses_regex_example(self):
        xml = definitions('<field type="regex" value="[A-Z]{2}" pattern="AB" size="2"/>'
                          '<field type="numeric" size="3" inc="true"/>')[0]
        self.assertEqual(read_formatter(ElementTree.fromstring(xml)[0]).autonumber_placeholder(), 'AB###')

    def test_unrestricted_catalog_format_cannot_save_alternatives(self):
        from specifyweb.backend.businessrules.rules.formatter_rules import check_formatter_definitions
        instance = SimpleNamespace(data=definitions(STRING, PREFIXED)[0].encode(),
                                   spappresource=SimpleNamespace(name='UIFormatters'))
        with self.assertRaisesRegex(FormatMismatch, "Unrestricted"):
            check_formatter_definitions(None, instance=instance)

    def test_numeric_delimiter_requires_fixed_width(self):
        digits = '<field type="numeric" size="2"/>'
        def formatter(delimiter):
            xml = definitions(digits + f'<field type="separator" value="{delimiter}"/>' + digits)[0]
            return read_formatter(ElementTree.fromstring(xml)[0])
        with self.assertRaises(FormatMismatch):
            formatter('1').parse_input('1111')
        self.assertEqual(formatter('1').parse_input('11111')[1], ('11', '1', '11'))
        self.assertEqual(formatter('-').parse_input('1-11')[1], ('01', '-', '11'))

    @patch('specifyweb.specify.utils.uiformatters.get_app_resource')
    def test_express_search_loads_valid_alternatives_to_an_invalid_regex(self, resource):
        from specifyweb.backend.express_search.search_terms import parse_search_str
        from specifyweb.specify.utils.uiformatters import all_numeric_catnum_formats, catalog_search_values, catalog_formats
        resource.return_value = definitions('<field type="regex" value="(?&lt;tag&gt;[A-Z]+)"/>', PREFIXED)
        collection = SimpleNamespace(catalognumformatname='test', discipline=True, cotypes=SimpleNamespace(all=list))
        self.assertFalse(all_numeric_catnum_formats(collection))
        term = parse_search_str(collection, '7')[0]
        self.assertEqual(catalog_search_values(term.catalog_formats()[None], term.term), {'7', 'HERP-000000007'})
        with self.assertRaises(FormatMismatch):
            catalog_formats(collection, None)

    def test_sibling_reservations_include_overlapping_masks(self):
        from specifyweb.specify.utils.autonumbering import AutonumberingLockDispatcher
        locks = AutonumberingLockDispatcher()
        for value in ('01-01', '02-02'):
            locks.reserve('obj', 'number', 'collection', 1, value)
        lookup = lambda pattern, scope=1: locks.highest_stored_value('obj', 'number', pattern, 'collection', scope)
        self.assertEqual(lookup(r'^01-\d\d$'), '01-01')
        self.assertIsNone(lookup(r'^03-\d\d$'))
        self.assertIsNone(lookup(r'^01-\d\d$', 2))
        locks.reserve('obj', 'number', 'collection', 1, '01-03')
        self.assertEqual(lookup(r'^\d\d-\d\d$'), '02-02')
        locks.reserve('obj', 'number', 'collection', 1, 'HERP-001')
        self.assertIsNone(lookup(r'^herp-\d+$'))

    def test_digit_classes_match_the_overlap_checker(self):
        from specifyweb.specify.utils.uiformatters import validate_formats
        xml = definitions(r'<field type="regex" value="\d"/>', '<field type="constant" value="١"/>')[0]
        formatter = read_formatter(ElementTree.fromstring(xml)[0])
        validate_formats(formatter)
        self.assertEqual(formatter.parse_input('1')[0].fields, formatter.fields)
        self.assertEqual(formatter.parse_input('١')[0].fields, formatter.alternatives[0].fields)

    def test_nested_counted_repetitions_are_bounded_before_expansion(self):
        from specifyweb.specify.utils.uiformatters import format_conflict
        for pattern in ('(?:A{2049})*', '(?:A{50}){50}', '(?:A*){3000}'):
            with self.assertRaisesRegex(ValueError, 'too large'):
                format_conflict((pattern, 'B'))
        self.assertIsNone(format_conflict(('A*', 'B')))

    def test_state_expansion_is_bounded_even_for_small_repetition_counts(self):
        from specifyweb.specify.utils.uiformatters import validate_formats
        xml = definitions('<field type="regex" value="[ab]*a[ab]{26}"/>'
                          '<field type="numeric" size="2" inc="true"/>', PREFIXED)[0]
        with self.assertRaisesRegex(FormatMismatch, 'Cannot check formats for overlap'):
            validate_formats(read_formatter(ElementTree.fromstring(xml)[0]))

    def test_exact_sequences_win_then_manual_formats_use_configured_order(self):
        from specifyweb.specify.utils.uiformatters import validate_formats
        formatter = read_formatter(ElementTree.fromstring(r"""
          <format name="test" class="CollectionObject" fieldName="catalogNumber">
            <field type="regex" value=".+"/>
            <alternative><field type="numeric" size="3" inc="true"/></alternative>
            <alternative><field type="regex" value="([A-Z])\1"/></alternative>
          </format>"""))
        validate_formats(formatter)
        self.assertEqual(formatter.parse_input('###')[0], formatter.alternatives[0])
        self.assertEqual(formatter.parse_input('123')[0], formatter.alternatives[0])
        self.assertEqual(formatter.parse_input('AA')[0], formatter)
        self.assertEqual(formatter.parse_input('12')[1], ('12',))

    def test_invalid_sequence_example_does_not_hide_later_default(self):
        xml = definitions('<field type="regex" value="[A-Z]{2}" pattern="Two letters"/>'
                          '<field type="numeric" size="3" inc="true"/>', PREFIXED)[0]
        formatter = read_formatter(ElementTree.fromstring(xml)[0])
        self.assertEqual(formatter.autonumber_placeholder(), 'HERP-#########')

    def test_invalid_search_regex_only_skips_its_own_expansion(self):
        from specifyweb.specify.utils.uiformatters import catalog_search_values
        xml = definitions('<field type="regex" value="(?&lt;tag&gt;[A-Z]+)"/>', PREFIXED)[0]
        formatter = read_formatter(ElementTree.fromstring(xml)[0])
        self.assertEqual(catalog_search_values(formatter, 'ABC'), {'ABC'})
        self.assertEqual(catalog_search_values(formatter, '7'), {'7', 'HERP-000000007'})

    @patch('specifyweb.specify.utils.uiformatters.get_app_resource', return_value=definitions(NUMERIC))
    def test_search_retains_default_and_literal_when_every_type_overrides(self, resource):
        from specifyweb.specify.utils.uiformatters import catalog_formats, catalog_search_values
        cot = SimpleNamespace(id=1, catalognumberformatname='CatalogNumberString')
        collection = SimpleNamespace(catalognumformatname='test', cotypes=SimpleNamespace(all=lambda: [cot]))
        formats = catalog_formats(collection, None)
        self.assertEqual(set(formats), {None, 1})
        self.assertEqual(catalog_search_values(formats[None], 'abc'), {'abc'})
        self.assertEqual(catalog_search_values(formats[1], 'abc'), {'abc'})

    def test_only_requested_parts_advance(self):
        digits = '<field type="numeric" size="2" inc="true"/>'
        xml = definitions(digits + '<field type="separator" value="-"/>' + digits)[0]
        formatter = read_formatter(ElementTree.fromstring(xml)[0])
        for request, expected in [('01-##', '01-08'), ('##-07', '02-07'), ('##-##', '02-08')]:
            result = formatter.fill_vals_after('01-07', formatter.parse(request))
            self.assertEqual(''.join(result), expected)

    @patch('specifyweb.specify.utils.uiformatters.get_app_resource', return_value=definitions(NUMERIC))
    def test_workbench_respects_unrestricted_type(self, resource):
        from specifyweb.backend.workbench.upload.scoping import get_or_defer_formatter
        cot = SimpleNamespace(name='Legacy', catalognumberformatname='CatalogNumberString')
        collection = SimpleNamespace(catalognumformatname='test', cotypes=SimpleNamespace(all=lambda: [cot]))
        mapping = {'collectionobjecttype': SimpleNamespace(wbcols={'name': parse_column_options('Type')})}
        self.assertIsNone(get_or_defer_formatter(
            collection, 'CollectionObject', 'catalogNumber', {'Type': 'Legacy'}, mapping
        ))

    @patch('specifyweb.specify.utils.uiformatters.get_app_resource', return_value=definitions(NUMERIC))
    @patch('specifyweb.specify.utils.uiformatters.Item.objects.filter')
    def test_missing_collection_default_uses_schema_assignment(self, items, resource):
        items.return_value.values_list.return_value.first.return_value = 'test'
        collection = SimpleNamespace(catalognumformatname='', discipline=None)
        self.assertEqual(get_catalognumber_format(collection, None, None).value(), '#########')
        self.assertIsNone(get_catalognumber_format(collection, 'CatalogNumberString', None))

    def test_standalone_regex_preserves_group_numbers(self):
        xml = definitions(r'<field type="regex" value="([A-Z])\1"/>')[0]
        formatter = read_formatter(ElementTree.fromstring(xml)[0])
        self.assertEqual(formatter.parse_input("AA")[1], ("AA",))
        with self.assertRaises(FormatMismatch):
            formatter.parse_input("AB")
        invalid = definitions('<field type="regex" value="("/>')[0]
        with self.assertRaises(FormatMismatch):
            read_formatter(ElementTree.fromstring(invalid)[0]).parse_input("AA")

    def test_abbreviations_must_be_unique(self):
        xml = definitions('<field type="numeric" size="3"/>', '<field type="numeric" size="5"/>')[0]
        formatter = read_formatter(ElementTree.fromstring(xml)[0])
        with self.assertRaisesRegex(FormatMismatch, "Ambiguous"):
            formatter.parse_input("7")
        self.assertEqual(formatter.parse_input("007")[1], ("007",))
        self.assertEqual(formatter.parse_input("1234")[1], ("01234",))

    def test_regex_sequence_bounds_and_strict_alternatives(self):
        xml = definitions(r'<field type="regex" inc="true" value="^ABC-\d{3}$"/>',
                          '<field type="regex" value="OLD-[0-9]+"/>')[0]
        formatter = read_formatter(ElementTree.fromstring(xml)[0])
        self.assertEqual(formatter.autonumber_placeholder(), 'ABC-###')
        self.assertEqual(formatter.fill_vals_no_prior(['ABC-###']), ['ABC-001'])
        self.assertEqual(formatter.fill_vals_after('ABC-009'), ['ABC-010'])
        with self.assertRaises(AutonumberOverflowException):
            formatter.fill_vals_after('ABC-999')
        self.assertEqual(formatter.parse_input('OLD-12')[1], ('OLD-12',))
        with self.assertRaises(FormatMismatch):
            formatter.parse_input('ABC-12')

    def test_variable_width_regex_cannot_increment(self):
        xml = definitions('<field type="regex" inc="true" value="^MNHN[0-9]+$"/>')[0]
        formatter = read_formatter(ElementTree.fromstring(xml)[0])
        self.assertIsNone(formatter.autonumber_placeholder())
        self.assertEqual(formatter.parse_input("MNHN123")[1], ("MNHN123",))
        with self.assertRaises(FormatMismatch):
            formatter.parse_input("MNHN###")


    @patch('specifyweb.specify.utils.uiformatters.get_app_resource', return_value=definitions(NUMERIC))
    def test_string_override_disables_numeric_inheritance(self, resource):
        collection = SimpleNamespace(catalognumformatname='test')
        self.assertIsNone(get_catalognumber_format(collection, 'CatalogNumberString', None))
        self.assertEqual(get_catalognumber_format(collection, None, None).value(), '#########')
        self.assertEqual(get_catalognumber_format(collection, 'missing', None).value(), '#########')

    @patch('specifyweb.specify.utils.uiformatters.get_app_resource')
    def test_portal_declares_mixed_catalog_numbers_as_strings(self, resource):
        from specifyweb.backend.stored_queries.web_portal_export import _portal_solr_type
        types = []
        collection = SimpleNamespace(catalognumformatname='test', cotypes=SimpleNamespace(all=lambda: types))
        spec = SimpleNamespace(table=SimpleNamespace(name='CollectionObject'),
                               get_field=lambda: SimpleNamespace(name='catalogNumber', is_relationship=False))
        field = SimpleNamespace(fieldspec=spec, format_name='test')
        resource.return_value = definitions(NUMERIC, PREFIXED)
        self.assertEqual(_portal_solr_type(field, collection, None), 'string')
        resource.return_value = definitions(NUMERIC)
        self.assertEqual(_portal_solr_type(field, collection, None), 'pint')
        types.append(SimpleNamespace(id=1, catalognumberformatname='CatalogNumberString'))
        self.assertEqual(_portal_solr_type(field, collection, None), 'string')
        types.clear()
        resource.return_value = definitions('<field type="numeric" size="12"/>')
        self.assertEqual(_portal_solr_type(field, collection, None), 'string')


class TestCatalogNumberFormats(ApiTests):
    @patch('specifyweb.specify.utils.uiformatters.get_app_resource', return_value=definitions(NUMERIC, PREFIXED))
    def test_series_endpoints_accept_abbreviations_in_the_same_variant(self, resource):
        self.client.force_login(self.specifyuser)

        def series(start, end):
            return self.client.post('/series/series_autonumber_range/', {
                'formattername': 'test', 'tablename': 'collectionobject', 'fieldname': 'catalognumber',
                'rangestart': start, 'rangeend': end,
            }, content_type='application/json')

        for prefix in ('', 'HERP-'):
            self.assertEqual(series(prefix + '10', prefix + '12').json()['values'],
                             [f'{prefix}{n:09d}' for n in range(10, 13)])
        self.assertEqual(series('10', 'HERP-12').status_code, 400)
        from specifyweb.backend.permissions.permissions import NoMatchingRuleException
        with patch('specifyweb.backend.series.views.check_field_permissions', side_effect=NoMatchingRuleException([])):
            self.assertEqual(series('HERP-10', 'HERP-12').status_code, 403)
        resource.return_value = definitions(
            '<field type="constant" size="1" value="R"/><field type="numeric" size="2" inc="true"/>'
            '<field type="separator" size="1" value="-"/><field type="numeric" size="3" inc="true"/>')
        self.assertEqual(series('R01-001', 'R02-001').status_code, 400)
        self.assertEqual(series('R01-001', 'R02-002').json()['values'], ['R01-001', 'R02-002'])

        resource.return_value = ('<formats><format name="test" class="SearchDate"/></formats>', None, None)
        response = series('10', '12')
        self.assertEqual((response.status_code, response.content), (400, b'Unknown formatter.'))

    def setUp(self):
        super().setUp()
        resource = patch(
            "specifyweb.specify.utils.uiformatters.get_app_resource",
            return_value=(r"""
                <formats>
                  <format name="test" class="CollectionObject" fieldName="catalogNumber">
                    <field type="constant" size="8" value="MNHN-IC-"/>
                    <field type="numeric" size="9" inc="true"/>
                    <alternative><field type="regex" value="^MNHN-AC-1893-[0-9]{4}$"/></alternative>
                    <alternative><field type="regex" value="^MNHN-(?:IC|ZA)-(?:[A-Z]{1,4}-)?(?:\d{4}-)?\d+$"/></alternative>
                  </format>
                </formats>
            """, "text/xml", None),
        )
        resource.start()
        self.addCleanup(resource.stop)

    def create_object(self, value):
        return post_resource(self.collection, self.agent, "collectionobject", {
            "collection": uri_for_model("collection", self.collection.id),
            "catalognumber": value,
        })

    @patch('specifyweb.specify.utils.uiformatters.get_app_resource',
           return_value=definitions('<field type="regex" inc="true" value="^MNHN[0-9]{8}$"/>'))
    def test_regex_sequence_ignores_manual_identifiers(self, resource):
        formatter = get_catalognumber_format(self.collection, 'test', self.specifyuser)
        self.assertEqual(formatter.autonumber_placeholder(), 'MNHN########')
        for value in ('MNHN00000001', 'MNHN-A-123', 'MNHN9999', 'MNHN999999999',
                      'OTHER99999999', 'mnhn99999999', 'MNHN99999999X', 'MNHN####'):
            self.assertEqual(self.create_object(value).catalognumber, value)
        self.assertEqual(self.create_object('MNHN########').catalognumber, 'MNHN00000002')
        self.assertFalse(formatter.needs_autonumber(formatter.parse_input('MNHN########\n')[1]))

    def test_blank_tree_rank_does_not_request_a_number(self):
        with patch('specifyweb.backend.workbench.upload.scoping.get_or_defer_formatter',
                   return_value=get_catalognumber_format(self.collection, 'test', self.specifyuser)):
            options = extend_columnoptions(parse_column_options('Code'), self.collection, 'Taxon', 'name')
            self.assertIsNone(options.default)

    def test_blank_optional_child_does_not_request_a_number(self):
        child = UploadTable(name="Collectionobject", wbcols={
            "catalognumber": parse_column_options("Number"), "text1": parse_column_options("Code"),
        }, static={}, toOne={}, toMany={})
        plan = UploadTable(name="Preparation", wbcols={}, static={}, toOne={"collectionobject": child}, toMany={})
        for code, expected in [(" ", None), ("sample", "MNHN-IC-#########")]:
            scoped = plan.apply_scoping(self.collection, row={"Number": "", "Code": code})
            self.assertEqual(scoped.toOne["collectionobject"].wbcols["catalognumber"].default, expected)

    def test_configured_child_default_keeps_implicit_number(self):
        child = UploadTable(name="Collectionobject", wbcols={
            "catalognumber": parse_column_options("Number")._replace(nullAllowed=False),
            "text1": parse_column_options("Code")._replace(default="sample"),
        }, static={}, toOne={}, toMany={})
        plan = UploadTable(name="Preparation", wbcols={}, static={}, toOne={"collectionobject": child}, toMany={})
        scoped = plan.apply_scoping(self.collection, row={"Number": "", "Code": ""})
        options = scoped.toOne["collectionobject"].wbcols
        self.assertEqual(options["text1"].default, "sample")
        self.assertEqual(options["catalognumber"].default, "MNHN-IC-#########")

    def test_descendant_default_keeps_parent_number(self):
        attribute = UploadTable(name="Collectionobjectattribute", wbcols={
            "text1": parse_column_options("Code")._replace(default="sample"),
        }, static={}, toOne={}, toMany={})
        child = UploadTable(name="Collectionobject", wbcols={
            "catalognumber": parse_column_options("Number")._replace(nullAllowed=False),
        }, static={}, toOne={"collectionobjectattribute": attribute}, toMany={})
        plan = UploadTable(name="Preparation", wbcols={}, static={}, toOne={"collectionobject": child}, toMany={})
        scoped = plan.apply_scoping(self.collection, row={"Number": "", "Code": ""})
        self.assertEqual(scoped.toOne["collectionobject"].wbcols["catalognumber"].default, "MNHN-IC-#########")

    def test_batch_edit_only_clears_implicit_defaults_for_existing_records(self):
        plan = UploadTable(name="Collectionobject", wbcols={"catalognumber": parse_column_options("Number")},
                           static={}, toOne={}, toMany={})
        scoped = plan.apply_scoping(self.collection, row={"Number": ""})
        # The stored-query pack producer omits self for a new child.
        self.assertEqual(scoped.apply_batch_edit_pack({}).wbcols["catalognumber"].default, "MNHN-IC-#########")
        for record_id, expected in [(None, "MNHN-IC-#########"), (123, None)]:
            pack = {"self": {"id": record_id, "version": None, "ordernumber": None}}
            edited = scoped.apply_batch_edit_pack(pack)
            self.assertEqual(edited.wbcols["catalognumber"].default, expected)

    def test_sibling_bindings_reserve_distinct_numbers(self):
        from specifyweb.specify.utils.autonumbering import AutonumberingLockDispatcher
        with AutonumberingLockDispatcher() as locks:
            options = extend_columnoptions(parse_column_options("Number"), self.collection,
                                           "CollectionObject", "catalognumber", lock_dispatcher=lambda: locks)
            numbers = [parse_value("CollectionObject", "catalognumber", "", options).upload["catalognumber"]
                       for _ in range(2)]
            self.assertEqual(numbers, ["MNHN-IC-000000001", "MNHN-IC-000000002"])

    @patch('specifyweb.specify.utils.uiformatters.get_app_resource', return_value=definitions(NUMERIC))
    def test_empty_numeric_prior_does_not_start_a_sequence(self, resource):
        obj = Collectionobject.objects.create(collection=self.collection, catalognumber='')
        updated = put_resource(self.collection, self.agent, 'collectionobject', obj.pk, obj.version,
                               {'catalognumber': '#########'})
        self.assertEqual(updated.catalognumber, '000000001')
        Collectionobject.objects.create(collection=self.collection, catalognumber='9')
        Collectionobject.objects.create(collection=self.collection, catalognumber='000000010')
        self.assertEqual(self.create_object('#########').catalognumber, '000000011')

    def test_padded_create_update_and_workbench(self):
        with patch('specifyweb.specify.utils.uiformatters.get_app_resource',
                   return_value=definitions(NUMERIC, PREFIXED)):
            obj = self.create_object('HERP-10')
            self.assertEqual(obj.catalognumber, 'HERP-000000010')
            edited = put_resource(self.collection, self.agent, 'collectionobject', obj.id, obj.version, {
                'catalognumber': 'HERP-11',
            })
            self.assertEqual(edited.catalognumber, 'HERP-000000011')
            options = extend_columnoptions(parse_column_options("Catalog Number"), self.collection,
                                           "CollectionObject", "catalognumber")
            result = parse_value("CollectionObject", "catalognumber", "HERP-12", options)
            self.assertEqual(result.upload, {"catalognumber": "HERP-000000012"})

    def test_legacy_numbers_do_not_advance_the_primary_sequence(self):
        self.create_object("MNHN-IC-000123458")
        short = self.create_object("MNHN-IC-99999999")
        legacy = self.create_object("MNHN-AC-1893-0412")
        self.create_object("MNHN-ZA-AC-1893-123")
        self.assertEqual(short.catalognumber, "MNHN-IC-99999999")
        self.assertEqual(legacy.catalognumber, "MNHN-AC-1893-0412")
        generated = self.create_object("MNHN-IC-#########")
        self.assertEqual(generated.catalognumber, "MNHN-IC-000123459")

    def test_api_allows_editing_legacy_records_and_rejects_unlisted_changes(self):
        obj = Collectionobject.objects.create(
            collection=self.collection,
            catalognumber="MNHN-AC-1893-0412",
        )
        edited = put_resource(self.collection, self.agent, "collectionobject", obj.id, obj.version, {
            "remarks": "New determination",
            "catalognumber": obj.catalognumber,
        })
        self.assertEqual(edited.remarks, "New determination")
        updated = put_resource(self.collection, self.agent, "collectionobject", obj.id, edited.version, {
            "catalognumber": "MNHN-AC-1893-0413",
        })
        self.assertEqual(updated.catalognumber, "MNHN-AC-1893-0413")
        with self.assertRaises(FormatMismatch):
            put_resource(self.collection, self.agent, "collectionobject", obj.id, updated.version, {
                "catalognumber": "MNHN-AC-1893-41",
            })
        with self.assertRaises(FormatMismatch):
            self.create_object("MNHN-AC-1893-41")
        with self.assertRaises(FormatMismatch):
            self.create_object("MNHN-AC-1893-0412\n")

    def test_workbench_preserves_an_alternative_number_and_rejects_partial_matches(self):
        options = extend_columnoptions(parse_column_options("Catalog Number"), self.collection,
                                       "CollectionObject", "catalognumber")
        alternative = parse_value("CollectionObject", "catalognumber", "MNHN-AC-1893-0412", options)
        self.assertEqual(alternative.upload, {"catalognumber": "MNHN-AC-1893-0412"})
        rejected = parse_value("CollectionObject", "catalognumber", "X-MNHN-AC-1893-0412", options)
        self.assertIsInstance(rejected, WorkBenchParseFailure)
        self.assertEqual(rejected.message, "formatMismatch")

    def test_workbench_numbers_blank_rows_in_order_without_reserving_during_validation(self):
        plan = UploadTable(
            name="Collectionobject",
            wbcols={"catalognumber": parse_column_options("Catalog Number")},
            static={}, toOne={}, toMany={},
        )
        rows = [
            {"Catalog Number": ""},
            {"Catalog Number": "MNHN-IC-99999999"},
            {"Catalog Number": "MNHN-AC-1893-41"},
            {"Catalog Number": ""},
        ]
        preview = do_upload(self.collection, rows, plan, self.agent.id, no_commit=True)
        self.assertIsInstance(preview[2].record_result, ParseFailures)
        self.assertFalse(Collectionobject.objects.filter(collection=self.collection, catalognumber__startswith="MNHN-").exists())

        results = do_upload(self.collection, rows, plan, self.agent.id)
        self.assertIsInstance(results[2].record_result, ParseFailures)
        numbers = [Collectionobject.objects.get(pk=results[i].record_result.get_id()).catalognumber
                   for i in (0, 1, 3)]
        self.assertEqual(numbers, ["MNHN-IC-000000001", "MNHN-IC-99999999", "MNHN-IC-000000002"])

    def test_update_cannot_number_a_record_in_another_collection(self):
        from django.http import Http404
        from specifyweb.specify.models import Collection

        other = Collection.objects.create(collectionname='Other', discipline=self.discipline,
                                          isembeddedcollectingevent=False)
        obj = Collectionobject.objects.create(collection=other, catalognumber='OLD-1')
        with self.assertRaises(Http404):
            put_resource(self.collection, self.agent, 'collectionobject', obj.pk, obj.version,
                         {'catalognumber': 'MNHN-IC-#########'})
        obj.refresh_from_db()
        self.assertEqual(obj.catalognumber, 'OLD-1')

    def test_shared_numbering_requires_access_to_the_other_collection(self):
        from specifyweb.backend.permissions.permissions import NoMatchingRuleException, PermRequest
        from specifyweb.specify.models import Autonumberingscheme, Collection

        other = Collection.objects.create(collectionname='Other', discipline=self.discipline,
                                          isembeddedcollectingevent=False)
        scheme = Autonumberingscheme.objects.create(formatname='test', schemename='Shared', tablenumber=1)
        scheme.collections.add(self.collection, other)
        self.client.force_login(self.specifyuser)
        obj = self.create_object('MNHN-IC-000000007')
        from specifyweb.backend.workbench.upload.upload import get_ds_upload_plan
        plan = UploadTable(name='Collectionobject', wbcols={'catalognumber': parse_column_options('Code')},
                           static={}, toOne={}, toMany={})
        with patch('specifyweb.backend.workbench.upload.upload.get_raw_ds_upload_plan', return_value=(None, plan, None)):
            _, scoped = get_ds_upload_plan(self.collection, None, self.specifyuser)
        parse = scoped.wbcols['catalognumber'].uiformatter
        self.assertEqual(parse(Collectionobject.specify_model, 'MNHN-IC-#########'), 'MNHN-IC-000000008')

        denial = PermRequest(other.pk, self.specifyuser.pk, '/system/sp7/collection', 'access')
        def deny_other(source, user, targets):
            if source == other.pk:
                raise NoMatchingRuleException([denial])

        with patch('specifyweb.backend.permissions.permissions.check_permission_targets', side_effect=deny_other):
            response = self.client.get('/series/next_autonumber/', {
                'formatter': 'test', 'placeholder': 'MNHN-IC-#########',
            })
            with self.assertRaises(NoMatchingRuleException):
                self.create_object('MNHN-IC-#########')
            with self.assertRaises(NoMatchingRuleException):
                parse(Collectionobject.specify_model, 'MNHN-IC-#########')
            with self.assertRaises(NoMatchingRuleException):
                do_upload(self.collection, [{'Code': ''}], plan, self.agent.pk)
            with self.assertRaises(NoMatchingRuleException) as error:
                put_resource(self.collection, self.agent, 'collectionobject', obj.pk, obj.version,
                             {'catalognumber': 'MNHN-IC-#########'})
        self.assertEqual(error.exception.denials, [])
        obj.refresh_from_db()
        self.assertEqual(obj.catalognumber, 'MNHN-IC-000000007')
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json(), {"NoMatchingRuleException": []})

    def test_next_catalog_number_preview_does_not_reserve_a_number(self):
        self.create_object("MNHN-IC-99999999")
        self.client.force_login(self.specifyuser)
        for _ in range(2):
            response = self.client.get("/series/next_autonumber/", {
                "formatter": "test",
                "placeholder": "MNHN-IC-#########",
            })
            self.assertEqual(response.json(), {"value": "MNHN-IC-000000001"})
        response = self.client.post("/api/specify/collectionobject/", {
            "collection": uri_for_model("collection", self.collection.id),
            "catalognumber": "MNHN-IC-#########",
        }, content_type="application/json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["catalognumber"], "MNHN-IC-000000001")


class TestSequenceTransactions(ApiTransactionTests):
    def test_repeatable_read_excludes_numbers_moved_out_of_sequence(self):
        from contextlib import closing
        from django.db import connection, transaction
        from specifyweb.specify.utils.autonumbering import AutonumberingLockDispatcher, highest_autonumbering_value

        formatter = read_formatter(ElementTree.fromstring(definitions(PREFIXED)[0])[0])
        old = Collectionobject.objects.create(collection=self.collection, catalognumber='HERP-999999999')
        Collectionobject.objects.create(collection=self.collection, catalognumber='HERP-000000010')
        local = Collectionobject.objects.create(collection=self.collection, catalognumber='HERP-999999998')
        with connection.cursor() as cursor:
            cursor.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
        with patch.object(connection, 'isolation_level', 'repeatable read'), transaction.atomic():
            Collectionobject.objects.get(pk=old.pk)
            with closing(connection.copy()) as writer, writer.cursor() as cursor:
                cursor.execute('UPDATE collectionobject SET CatalogNumber=%s WHERE CollectionObjectID=%s',
                               ['OLD-1', old.pk])
            Collectionobject.objects.filter(pk=local.pk).update(catalognumber='OLD-2')
            pending = Collectionobject.objects.create(collection=self.collection, catalognumber='HERP-000000009')
            with AutonumberingLockDispatcher() as locks:
                def allocate():
                    return highest_autonumbering_value(self.collection, Collectionobject, formatter,
                                                       formatter.parse('HERP-#########'), lambda: locks)
                self.assertEqual(allocate(), 'HERP-000000011')
                pending.refresh_from_db()
                Collectionobject.objects.create(collection=self.collection, catalognumber='HERP-000000020')
                self.assertEqual(allocate(), 'HERP-000000021')


    @patch('specifyweb.specify.utils.uiformatters.get_app_resource', return_value=definitions(PREFIXED))
    def test_second_put_waits_for_commit(self, resource):
        self.check_concurrent_puts()

    @patch('specifyweb.specify.utils.uiformatters.get_app_resource')
    def test_same_mask_with_only_one_scheme(self, resource):
        from specifyweb.specify.models import Autonumberingscheme, Collectionobjecttype
        resource.return_value = (definitions(PREFIXED)[0].replace(
            '</formats>', f'<format name="other" class="CollectionObject" fieldName="catalogNumber">{PREFIXED}</format></formats>'
        ), 'text/xml', None)
        scheme = Autonumberingscheme.objects.create(formatname='test', schemename='Shared', tablenumber=1)
        scheme.collections.add(self.collection)
        other = Collectionobjecttype.objects.create(name='Other', collection=self.collection,
                                                   taxontreedef=self.taxontreedef, catalognumberformatname='other')
        self.check_concurrent_puts(other)

    @patch('specifyweb.specify.utils.uiformatters.get_app_resource', return_value=definitions(PREFIXED))
    def test_waiting_put_under_repeatable_read(self, resource):
        self.check_concurrent_puts(repeatable=True)

    @patch('specifyweb.specify.utils.uiformatters.get_app_resource', return_value=definitions(PREFIXED))
    def test_waiting_put_does_not_lock_the_current_maximum(self, resource):
        self.check_concurrent_puts(repeatable=True, edit_maximum=True)

    @patch('specifyweb.specify.utils.uiformatters.get_app_resource')
    def test_shared_sequence_waits_for_local_writer_using_another_format(self, resource):
        from specifyweb.specify.models import Autonumberingscheme, Collection, Collectionobjecttype
        resource.return_value = (definitions(PREFIXED)[0].replace(
            '</formats>', f'<format name="other" class="CollectionObject" fieldName="catalogNumber">{PREFIXED}</format></formats>'
        ), 'text/xml', None)
        local = Collection.objects.create(collectionname='Local', discipline=self.discipline,
                                          isembeddedcollectingevent=False, catalognumformatname='other')
        scheme = Autonumberingscheme.objects.create(formatname='test', schemename='Shared', tablenumber=1)
        scheme.collections.add(self.collection, local)
        writer = Collectionobjecttype.objects.create(name='Local', collection=local,
                                                    taxontreedef=self.taxontreedef, catalognumberformatname='other')
        self.check_concurrent_puts(writer=writer)

    def check_concurrent_puts(self, other=None, repeatable=False, writer=None, edit_maximum=False):
        from concurrent.futures import ThreadPoolExecutor, TimeoutError
        from threading import Event
        from django.db import connection, transaction

        second_number = 'HERP-000000010' if edit_maximum else 'OLD-2'
        first, second = [
            Collectionobject.objects.create(collection=cot.collection, catalognumber=number,
                                            collectionobjecttype=cot)
            for number, cot in [('OLD-1', writer or self.collectionobjecttype), (second_number, other or self.collectionobjecttype)]
        ]
        waiting = Event()

        def update(obj):
            return put_resource(obj.collection, self.agent, "collectionobject", obj.pk, obj.version,
                                {"catalognumber": "HERP-#########"}).catalognumber

        def observe_lock(execute, sql, params, many, context):
            if 'FOR UPDATE' in sql.upper():
                waiting.set()
            return execute(sql, params, many, context)

        def concurrent_put():
            try:
                if repeatable:
                    with connection.cursor() as cursor:
                        cursor.execute("SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ")
                    connection.isolation_level = 'repeatable read'
                with connection.execute_wrapper(observe_lock):
                    return update(second)
            finally:
                connection.close()

        with ThreadPoolExecutor(max_workers=1) as pool:
            if edit_maximum:
                with connection.cursor() as cursor:
                    cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
                isolation = patch.object(connection, 'isolation_level', 'repeatable read')
                isolation.start()
                self.addCleanup(isolation.stop)
            with transaction.atomic():
                if edit_maximum:
                    # Pause the first writer after locking the scope, before reading the maximum.
                    type(self.collection).objects.select_for_update().get(pk=self.collection.pk)
                else:
                    self.assertEqual(update(first), 'HERP-000000001')
                pending = pool.submit(concurrent_put)
                self.assertTrue(waiting.wait(5))
                with self.assertRaises(TimeoutError):
                    pending.result(timeout=0.2)
                if edit_maximum:
                    self.assertEqual(update(first), 'HERP-000000011')
            self.assertEqual(pending.result(timeout=5), 'HERP-000000012' if edit_maximum else 'HERP-000000002')


class TestFieldFormats(ApiTests):
    def setUp(self):
        super().setUp()
        container = Splocalecontainer.objects.create(
            discipline=self.discipline, schematype=0, name="accession",
        )
        for name in ("accessionnumber", "text1"):
            Splocalecontaineritem.objects.create(container=container, name=name, format="AccDemo")
        resource = patch(
            "specifyweb.specify.utils.uiformatters.get_app_resource",
            return_value=("""
                <formats>
                  <format name="AccDemo" class="Accession" fieldName="accessionNumber">
                    <field type="constant" size="4" value="ACC-"/>
                    <field type="numeric" size="3" inc="true"/>
                    <alternative>
                      <field type="constant" size="4" value="OLD-"/>
                      <field type="numeric" size="3" inc="true"/>
                    </alternative>
                  </format>
                </formats>
            """, "text/xml", None),
        )
        self.formatter_resource = resource.start()
        self.addCleanup(resource.stop)
        Accession.objects.create(division=self.division, accessionnumber="ACC-500", text1="ACC-020")

    @patch('specifyweb.specify.utils.uiformatters.get_app_resource')
    def test_clear_optional_field_with_invalid_legacy_format(self, resource):
        resource.return_value = ("""
            <formats><format name="AccDemo" class="Accession" fieldName="text1">
              <field type="regex" value="(?&lt;tag&gt;[A-Z]+)"/>
              <alternative><field type="constant" size="3" value="123"/></alternative>
            </format></formats>
        """, "text/xml", None)
        obj = Accession.objects.get(accessionnumber="ACC-500")
        edited = put_resource(self.collection, self.agent, "accession", obj.pk, obj.version, {"text1": ""})
        self.assertFalse(edited.text1)
        with self.assertRaises(FormatMismatch):
            put_resource(self.collection, self.agent, "accession", obj.pk, edited.version, {"text1": "ABC"})

    def test_optional_formatted_field_accepts_blank_on_create_and_update(self):
        obj = post_resource(self.collection, self.agent, "accession", {
            "division": uri_for_model("division", self.division.id),
            "accessionnumber": "ACC-701", "text1": "",
        })
        self.assertFalse(obj.text1)
        obj = Accession.objects.get(accessionnumber="ACC-500")
        edited = put_resource(self.collection, self.agent, "accession", obj.pk, obj.version, {"text1": ""})
        self.assertFalse(edited.text1)

    def test_preview_and_create_use_independent_sequences_per_field(self):
        self.client.force_login(self.specifyuser)
        response = self.client.get("/series/next_autonumber/", {
            "formatter": "AccDemo", "placeholder": "ACC-###",
        })
        self.assertEqual(response.json(), {"value": "ACC-501"})
        self.formatter_resource.reset_mock()
        obj = post_resource(self.collection, self.agent, "accession", {
            "division": uri_for_model("division", self.division.id),
            "accessionnumber": "ACC-###", "text1": "ACC-###",
        })
        self.formatter_resource.assert_called_once()
        self.assertEqual((obj.accessionnumber, obj.text1), ("ACC-501", "ACC-021"))

    @patch('specifyweb.specify.utils.uiformatters.get_app_resource', return_value=("""
        <formats><format name="GiftNumber" class="Gift" fieldname="giftNumber">
          <field type="alphanumeric" size="1" value="G"/>
          <field type="separator" size="1" value="-"/>
          <field type="numeric" size="3" inc="true"/>
          <alternative><field type="regex" size="12" value="^MNHN[0-9]{8}$" inc="true"/></alternative>
        </format></formats>
    """, 'text/xml', None))
    def test_gift_number_regex_alternative(self, resource):
        container = Splocalecontainer.objects.create(
            discipline=self.discipline, schematype=0, name='gift',
        )
        Splocalecontaineritem.objects.create(container=container, name='giftNumber', format='GiftNumber')

        def create(number):
            return post_resource(self.collection, self.agent, 'gift', {
                'discipline': uri_for_model('discipline', self.discipline.id),
                'giftnumber': number,
            }).giftnumber

        self.assertEqual(create('MNHN########'), 'MNHN00000001')
        self.assertEqual(create('G-###'), 'G-001')
        self.assertEqual(create('MNHN########'), 'MNHN00000002')

    def test_query_formatter_overrides_field_assignment(self):
        from specifyweb.backend.stored_queries.query_ops import QueryOps

        with patch('specifyweb.specify.utils.uiformatters.get_app_resource', return_value=("""
            <formats><format name="Other" class="Accession" fieldname="accessionNumber">
              <field type="constant" size="2" value="B-"/>
              <field type="numeric" size="4"/>
            </format></formats>
        """, 'text/xml', None)):
            selected = get_uiformatter(self.collection, 'Accession', 'accessionNumber', 'Other')
            self.assertEqual(QueryOps(selected).format('B-7'), 'B-0007')
        default = get_uiformatter(self.collection, 'Accession', 'accessionNumber')
        self.assertEqual(QueryOps(default).format('OLD-7'), 'OLD-007')

    def test_reused_formatter_validates_the_edited_field(self):
        obj = post_resource(self.collection, self.agent, "accession", {
            "division": uri_for_model("division", self.division.id),
            "accessionnumber": "OLD-007", "text1": "OLD-008",
        })
        edited = put_resource(self.collection, self.agent, "accession", obj.id, obj.version, {
            "text1": "OLD-009",
        })
        self.assertEqual((edited.accessionnumber, edited.text1), ("OLD-007", "OLD-009"))
        for value in ("OLD-0009", "ACC-##", "OLD-####"):
            with self.assertRaises(FormatMismatch):
                put_resource(self.collection, self.agent, "accession", obj.id, edited.version, {
                    "text1": value,
                })

    def test_overflow_preserves_version_for_direct_update_and_put(self):
        from specifyweb.specify.api.crud import update_obj
        from specifyweb.specify.api.exceptions import StaleObjectException

        Accession.objects.create(division=self.division, accessionnumber='ACC-999')
        with self.assertRaises(AutonumberOverflowException):
            post_resource(self.collection, self.agent, 'accession', {
                'division': uri_for_model('division', self.division.id), 'accessionnumber': 'ACC-###',
            })
        obj = Accession.objects.get(accessionnumber='ACC-500')
        original = obj.version
        with self.assertRaises(StaleObjectException):
            put_resource(self.collection, self.agent, 'accession', obj.pk, original - 1, {
                'accessionnumber': 'ACC-###',
            })
        for update in (put_resource, update_obj):
            with self.assertRaises(AutonumberOverflowException):
                update(self.collection, self.agent, 'accession', obj.pk, original, {'accessionnumber': 'ACC-###'})
            obj.refresh_from_db()
            self.assertEqual((obj.version, obj.accessionnumber), (original, 'ACC-500'))
        edited = put_resource(self.collection, self.agent, 'accession', obj.pk, original, {'accessionnumber': 'OLD-001'})
        self.assertEqual(edited.version, original + 1)

    def test_failed_save_leaves_last_number_available(self):
        obj = Accession.objects.create(division=self.division, accessionnumber="ACC-998")

        def update():
            return put_resource(self.collection, self.agent, "accession", obj.pk, obj.version,
                                {"accessionnumber": "ACC-###"})

        with patch("specifyweb.specify.api.crud.auditlog.update", side_effect=RuntimeError):
            with self.assertRaises(RuntimeError):
                update()
        self.assertEqual(update().accessionnumber, "ACC-999")

    def test_superseded_allocation_does_not_exhaust_sequence(self):
        from django.db import transaction

        obj = Accession.objects.create(division=self.division, accessionnumber='ACC-998')
        with transaction.atomic():
            edited = put_resource(self.collection, self.agent, 'accession', obj.pk, obj.version,
                                  {'accessionnumber': 'ACC-###'})
            self.assertEqual(edited.accessionnumber, 'ACC-999')
            Accession.objects.filter(pk=obj.pk).update(accessionnumber='OLD-001')
        Accession.objects.create(division=self.division, accessionnumber='ACC-998')
        retried = put_resource(self.collection, self.agent, 'accession', obj.pk, edited.version,
                               {'accessionnumber': 'ACC-###'})
        self.assertEqual(retried.accessionnumber, 'ACC-999')

    def test_switch_formats_on_edit_allocates_only_changed_fields(self):
        obj = Accession.objects.create(
            division=self.division, accessionnumber="OLD-002", text1="OLD-009",
        )
        with patch("specifyweb.specify.api.crud.auditlog.update") as audit:
            edited = put_resource(self.collection, self.agent, "accession", obj.id, obj.version, {
                "text1": "ACC-###",
            })
        obj.refresh_from_db()
        self.assertEqual((obj.accessionnumber, obj.text1), ("OLD-002", "ACC-021"))
        self.assertEqual(audit.call_args.args[-1], [
            {"field_name": "text1", "old_value": "OLD-009", "new_value": "ACC-021"},
        ])
        edited = put_resource(self.collection, self.agent, "accession", obj.id, edited.version, {
            "accessionnumber": "ACC-###", "text1": "OLD-###",
        })
        self.assertEqual((edited.accessionnumber, edited.text1), ("ACC-501", "OLD-001"))

    def test_workbench_numbers_the_mapped_field_and_preserves_manual_values(self):
        plan = UploadTable(
            name="Accession",
            wbcols={"accessionnumber": parse_column_options("Number"), "text1": parse_column_options("Code")},
            static={}, toOne={}, toMany={},
        )
        rows = [{"Number": "", "Code": "OLD-007"}, {"Number": "ACC-701", "Code": "ACC-###"}]
        results = do_upload(self.collection, rows, plan, self.agent.id)
        records = [Accession.objects.get(pk=result.record_result.get_id()) for result in results]
        self.assertEqual([(obj.accessionnumber, obj.text1) for obj in records],
                         [("ACC-501", "OLD-007"), ("ACC-701", "ACC-021")])

    def test_locality_upload_allocates_each_reference_at_save(self):
        from specifyweb.backend.locality_update_tool.update_locality import upload_locality_set
        from specifyweb.specify.models import Locality, Geocoorddetail
        container = Splocalecontainer.objects.create(discipline=self.discipline, schematype=0, name='geocoorddetail')
        Splocalecontaineritem.objects.create(container=container, name='georefdetref', format='AccDemo')
        from django.db import connection
        from django.test.utils import CaptureQueriesContext

        sites = [Locality.objects.create(discipline=self.discipline, guid=f'site-{i}') for i in range(3)]
        Geocoorddetail.objects.create(locality=sites[0], georefdetref='OLD-010')
        with CaptureQueriesContext(connection) as queries:
            upload_locality_set(self.collection, ['guid', 'geoRefDetRef'], [
                [sites[0].guid, 'ACC-001'], [sites[1].guid, 'OLD-###'], [sites[2].guid, 'OLD-###'],
            ])
        sql = [query['sql'].upper() for query in queries]
        self.assertLess(next(i for i, query in enumerate(sql) if 'FOR UPDATE' in query),
                        next(i for i, query in enumerate(sql) if 'DELETE FROM' in query and 'GEOCOORDDETAIL' in query))
        self.assertCountEqual(Geocoorddetail.objects.filter(locality__in=sites).values_list('georefdetref', flat=True),
                              ['ACC-001', 'OLD-011', 'OLD-012'])

        Geocoorddetail.objects.create(locality=sites[0], georefdetref='OLD-999')
        with self.assertRaisesRegex(AutonumberOverflowException, 'Row 2, georefdetref'):
            upload_locality_set(self.collection, ['guid', 'geoRefDetRef'], [
                [sites[0].guid, 'ACC-002'], [sites[1].guid, 'OLD-###'],
            ])
        self.assertFalse(Geocoorddetail.objects.filter(georefdetref='ACC-002').exists())

    def test_preview_and_save_second_sequence_on_reused_field(self):
        Accession.objects.create(division=self.division, accessionnumber="OLD-008", text1="OLD-050")
        self.client.force_login(self.specifyuser)
        response = self.client.get("/series/next_autonumber/", {
            "formatter": "AccDemo", "placeholder": "OLD-###",
        })
        self.assertEqual(response.json(), {"value": "OLD-009"})
        obj = post_resource(self.collection, self.agent, "accession", {
            "division": uri_for_model("division", self.division.id),
            "accessionnumber": "OLD-###", "text1": "OLD-###",
        })
        self.assertEqual((obj.accessionnumber, obj.text1), ("OLD-009", "OLD-051"))

    def test_interleaved_workbench_sequences(self):
        plan = UploadTable(
            name="Accession", wbcols={"accessionnumber": parse_column_options("Code")},
            static={}, toOne={}, toMany={},
        )
        rows = [{"Code": code} for code in ("OLD-###", "", "OLD-###", "ACC-###")]
        results = do_upload(self.collection, rows, plan, self.agent.id)
        numbers = [Accession.objects.get(id=result.record_result.get_id()).accessionnumber
                   for result in results]
        self.assertEqual(numbers, ["OLD-001", "ACC-501", "OLD-002", "ACC-502"])

    def test_reject_overlapping_definitions_before_allocation(self):
        for other in (
            '<field type="numeric" inc="true" size="3"/>',
            '<field type="constant" value="1"/><field type="numeric" inc="true" size="2"/>',
            '<field type="regex" inc="true" value="[0-9]{3}"/>',
        ):
            xml = f"""<formats><format name="test" class="CollectionObject" fieldName="catalogNumber">
                <field type="numeric" size="3" inc="true"/>
                <alternative>{other}</alternative></format></formats>"""
            with self.subTest(other=other), patch(
                "specifyweb.specify.utils.uiformatters.get_app_resource", return_value=(xml, None, None)
            ), self.assertRaisesRegex(FormatMismatch, "overlap"):
                get_catalognumber_format(self.collection, "test", self.specifyuser)

    def test_resource_save_rejects_overlapping_alternatives(self):
        directory = Spappresourcedir.objects.create(collection=self.collection, ispersonal=False)
        resource = Spappresource.objects.create(
            spappresourcedir=directory, specifyuser=self.specifyuser,
            level=0, name="UIFormatters", mimetype="text/xml",
        )
        xml = b"""<formats><format name="test" class="Accession" fieldName="accessionNumber">
            <field type="constant" value="OLD"/>
            <alternative><field type="numeric" size="3" inc="true"/></alternative>
            <alternative><field type="regex" inc="true" value="^[0-9]{3}$"/></alternative>
        </format></formats>"""
        for invalid in (xml[:-1], xml.replace(b'type="numeric"', b'type="unknown"')):
            with self.assertRaises(FormatMismatch):
                Spappresourcedata.objects.create(spappresource=resource, data=invalid)
        with self.assertRaisesRegex(FormatMismatch, "Formats 2 and 3 overlap"):
            Spappresourcedata.objects.create(spappresource=resource, data=xml)

    def test_first_automatic_format_after_manual_format_is_default(self):
        xml = """<formats><format name="test" class="CollectionObject" fieldName="catalogNumber">
            <field type="constant" value="OLD"/>
            <alternative><field type="numeric" size="3" inc="true"/></alternative>
            <alternative><field type="numeric" size="5" inc="true"/></alternative>
        </format></formats>"""
        with patch("specifyweb.specify.utils.uiformatters.get_app_resource", return_value=(xml, None, None)):
            formatter = get_catalognumber_format(self.collection, "test", self.specifyuser)
        self.assertEqual(formatter.autonumber_placeholder(), "###")


class TestUpdateCompatibility(ApiTests):
    def test_changing_only_the_type_preserves_a_legacy_number(self):
        obj = Collectionobject.objects.create(collection=self.collection, catalognumber='legacy')
        with patch('specifyweb.specify.utils.uiformatters.get_app_resource', return_value=(
            '<formats><format name="test"><external>CatalogNumberUIFieldFormatter</external>'
            '<alternative><field type="constant" size="1" value="A"/></alternative></format></formats>',
            'text/xml', None,
        )):
            updated = put_resource(self.collection, self.agent, 'collectionobject', obj.id, obj.version, {
                'collectionobjecttype': uri_for_model('collectionobjecttype', self.collectionobjecttype.id),
            })
        self.assertEqual(updated.catalognumber, 'legacy')
        self.assertEqual(updated.collectionobjecttype_id, self.collectionobjecttype.id)

    def test_single_numeric_edit_allocates_instead_of_storing_hashes(self):
        obj = Collectionobject.objects.create(collection=self.collection, catalognumber='000000010')
        with patch('specifyweb.specify.utils.uiformatters.get_app_resource', return_value=definitions(NUMERIC)):
            updated = put_resource(self.collection, self.agent, 'collectionobject', obj.id, obj.version, {
                'catalognumber': '#########',
            })
        updated.refresh_from_db()
        self.assertEqual(updated.catalognumber, '000000011')
