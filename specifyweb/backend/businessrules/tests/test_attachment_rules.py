import threading
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

from django.db import close_old_connections, connections, transaction
from django.db.utils import OperationalError
from django.db.models.signals import pre_save
from django.test import TransactionTestCase, skipUnlessDBFeature

from specifyweb.backend.businessrules.exceptions import BusinessRuleException
from specifyweb.backend.workbench.models import Spdataset, Spdatasetattachment
from specifyweb.specify import models
from specifyweb.specify.api.crud import post_resource, put_resource
from specifyweb.specify.tests.test_api import ApiTests
from specifyweb.specify.utils.scoping import ScopeType


class TestAttachmentRules(ApiTests):
    def test_api_rejects_invalid_external_urls_on_create_and_update(self):
        attachment = post_resource(
            self.collection, self.agent, 'attachment',
            {'origfilename': 'image.jpg', 'resourceurl': 'https://example.org/image.jpg'},
        )
        for value in (
            'not a URL',
            '/relative/path',
            'javascript:alert(1)',
            'ftp://example.org/image.jpg',
            'https://',
            'https://example.org:invalid/image.jpg',
            123,
            False,
            [],
        ):
            with self.subTest(value=value):
                with self.assertRaises(BusinessRuleException) as error:
                    post_resource(
                        self.collection, self.agent, 'attachment',
                        {'origfilename': 'invalid.jpg', 'resourceurl': value},
                    )
                self.assertEqual(
                    error.exception.args[1]['localizationKey'], 'invalidExternalResourceUrl'
                )
                self.assertFalse(
                    models.Attachment.objects.filter(origfilename='invalid.jpg').exists()
                )
                with self.assertRaises(BusinessRuleException):
                    put_resource(
                        self.collection, self.agent, 'attachment',
                        attachment.id, attachment.version, {'resourceurl': value},
                    )
                attachment.refresh_from_db()
                self.assertEqual(attachment.resourceurl, 'https://example.org/image.jpg')

    def test_api_accepts_http_https_and_blank_urls(self):
        for value in (None, '', '   ', 'http://example.org/image.jpg',
                      'https://example.org/image.jpg?size=large#view'):
            with self.subTest(value=value):
                attachment = post_resource(
                    self.collection, self.agent, 'attachment',
                    {'origfilename': 'image.jpg', 'resourceurl': value},
                )
                attachment.refresh_from_db()
                self.assertEqual(attachment.resourceurl, value)

    def test_partial_save_validates_only_persisted_url(self):
        attachment = models.Attachment.objects.create(
            origfilename='image.jpg', resourceurl='https://example.org/image.jpg'
        )
        attachment.resourceurl = 'javascript:alert(1)'
        attachment.title = 'Updated'
        attachment.save(update_fields=['title'])
        attachment.refresh_from_db()
        self.assertEqual(attachment.resourceurl, 'https://example.org/image.jpg')
        attachment.resourceurl = 'javascript:alert(1)'
        with self.assertRaises(BusinessRuleException):
            attachment.save(update_fields=['resourceurl'])

    def test_attachment_sources_are_mutually_exclusive(self):
        url = 'https://example.org/image.jpg'
        with self.assertRaises(BusinessRuleException) as error:
            models.Attachment.objects.create(
                origfilename='image.jpg', resourceurl=url, attachmentlocation='image.jpg'
            )
        self.assertEqual(error.exception.args[1]['localizationKey'], 'attachmentSourceConflict')

        for field, initial, added in (
            ('resourceurl', {'attachmentlocation': 'image.jpg'}, url),
            ('attachmentlocation', {'resourceurl': url}, 'image.jpg'),
        ):
            with self.subTest(field=field):
                attachment = models.Attachment.objects.create(
                    origfilename='image.jpg', **initial
                )
                setattr(attachment, field, added)
                with self.assertRaises(BusinessRuleException):
                    attachment.save()
                attachment.refresh_from_db()
                self.assertIsNone(getattr(attachment, field))

    def test_blank_source_is_not_a_conflict(self):
        for resourceurl, location in (
            ('https://example.org/image.jpg', None),
            ('https://example.org/image.jpg', ''),
            (None, 'image.jpg'),
            ('', 'image.jpg'),
            ('   ', 'image.jpg'),
        ):
            with self.subTest(resourceurl=resourceurl, location=location):
                models.Attachment.objects.create(
                    origfilename='image.jpg', resourceurl=resourceurl,
                    attachmentlocation=location,
                )

    def test_partial_save_checks_values_actually_persisted(self):
        attachment = models.Attachment.objects.create(
            origfilename='image.jpg', attachmentlocation='image.jpg'
        )
        attachment.attachmentlocation = None
        attachment.resourceurl = 'https://example.org/image.jpg'
        with self.assertRaises(BusinessRuleException):
            attachment.save(update_fields=['resourceurl'])
        attachment.refresh_from_db()
        self.assertIsNone(attachment.resourceurl)

        attachment.resourceurl = 'https://example.org/image.jpg'
        attachment.save(update_fields=['title'])
        attachment.refresh_from_db()
        self.assertIsNone(attachment.resourceurl)

    def test_can_replace_one_source_with_the_other(self):
        attachment = models.Attachment.objects.create(
            origfilename='image.jpg', attachmentlocation='image.jpg'
        )
        attachment.attachmentlocation = None
        attachment.resourceurl = 'https://example.org/image.jpg'
        attachment.save()
        attachment.refresh_from_db()
        self.assertIsNone(attachment.attachmentlocation)
        self.assertEqual(attachment.resourceurl, 'https://example.org/image.jpg')

        attachment.attachmentlocation = 'replacement.jpg'
        attachment.resourceurl = None
        attachment.save(update_fields=['attachmentlocation', 'resourceurl'])
        attachment.refresh_from_db()
        self.assertEqual(attachment.attachmentlocation, 'replacement.jpg')
        self.assertIsNone(attachment.resourceurl)

    def test_join_save_sets_attachment_table_and_scope(self):
        attachment = models.Attachment.objects.create(
            origfilename="test.jpg",
            attachmentlocation="test.jpg",
        )

        models.Collectionobjectattachment.objects.create(
            collectionmemberid=self.collection.id,
            ordinal=0,
            attachment=attachment,
            collectionobject=self.collectionobjects[0],
        )

        attachment.refresh_from_db()
        self.assertEqual(
            attachment.tableid, models.Collectionobject.specify_model.tableId
        )
        self.assertEqual(attachment.scopetype, ScopeType.COLLECTION.value)
        self.assertEqual(attachment.scopeid, self.collection.id)

    def test_delete_join_keeps_attachment_while_dataset_references_it(self):
        attachment = models.Attachment.objects.create(
            origfilename="test.jpg",
            attachmentlocation="test.jpg",
        )
        collectionobject_attachment = (
            models.Collectionobjectattachment.objects.create(
                collectionmemberid=self.collection.id,
                ordinal=0,
                attachment=attachment,
                collectionobject=self.collectionobjects[0],
            )
        )
        dataset = Spdataset.objects.create(
            collection=self.collection,
            specifyuser=self.specifyuser,
            name="Test dataset",
            columns=[],
            data=[],
        )
        Spdatasetattachment.objects.create(
            collectionmemberid=self.collection.id,
            ordinal=0,
            attachment=attachment,
            spdataset=dataset,
        )

        collectionobject_attachment.delete()

        attachment.refresh_from_db()
        self.assertEqual(attachment.tableid, Spdataset.specify_model.tableId)

    @patch(
        "specifyweb.backend.attachment_gw.views.delete_attachment_file"
    )
    def test_delete_last_dataset_reference_deletes_attachment(
        self, delete_attachment_file
    ):
        attachment = models.Attachment.objects.create(
            origfilename="test.jpg",
            attachmentlocation="test.jpg",
        )
        dataset = Spdataset.objects.create(
            collection=self.collection,
            specifyuser=self.specifyuser,
            name="Test dataset",
            columns=[],
            data=[],
        )
        dataset_attachment = Spdatasetattachment.objects.create(
            collectionmemberid=self.collection.id,
            ordinal=0,
            attachment=attachment,
            spdataset=dataset,
        )

        dataset_attachment.delete()

        delete_attachment_file.assert_called_once_with(
            attachment.attachmentlocation
        )
        self.assertFalse(
            models.Attachment.objects.filter(id=attachment.id).exists()
        )


class AttachmentConcurrencyTests(TransactionTestCase):
    @skipUnlessDBFeature('has_select_for_update')
    def test_partial_save_reads_current_values_in_repeatable_read_transaction(self):
        if connections['default'].vendor != 'mysql':
            self.skipTest('This test uses the MySQL transaction isolation syntax')
        attachment = models.Attachment.objects.create(origfilename='image.jpg')
        snapshot_ready = threading.Event()
        write_finished = threading.Event()

        def save_from_snapshot():
            close_old_connections()
            try:
                with connections['default'].cursor() as cursor:
                    cursor.execute('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ')
                try:
                    with transaction.atomic():
                        obj = models.Attachment.objects.get(pk=attachment.pk)
                        snapshot_ready.set()
                        if not write_finished.wait(timeout=5):
                            raise TimeoutError('Competing update did not finish')
                        obj.resourceurl = 'https://example.org/image.jpg'
                        obj.save(update_fields=['resourceurl'])
                except (BusinessRuleException, OperationalError) as error:
                    return error
                return None
            finally:
                connections['default'].close()

        with ThreadPoolExecutor(max_workers=1) as executor:
            result = executor.submit(save_from_snapshot)
            try:
                self.assertTrue(snapshot_ready.wait(timeout=5))
                models.Attachment.objects.filter(pk=attachment.pk).update(
                    attachmentlocation='image.jpg'
                )
            finally:
                write_finished.set()
            error = result.result(timeout=10)

        self.assertIsInstance(error, (BusinessRuleException, OperationalError))
        if isinstance(error, BusinessRuleException):
            self.assertEqual(error.args[1]['localizationKey'], 'attachmentSourceConflict')
        else:
            self.assertEqual(error.args[0], 1020)
        attachment.refresh_from_db()
        self.assertEqual(attachment.attachmentlocation, 'image.jpg')
        self.assertIsNone(attachment.resourceurl)

    @skipUnlessDBFeature('has_select_for_update')
    def test_competing_partial_updates_cannot_create_a_conflict(self):
        attachment = models.Attachment.objects.create(origfilename='image.jpg')
        first_validated = threading.Event()
        second_validated = threading.Event()

        def pause_after_validation(sender, instance, **kwargs):
            if getattr(instance, '_test_source', None) == 'attachmentlocation':
                first_validated.set()
                second_validated.wait(timeout=2)
            elif getattr(instance, '_test_source', None) == 'resourceurl':
                second_validated.set()

        def update_source(field, value):
            close_old_connections()
            try:
                obj = models.Attachment.objects.get(pk=attachment.pk)
                obj._test_source = field
                setattr(obj, field, value)
                try:
                    obj.save(update_fields=[field])
                except BusinessRuleException as error:
                    return error
                return None
            finally:
                connections['default'].close()

        pre_save.connect(pause_after_validation, sender=models.Attachment, weak=False)
        try:
            with ThreadPoolExecutor(max_workers=2) as executor:
                first = executor.submit(update_source, 'attachmentlocation', 'image.jpg')
                self.assertTrue(first_validated.wait(timeout=5))
                second = executor.submit(update_source, 'resourceurl', 'https://example.org/image.jpg')
                first_result = first.result(timeout=10)
                second_result = second.result(timeout=10)
        finally:
            pre_save.disconnect(pause_after_validation, sender=models.Attachment)

        self.assertIsNone(first_result)
        self.assertIsInstance(second_result, BusinessRuleException)
        self.assertEqual(second_result.args[1]['localizationKey'], 'attachmentSourceConflict')
        attachment.refresh_from_db()
        self.assertEqual(attachment.attachmentlocation, 'image.jpg')
        self.assertIsNone(attachment.resourceurl)
