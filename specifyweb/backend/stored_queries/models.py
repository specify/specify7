from contextlib import contextmanager
from typing import Dict

from MySQLdb.cursors import SSCursor
import sqlalchemy
from sqlalchemy.orm import sessionmaker

from django.conf import settings
from django.db import models as django_models

# from specifyweb.specify.models import datamodel
from specifyweb.specify.datamodel import datamodel
from specifyweb.specify.models_utils.model_timestamp import TimestampedModel
from . import build_models

engine = sqlalchemy.create_engine(settings.SA_DATABASE_URL, pool_recycle=settings.SA_POOL_RECYCLE,
                                  pool_pre_ping=settings.SA_POOL_PRE_PING,
                                  connect_args={'cursorclass': SSCursor})
Session = sessionmaker(bind=engine)


def make_session_context(session_maker):
    @contextmanager
    def _session_context():
        session, connection = session_maker()
        try:
            if connection is None:
                connection = session.connection()
            session.info['connection'] = connection
            yield session
            session.commit()
        except:
            session.rollback()
            raise
        finally:
            session.close()
    return _session_context


session_context = make_session_context(lambda: (Session(), None))


def generate_models():
    tables = build_models.make_tables(datamodel)
    classes = build_models.make_classes(datamodel)
    build_models.map_classes(datamodel, tables, classes)
    return tables, classes


tables, classes = generate_models()

models_by_tableid: dict[int, build_models.Table] = {cls.tableid: cls for cls in list(classes.values())}

globals().update(classes)


class QueryFolder(TimestampedModel):
    class Section(django_models.TextChoices):
        PERSONAL = 'personal', 'Your queries'
        SHARING = 'sharing', 'Queries I share'
        SHARED = 'shared', 'Shared queries'

    id = django_models.AutoField(db_column='SpQueryUserFolderID', primary_key=True)
    name = django_models.CharField(db_column='Name', max_length=256)
    icon = django_models.CharField(db_column='Icon', max_length=256, null=True, blank=True)
    icon_color = django_models.CharField(db_column='IconColor', max_length=7, null=True, blank=True)
    section = django_models.CharField(
        db_column='Section',
        max_length=8,
        choices=Section.choices,
        default=Section.PERSONAL,
    )
    owner = django_models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=django_models.CASCADE,
        related_name='query_folders',
        db_column='SpecifyUserID',
    )
    parent = django_models.ForeignKey(
        'self',
        on_delete=django_models.CASCADE,
        null=True,
        blank=True,
        related_name='children',
        db_column='ParentID',
    )
    sharing_group = django_models.CharField(db_column='SharingGroup', max_length=10, null=True, blank=True)
    # Division, Discipline, or Collection id when sharing_group is scoped.
    sharing_scope_id = django_models.IntegerField(db_column='SharingScopeID', null=True, blank=True)

    class Meta:
        db_table = 'spqueryuserfolder'


class QueryFolderMembership(TimestampedModel):
    id = django_models.AutoField(db_column='SpQueryUserFolderMembershipID', primary_key=True)
    owner = django_models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=django_models.CASCADE,
        db_column='SpecifyUserID',
    )
    query = django_models.ForeignKey(
        'specify.Spquery',
        on_delete=django_models.CASCADE,
        related_name='folder_memberships',
        db_column='SpQueryID',
    )
    section = django_models.CharField(
        db_column='Section',
        max_length=8, choices=QueryFolder.Section.choices
    )
    folder = django_models.ForeignKey(
        QueryFolder, on_delete=django_models.CASCADE, related_name='memberships',
        db_column='SpQueryUserFolderID',
    )
    sharing_folder = django_models.ForeignKey(
        QueryFolder, on_delete=django_models.SET_NULL, null=True, blank=True,
        related_name='shared_memberships',
        db_column='SharingFolderID',
    )

    class Meta:
        db_table = 'spqueryuserfoldermembership'
        constraints = [
            django_models.UniqueConstraint(
                fields=['owner', 'query', 'section'],
                name='SpQueryUserFolderMembershipUniqueIDX',
            ),
        ]


class QueryFavorite(TimestampedModel):
    id = django_models.AutoField(db_column='SpQueryFavoriteID', primary_key=True)
    owner = django_models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=django_models.CASCADE,
        db_column='SpecifyUserID',
    )
    query = django_models.ForeignKey(
        'specify.Spquery',
        on_delete=django_models.CASCADE,
        related_name='favorites',
        db_column='SpQueryID',
    )

    class Meta:
        db_table = 'spqueryfavorite'
        constraints = [
            django_models.UniqueConstraint(
                fields=['owner', 'query'], name='SpQueryFavoriteUniqueIDX'
            ),
        ]


class QueryArchive(TimestampedModel):
    id = django_models.AutoField(db_column='SpQueryArchiveID', primary_key=True)
    owner = django_models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=django_models.CASCADE, related_name='+',
        db_column='SpecifyUserID',
    )
    query = django_models.ForeignKey(
        'specify.Spquery',
        on_delete=django_models.CASCADE,
        related_name='+',
        db_column='SpQueryID',
    )

    class Meta:
        db_table = 'spqueryarchive'
        constraints = [
            django_models.UniqueConstraint(
                fields=['owner', 'query'], name='SpQueryArchiveUniqueIDX'
            ),
        ]


__all__ = [
    'session_context',
    'tables',
    'classes',
    'models_by_tableid',
] + list(classes.keys())
