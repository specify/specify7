from unittest.mock import patch

from specifyweb.backend.businessrules.exceptions import BusinessRuleException
from specifyweb.backend.workbench.models import Spdataset, Spdatasetattachment
from specifyweb.specify import models
from specifyweb.specify.tests.test_api import ApiTests
from specifyweb.specify.utils.scoping import ScopeType


class TestAttachmentRules(ApiTests):
    def test_attachment_sources_are_mutually_exclusive(self):
        url = 'https://example.org/image.jpg'
        with self.assertRaises(BusinessRuleException):
            models.Attachment.objects.create(
                origfilename='image.jpg', resourceurl=url, attachmentlocation='image.jpg'
            )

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
