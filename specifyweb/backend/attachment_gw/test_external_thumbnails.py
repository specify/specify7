import json
import socket
from types import SimpleNamespace
from unittest.mock import Mock, patch

from django.core.exceptions import PermissionDenied
from django.test import RequestFactory, SimpleTestCase

from . import external_thumbnails, views


def addresses(*ips):
    return [
        (socket.AF_INET, socket.SOCK_STREAM, 6, '', (ip, 80))
        for ip in ips
    ]


class ExternalThumbnailTests(SimpleTestCase):
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.socket.getaddrinfo')
    def test_rejects_nonpublic_or_mixed_dns_results(self, getaddrinfo):
        for ips in (
            ('127.0.0.1',),
            ('169.254.169.254',),
            ('::ffff:127.0.0.1',),
            ('8.8.8.8', '10.0.0.1'),
        ):
            with self.subTest(ips=ips):
                getaddrinfo.return_value = addresses(*ips)
                with self.assertRaises(external_thumbnails.ThumbnailResolutionError):
                    external_thumbnails.public_target('http://example.org/page')

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.socket.getaddrinfo')
    def test_rejects_credentials_and_unsupported_schemes(self, getaddrinfo):
        for url in (
            'file:///etc/passwd', 'http://user:password@example.org/',
            'http://example.org:0/',
        ):
            with self.subTest(url=url):
                with self.assertRaises(external_thumbnails.ThumbnailResolutionError):
                    external_thumbnails.public_target(url)
        getaddrinfo.assert_not_called()

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.http.client.HTTPConnection')
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.socket.create_connection')
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.socket.getaddrinfo')
    def test_redirect_to_private_address_is_not_followed(
        self, getaddrinfo, create_connection, connection_class
    ):
        getaddrinfo.side_effect = [addresses('8.8.8.8'), addresses('127.0.0.1')]
        response = Mock(status=302)
        response.getheader.return_value = 'http://localhost/private'
        connection_class.return_value.getresponse.return_value = response
        with self.assertRaises(external_thumbnails.ThumbnailResolutionError):
            external_thumbnails.fetch_public_resource(
                'http://example.org/page', {'text/html'}, 100
            )
        create_connection.assert_called_once_with(('8.8.8.8', 80), timeout=5)

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.ssl.create_default_context')
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.http.client.HTTPConnection')
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.socket.create_connection')
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.socket.getaddrinfo')
    def test_https_connects_to_validated_ip_with_origin_hostname(
        self, getaddrinfo, create_connection, connection_class, ssl_context
    ):
        getaddrinfo.return_value = addresses('8.8.8.8')
        response = Mock(status=200)
        response.getheader.side_effect = lambda name, default=None: {
            'Content-Type': 'text/html',
        }.get(name, default)
        response.read.return_value = b'page'
        connection = connection_class.return_value
        connection.getresponse.return_value = response
        self.assertEqual(
            external_thumbnails.fetch_public_resource(
                'https://example.org/page?x=1', {'text/html'}, 100
            )[0],
            b'page',
        )
        create_connection.assert_called_once_with(('8.8.8.8', 443), timeout=5)
        ssl_context.return_value.wrap_socket.assert_called_once_with(
            create_connection.return_value, server_hostname='example.org'
        )
        connection_class.assert_called_once_with('example.org', 443, timeout=5)

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.http.client.HTTPConnection')
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.socket.create_connection')
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.socket.getaddrinfo')
    def test_rejects_oversized_page(self, getaddrinfo, create_connection, connection_class):
        getaddrinfo.return_value = addresses('8.8.8.8')
        response = Mock(status=200)
        response.getheader.side_effect = lambda name, default=None: {
            'Content-Type': 'text/html',
        }.get(name, default)
        response.read.return_value = b'x' * 101
        connection_class.return_value.getresponse.return_value = response
        with self.assertRaises(external_thumbnails.ThumbnailResolutionError):
            external_thumbnails.fetch_public_resource(
                'http://example.org/page', {'text/html'}, 100
            )
        response.read.assert_called_once_with(101)

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.fetch_public_resource')
    def test_resolves_metadata_thumbnail_relative_to_final_page(self, fetch):
        fetch.side_effect = [
            (
                b'<meta name="twitter:image" content="/twitter.png">'
                b'<meta property="og:image" content="../image.png">',
                'https://example.org/records/123', 'text/html',
            ),
            (b'image', 'https://example.org/image.png', 'image/png'),
        ]
        result = external_thumbnails.resolve_thumbnail('https://example.org/start')
        self.assertEqual(result, 'data:image/png;base64,aW1hZ2U=')
        self.assertEqual(fetch.call_args_list[1].args[0], 'https://example.org/image.png')

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.fetch_public_resource')
    def test_missing_metadata_returns_no_thumbnail(self, fetch):
        fetch.return_value = (b'<html></html>', 'https://example.org/', 'text/html')
        self.assertIsNone(external_thumbnails.resolve_thumbnail('https://example.org/'))
        fetch.assert_called_once()

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.fetch_public_resource')
    def test_unsupported_image_returns_no_thumbnail(self, fetch):
        fetch.side_effect = [
            (b'<meta property="og:image" content="/image.svg">', 'https://example.org/', 'text/html'),
            (None, 'https://example.org/image.svg', 'image/svg+xml'),
        ]
        self.assertIsNone(external_thumbnails.resolve_thumbnail('https://example.org/'))

    def test_invalid_unicode_and_overlong_url_are_rejected_before_cache_lookup(self):
        for url in ('https://example.org/\ud800', 'https://example.org/' + 'a' * 2048):
            with self.subTest(url=url):
                with self.assertRaises(external_thumbnails.ThumbnailResolutionError):
                    external_thumbnails.cached_thumbnail(url)

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.resolve_thumbnail')
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.RedisString')
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.RedisConnection')
    def test_caches_resolved_and_missing_thumbnails(self, connection, redis_string, resolve):
        cache = redis_string.return_value
        for result in ('data:image/png;base64,aW1hZ2U=', None):
            with self.subTest(result=result):
                cache.reset_mock()
                resolve.reset_mock()
                cache.get.side_effect = [None, json.dumps({'thumbnail': result})]
                resolve.return_value = result
                self.assertEqual(external_thumbnails.cached_thumbnail('https://example.org/'), result)
                self.assertEqual(external_thumbnails.cached_thumbnail('https://example.org/'), result)
                resolve.assert_called_once()
                self.assertEqual(cache.set.call_args.kwargs['time_to_live'], 86400)

    @patch('specifyweb.backend.attachment_gw.views.cached_thumbnail')
    @patch('specifyweb.backend.attachment_gw.views.check_table_permissions')
    def test_endpoint_checks_permission_and_returns_result(self, check_permission, resolve):
        request = RequestFactory().post(
            '/attachment_gw/external_thumbnail/',
            data=json.dumps({'url': 'https://example.org/'}),
            content_type='application/json',
        )
        request.user = SimpleNamespace(is_authenticated=True)
        request.specify_user = object()
        request.specify_collection = object()
        resolve.return_value = 'data:image/png;base64,aW1hZ2U='
        response = views.external_thumbnail(request)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            json.loads(response.content)['thumbnail'], resolve.return_value
        )
        check_permission.assert_called_once()

    @patch('specifyweb.backend.attachment_gw.views.cached_thumbnail')
    @patch('specifyweb.backend.attachment_gw.views.check_table_permissions')
    def test_endpoint_does_not_resolve_without_table_read_permission(self, check_permission, resolve):
        request = RequestFactory().post(
            '/attachment_gw/external_thumbnail/',
            data=json.dumps({'url': 'https://example.org/'}),
            content_type='application/json',
        )
        request.user = SimpleNamespace(is_authenticated=True)
        request.specify_user = object()
        request.specify_collection = object()
        check_permission.side_effect = PermissionDenied()
        with self.assertRaises(PermissionDenied):
            views.external_thumbnail(request)
        resolve.assert_not_called()

    @patch('specifyweb.backend.attachment_gw.views.cached_thumbnail')
    @patch('specifyweb.backend.attachment_gw.views.check_table_permissions')
    def test_endpoint_rejects_bad_json_and_reports_resolution_failure(self, check_permission, resolve):
        request = RequestFactory().post(
            '/attachment_gw/external_thumbnail/', data='[', content_type='application/json'
        )
        request.user = SimpleNamespace(is_authenticated=True)
        request.specify_user = object()
        request.specify_collection = object()
        self.assertEqual(views.external_thumbnail(request).status_code, 400)
        resolve.assert_not_called()

        request = RequestFactory().post(
            '/attachment_gw/external_thumbnail/',
            data=json.dumps({'url': 'https://example.org/'}),
            content_type='application/json',
        )
        request.user = SimpleNamespace(is_authenticated=True)
        request.specify_user = object()
        request.specify_collection = object()
        resolve.side_effect = external_thumbnails.ThumbnailResolutionError('failed')
        with self.assertLogs('specifyweb.backend.attachment_gw.views', level='WARNING'):
            self.assertEqual(views.external_thumbnail(request).status_code, 502)
