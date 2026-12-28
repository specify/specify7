from unittest import TestCase
from unittest.mock import patch

from sqlalchemy import MetaData

from specifyweb.backend.stored_queries import build_models
from specifyweb.specify.datamodel import datamodel
from specifyweb.specify.models_utils.load_datamodel import Datamodel


class BuildModelsTests(TestCase):
    def test_partial_datamodel_omits_join_table_for_missing_target(self):
        project = datamodel.get_table_strict('Project')
        partial = Datamodel([project])

        with patch.object(build_models, 'metadata', MetaData()):
            tables = build_models.make_tables(partial)
            classes = build_models.make_classes(partial)
            build_models.map_classes(partial, tables, classes)

        self.assertEqual(set(tables), {'project'})
        self.assertFalse(hasattr(classes['Project'], 'collectionObjects'))
