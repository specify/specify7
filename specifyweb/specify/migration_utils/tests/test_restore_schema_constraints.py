from unittest.mock import patch

from django.apps import apps
from django.db import IntegrityError, OperationalError, connection
from django.test import TransactionTestCase

from specifyweb.specify.migration_utils.restore_schema_constraints import (
    SchemaRepairIncomplete,
    needs_repair,
    restore_missing_constraints,
)

ORPHAN_ID = 999999
MISSING_EVENT_ID = 888888


def constraints(table):
    with connection.cursor() as cursor:
        return connection.introspection.get_constraints(cursor, table)


def foreign_key_name(table, column):
    return next(
        (name for name, c in constraints(table).items()
         if c["foreign_key"] and [col.lower() for col in c["columns"]] == [column.lower()]),
        None,
    )


def unique_name(table, columns):
    wanted = sorted(col.lower() for col in columns)
    return next(
        (name for name, c in constraints(table).items()
         if c["unique"] and not c["primary_key"] and sorted(col.lower() for col in c["columns"]) == wanted),
        None,
    )


class RestoreSchemaConstraintsTests(TransactionTestCase):
    """Simulates databases left behind by a partially applied specify.0001_initial."""

    def run_repair(self, **kwargs):
        with connection.schema_editor(atomic=False) as editor:
            return restore_missing_constraints(apps, editor, **kwargs)

    def run_repair_failing_on(self, fragment, error):
        """Run the repair with statements containing `fragment` raising `error`."""
        with connection.schema_editor(atomic=False) as editor:
            original = editor.execute

            def execute(sql, params=()):
                if fragment in str(sql):
                    raise error
                return original(sql, params)

            with patch.object(editor, "execute", side_effect=execute):
                return restore_missing_constraints(apps, editor)

    def drop(self, *, collecting_event_fk=False, signature=False, guid_index=False):
        with connection.cursor() as cursor:
            if collecting_event_fk:
                fk = foreign_key_name("collectionobject", "CollectingEventID")
                cursor.execute(f"ALTER TABLE `collectionobject` DROP FOREIGN KEY `{fk}`")
            if signature:
                cursor.execute("DROP INDEX `localityNameIDX` ON `locality`")
            if guid_index:
                cursor.execute("DROP INDEX `ColObjGuidIDX` ON `collectionobject`")

    def insert_orphaned_collection_object(self):
        """A collection object pointing at a collecting event that does not exist."""
        with connection.cursor() as cursor:
            cursor.execute("SET FOREIGN_KEY_CHECKS = 0")
            cursor.execute(
                "INSERT INTO collectionobject (CollectionObjectID, TimestampCreated, Version, "
                "CollectionMemberID, CollectionID, CollectingEventID) VALUES (%s, NOW(), 0, 1, 1, %s)",
                [ORPHAN_ID, MISSING_EVENT_ID],
            )
            cursor.execute("SET FOREIGN_KEY_CHECKS = 1")

    def delete_orphaned_collection_object(self):
        with connection.cursor() as cursor:
            cursor.execute("DELETE FROM collectionobject WHERE CollectionObjectID = %s", [ORPHAN_ID])

    def tearDown(self):
        self.delete_orphaned_collection_object()
        self.run_repair(force=True)

    def test_healthy_database_is_left_untouched(self):
        self.assertFalse(needs_repair(connection))
        report = self.run_repair()
        self.assertEqual(report["planned"], [])

    def test_healthy_database_has_nothing_missing(self):
        report = self.run_repair(dry_run=True, force=True)
        self.assertEqual(report["planned"], [])

    def test_restores_dropped_indexes_uniques_and_foreign_keys(self):
        unique = unique_name("accessionagent", ["Role", "AgentID", "AccessionID"])
        self.drop(collecting_event_fk=True, signature=True, guid_index=True)
        with connection.cursor() as cursor:
            cursor.execute(f"ALTER TABLE `accessionagent` DROP INDEX `{unique}`")

        self.assertTrue(needs_repair(connection))
        report = self.run_repair()
        self.assertEqual(report["failed"], [])

        locality = constraints("locality")
        self.assertIn("localityNameIDX", locality)
        self.assertEqual([c.lower() for c in locality["localityNameIDX"]["columns"]], ["localityname"])
        self.assertIn("ColObjGuidIDX", constraints("collectionobject"))
        self.assertIsNotNone(foreign_key_name("collectionobject", "CollectingEventID"))
        self.assertIsNotNone(unique_name("accessionagent", ["Role", "AgentID", "AccessionID"]))
        self.assertFalse(needs_repair(connection))
        self.assertEqual(self.run_repair(dry_run=True, force=True)["planned"], [])

    def test_detects_missing_foreign_keys_when_signature_index_exists(self):
        """0001 creates localityNameIDX before Django runs its deferred foreign keys,
        so an interrupted install can have the signature index but no foreign keys."""
        self.drop(collecting_event_fk=True)
        self.assertIn("localityNameIDX", constraints("locality"))

        self.assertTrue(needs_repair(connection))
        report = self.run_repair()
        self.assertEqual(report["applied"], ["foreign key collectionobject.CollectingEventID"])
        self.assertIsNotNone(foreign_key_name("collectionobject", "CollectingEventID"))
        self.assertFalse(needs_repair(connection))

    def test_data_conflicts_leave_repair_pending_until_corrected(self):
        self.drop(collecting_event_fk=True, signature=True, guid_index=True)
        self.insert_orphaned_collection_object()

        with self.assertRaises(SchemaRepairIncomplete) as raised:
            self.run_repair()
        report = raised.exception.report
        self.assertEqual([d for d, _ in report["failed"]], ["foreign key collectionobject.CollectingEventID"])
        # Everything else was restored, but the signature index is held back so
        # the repair is attempted again.
        self.assertIn("ColObjGuidIDX", constraints("collectionobject"))
        self.assertNotIn("localityNameIDX", constraints("locality"))
        self.assertTrue(needs_repair(connection))

        self.delete_orphaned_collection_object()
        report = self.run_repair()
        self.assertEqual(report["failed"], [])
        self.assertEqual(
            report["applied"],
            ["foreign key collectionobject.CollectingEventID", "index localityNameIDX on locality"],
        )
        self.assertFalse(needs_repair(connection))

    def test_blocked_unique_constraint_stays_pending_when_signature_index_exists(self):
        """With localityNameIDX already present, a unique constraint blocked by duplicate
        rows must still leave the repair pending, and be restored once corrected."""
        unique = unique_name("accessionagent", ["Role", "AgentID", "AccessionID"])
        with connection.cursor() as cursor:
            cursor.execute(f"ALTER TABLE `accessionagent` DROP INDEX `{unique}`")
        self.assertIn("localityNameIDX", constraints("locality"))

        with self.assertRaises(SchemaRepairIncomplete):
            self.run_repair_failing_on(
                "accessionagent", IntegrityError(1062, "Duplicate entry 'x' for key 'accessionagent_uniq'")
            )
        self.assertIsNone(unique_name("accessionagent", ["Role", "AgentID", "AccessionID"]))
        self.assertTrue(needs_repair(connection))

        report = self.run_repair()
        self.assertEqual(report["failed"], [])
        self.assertIsNotNone(unique_name("accessionagent", ["Role", "AgentID", "AccessionID"]))
        self.assertFalse(needs_repair(connection))

    def test_restores_field_level_unique_constraint(self):
        unique = unique_name("appraisal", ["AppraisalNumber"])
        with connection.cursor() as cursor:
            cursor.execute(f"ALTER TABLE `appraisal` DROP INDEX `{unique}`")
        self.assertTrue(needs_repair(connection))

        report = self.run_repair()
        self.assertEqual(report["applied"], ["unique appraisal(AppraisalNumber)"])
        self.assertIsNotNone(unique_name("appraisal", ["AppraisalNumber"]))
        self.assertFalse(needs_repair(connection))

    def test_operational_errors_stop_the_repair_and_it_resumes(self):
        self.drop(collecting_event_fk=True, signature=True, guid_index=True)

        with self.assertRaises(OperationalError):
            self.run_repair_failing_on("CollectingEventID", OperationalError(1205, "Lock wait timeout exceeded"))
        self.assertTrue(needs_repair(connection))
        self.assertIn("ColObjGuidIDX", constraints("collectionobject"))
        self.assertNotIn("localityNameIDX", constraints("locality"))

        report = self.run_repair()
        self.assertEqual(report["failed"], [])
        self.assertIsNotNone(foreign_key_name("collectionobject", "CollectingEventID"))
        self.assertFalse(needs_repair(connection))

    def test_does_not_restore_catalog_number_constraint(self):
        """businessrules.0003_catnum_constraint deliberately removes this constraint."""
        report = self.run_repair(dry_run=True, force=True)
        self.assertFalse(any("CatalogNumber" in description for description, _ in report["planned"]))

    def test_dropped_constraint_skip_ignores_column_order(self):
        """The skip must still match if the columns are listed in a different order."""
        reordered = {("collectionobject", frozenset(("catalognumber", "collectionid")))}
        with patch(
            "specifyweb.specify.migration_utils.restore_schema_constraints.DROPPED_UNIQUE_CONSTRAINTS",
            reordered,
        ):
            report = self.run_repair(dry_run=True, force=True)
        self.assertFalse(any("CatalogNumber" in description for description, _ in report["planned"]))
