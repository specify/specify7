import os
from runpy import run_path
from unittest import skipUnless
from unittest.mock import patch

from django.conf import settings
from django.test import SimpleTestCase


@skipUnless(
    settings.SETTINGS_MODULE == 'settings', 'Requires Docker-generated settings'
)
class ProxySettingsTests(SimpleTestCase):
    def test_forwarded_proto_requires_explicit_trust(self):
        from settings import local_specify_settings as local

        for value, expected in (
            (None, None),
            ('false', None),
            ('true', ('HTTP_X_FORWARDED_PROTO', 'https')),
        ):
            env = {'DATABASE_HOST': 'db', 'DATABASE_NAME': 'test'}
            if value is not None:
                env['TRUST_X_FORWARDED_PROTO'] = value
            with self.subTest(value=value), patch.dict(os.environ, env, clear=True):
                # Use a fresh namespace without reloading Django's live settings.
                config = run_path(local.__file__, run_name=local.__name__)
                self.assertEqual(config.get('SECURE_PROXY_SSL_HEADER'), expected)
