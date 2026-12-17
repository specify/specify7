from unittest.mock import Mock, patch
from specifyweb.backend.notifications.models import LocalityUpdate, Message
from specifyweb.specify.tests.test_api import ApiTests
from uuid import uuid4 as base_uuid4

from specifyweb.backend.locality_update_tool.update_locality import LocalityUpdateStatus
from specifyweb.backend.locality_update_tool.views import start_locality_set_background


class TestStartLocalityBackground(ApiTests):

    @patch('specifyweb.backend.locality_update_tool.views.update_locality_task')
    def test_publication_failure_notifies_submitter(self, task):
        task.apply_async.side_effect = RuntimeError('broker unavailable')
        with self.assertRaisesRegex(RuntimeError, 'broker unavailable'), self.captureOnCommitCallbacks(execute=True):
            task_id = start_locality_set_background(self.collection, self.specifyuser, self.agent, [], [])
        self.assertEqual(LocalityUpdate.objects.get(taskid=task_id).status, LocalityUpdateStatus.FAILED)
        self.assertTrue(Message.objects.filter(user=self.specifyuser, content__contains=task_id)
                        .filter(content__contains='broker unavailable').exists())

    @patch('specifyweb.backend.locality_update_tool.views.update_locality_task')
    def test_cancel_before_publication(self, task):
        with self.captureOnCommitCallbacks(execute=True):
            task_id = start_locality_set_background(self.collection, self.specifyuser, self.agent, [], [])
            LocalityUpdate.objects.filter(taskid=task_id).update(status=LocalityUpdateStatus.ABORTED)
        task.apply_async.assert_not_called()

    def _test_start_locality_set(self, parse_only: bool, task: Mock, uuid4: Mock):
        Message.objects.all().delete()
        LocalityUpdate.objects.all().delete()

        static_uuid = str(base_uuid4())
        uuid4.return_value = static_uuid
        column_headers = ["localityname"]
        data = [["TestName"]]

        with self.captureOnCommitCallbacks(execute=True):
            result = start_locality_set_background(
                self.collection, self.specifyuser, self.agent, column_headers, data, parse_only=parse_only
            )
            task.apply_async.assert_not_called()
            self.assertTrue(LocalityUpdate.objects.filter(taskid=static_uuid).exists())

        self.assertEqual(result, static_uuid)
        task.apply_async.assert_called_once()

        self.assertEqual(Message.objects.all().count(), 1)
        self.assertExists(LocalityUpdate.objects.filter(
            taskid=static_uuid,
            status=LocalityUpdateStatus.PENDING,
            collection_id=self.collection.id,
            specifyuser_id=self.specifyuser.id,
            createdbyagent_id=self.agent.id,
            modifiedbyagent_id=self.agent.id
        ))

    @patch('specifyweb.backend.locality_update_tool.views.uuid4')
    @patch('specifyweb.backend.locality_update_tool.views.parse_locality_task')
    def test_parse_only_task(self, parse_locality_task: Mock, uuid4: Mock):
        self._test_start_locality_set(True, parse_locality_task, uuid4)

    @patch('specifyweb.backend.locality_update_tool.views.uuid4')
    @patch('specifyweb.backend.locality_update_tool.views.update_locality_task')
    def test_upload_task(self, update_locality_task: Mock, uuid4: Mock):
        self._test_start_locality_set(False, update_locality_task, uuid4)