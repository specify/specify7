import logging

from django.db import models, router, transaction
from django.contrib.auth.base_user import BaseUserManager
from django.conf import settings
from specifyweb.specify.datamodel import Table

from .model_timestamp import save_auto_timestamp_field_with_override

if settings.AUTH_LDAP_SERVER_URI is not None:
    from .auth import ldap_extras

logger = logging.getLogger(__name__)

# TODO: Use this everywhere
class ModelWithTable(models.Model):
    specify_model: Table
    objects: models.Manager["ModelWithTable"]
    class Meta:
        abstract = True


class Attachment(models.Model):
    def save(self, *args, **kwargs):
        if self.pk is None:
            return super().save(*args, **kwargs)

        using = (
            kwargs.get('using')
            or (args[2] if len(args) > 2 else None)
            or router.db_for_write(type(self), instance=self)
        )
        if len(args) > 2:
            args = (*args[:2], using, *args[3:])
        else:
            kwargs['using'] = using
        with transaction.atomic(using=using):
            # Keep the row locked through pre-save validation and the write.
            type(self)._base_manager.using(using).select_for_update().filter(pk=self.pk).exists()
            return super().save(*args, **kwargs)

    class Meta:
        abstract = True


class SpecifyUserManager(BaseUserManager):
    def create_user(self, name, password=None):
        raise NotImplementedError()

    def create_superuser(self, name, password=None):
        raise NotImplementedError()

def is_legacy_admin(specifyuser) -> bool: 
    "Returns true if user is a Specify 6 admin."
    from django.db import connection
    cursor = connection.cursor()
    cursor.execute("""
    SELECT 1
    FROM specifyuser_spprincipal, spprincipal
    WHERE %s = specifyuser_spprincipal.SpecifyUserId
    AND specifyuser_spprincipal.SpPrincipalId = spprincipal.SpPrincipalId
    AND spprincipal.Name = 'Administrator'
    LIMIT 1
    """, [specifyuser.id])
    return cursor.fetchone() is not None

class Specifyuser(models.Model):
    USERNAME_FIELD = 'name'
    REQUIRED_FIELDS = []
    is_active = True
    is_anonymous = False
    is_authenticated = True
    objects = SpecifyUserManager()

    def get_username(self):
        return getattr(self, self.USERNAME_FIELD)

    def get_full_name(self):
        return self.name

    def get_short_name(self):
        return self.name

    def set_password(self, password):
        from ..auth.encryption import encrypt
        self.password = encrypt(password, password)

    def set_unusable_password(self):
        self.password = "unusable"

    def check_password(self, password):
        from ..auth.encryption import decrypt
        if password == '': return False
        try:
            decrypted = decrypt(self.password, password)
        except Exception as e:
            logger.error("Password decryption failed: %s", e)
            return False
        return decrypted == password

    def is_admin(self): 
        "Returns true if user is a Specify 7 admin."
        return self.userpolicy_set.filter(
            collection=None, resource="%", action="%"
        ).exists()

    def is_legacy_admin(self):
        return is_legacy_admin(self)

    def set_admin(self):
        "Make the user a Specify 6 admin."
        from django.db import connection, transaction
        from django.db.utils import IntegrityError

        cursor = connection.cursor()
        try:
            cursor.execute("""
            INSERT INTO specifyuser_spprincipal (SpPrincipalId, SpecifyUserId)
            SELECT SpPrincipalId, %s FROM spprincipal
            WHERE Name = 'Administrator'
            """, [self.id])
        except IntegrityError:
            # It's already in there.
            pass

    def clear_admin(self):
        "Make the user not a Specify 6 admin."
        from django.db import connection, transaction

        cursor = connection.cursor()
        cursor.execute("""
        DELETE FROM specifyuser_spprincipal
        WHERE SpecifyUserId = %s
        AND SpPrincipalId IN (
          SELECT SpPrincipalId FROM spprincipal
          WHERE Name = 'Administrator'
        )
        """, [self.id])

    def save(self, *args, **kwargs):
        # There is a signal handler that updates last_login when
        # a user logs in. Since there is no last_login field in
        # this table, we skip the save.
        try:
            if kwargs['update_fields'] == ['last_login']:
                return
        except KeyError:
            pass

        # NOTES: The specifyweb.specify.tests.TestSetPassword
        # depends on the below condition.
        if self.id and self.usertype != 'Manager':
            self.clear_admin()

        return save_auto_timestamp_field_with_override(super().save, args, kwargs, self)

    class Meta:
        abstract = True



class Preparation(models.Model):
    def isonloan(self):
        # TODO: needs unit tests
        from django.db import connection
        cursor = connection.cursor()

        cursor.execute("""
        SELECT COALESCE(
           SUM({GREATEST}(0, COALESCE(Quantity - QuantityResolved, 0))),
           0)
        FROM loanpreparation
        WHERE PreparationID = %s AND NOT IsResolved
        """.format(GREATEST='MAX' if connection.vendor == 'sqlite' else 'GREATEST'), [self.id])

        result = cursor.fetchone()
        return result[0] > 0

    def isongift(self):
        # TODO: needs unit tests
        from django.db import connection
        cursor = connection.cursor()

        cursor.execute("""
        SELECT COALESCE(
        SUM({GREATEST}(0, COALESCE(Quantity, 0))),
        0)
        FROM giftpreparation
        WHERE PreparationID = %s
        """.format(GREATEST='MAX' if connection.vendor == 'sqlite' else 'GREATEST'), [self.id])

        result = cursor.fetchone()
        return result[0] > 0

    def isondisposal(self):
        # TODO: needs unit tests
        from django.db import connection
        cursor = connection.cursor()

        cursor.execute("""
        SELECT COALESCE(
        SUM({GREATEST}(0, COALESCE(Quantity, 0))),
        0)
        FROM disposalpreparation
        WHERE PreparationID = %s
        """.format(GREATEST='MAX' if connection.vendor == 'sqlite' else 'GREATEST'), [self.id])

        result = cursor.fetchone()
        return result[0] > 0
    
    def isonexchangeout(self):
        # TODO: needs unit tests
        from django.db import connection
        cursor = connection.cursor()

        cursor.execute("""
        SELECT COALESCE(
        SUM({GREATEST}(0, COALESCE(Quantity, 0))),
        0)
        FROM exchangeoutprep
        WHERE PreparationID = %s
        """.format(GREATEST='MAX' if connection.vendor == 'sqlite' else 'GREATEST'), [self.id])

        result = cursor.fetchone()
        return result[0] > 0
    
    def isonexchangein(self):
        # TODO: needs unit tests
        from django.db import connection
        cursor = connection.cursor()

        cursor.execute("""
        SELECT COALESCE(
        SUM({GREATEST}(0, COALESCE(Quantity, 0))),
        0)
        FROM exchangeinprep
        WHERE PreparationID = %s
        """.format(GREATEST='MAX' if connection.vendor == 'sqlite' else 'GREATEST'), [self.id])

        result = cursor.fetchone()
        return result[0] > 0

    class Meta:
        abstract = True

PALEO_DISCIPLINES = {'paleobotany', 'invertpaleo', 'vertpaleo'}
GEOLOGY_DISCIPLINES = {'geology'}

class Discipline(models.Model):
    def is_paleo(self):
         return self.type.lower() in PALEO_DISCIPLINES
    
    def is_geo(self):
         return self.type.lower() in GEOLOGY_DISCIPLINES
    
    def is_paleo_geo(self): 
        return self.is_paleo() or self.is_geo()
    
    class Meta:
        abstract = True
