import hashlib
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import ANY, Mock, call, patch
from uuid import uuid4

from django.core.exceptions import PermissionDenied
from django.test import RequestFactory, SimpleTestCase, override_settings
from redis.exceptions import RedisError

from specifyweb.backend.cache.redis.connect import RedisConnection, _format_key
from specifyweb.specify import models

from . import external_thumbnails, views


PAGE_PREVIEW = {
    'thumbnail': 'data:image/png;base64,aW1hZ2U=',
    'title': 'Plants & fungi',
    'description': 'Specimens from the collection.',
    'favicon': 'data:image/png;base64,aWNvbg==',
}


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

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.preview_image')
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.http.client.HTTPConnection')
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.socket.create_connection')
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.socket.getaddrinfo')
    def test_large_html_only_reads_bounded_prefix(
        self, getaddrinfo, create_connection, connection_class, preview_image
    ):
        getaddrinfo.return_value = addresses('8.8.8.8', '2001:4860:4860::8888')
        response = Mock(status=200)
        response.getheader.side_effect = lambda name, default=None: {
            'Content-Type': 'text/html',
        }.get(name, default)
        body = (
            b'<title>Botany</title><meta name="description" content="  Rare   plants  ">'
            b'<link rel="icon" type="image/svg+xml" href="skip.svg">'
            b'<link rel="alternate icon" href="site.png">'
            b'</head><body><meta property="og:title" content="Not the title">'
            + b'x' * external_thumbnails.MAX_PAGE_BYTES
        )
        response.read.side_effect = lambda size: body[:size]
        connection_class.return_value.getresponse.return_value = response
        preview_image.return_value = None
        result = external_thumbnails.resolve_thumbnail('http://example.org/page')
        self.assertEqual(result, {
            'thumbnail': None, 'title': 'Botany', 'description': 'Rare plants',
        })
        response.read.assert_called_once_with(external_thumbnails.MAX_PAGE_BYTES)
        create_connection.assert_called_once_with(('8.8.8.8', 80), timeout=5)
        self.assertEqual(preview_image.call_args.args[1], 'site.png')

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.http.client.HTTPConnection')
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.socket.create_connection')
    @patch('specifyweb.backend.attachment_gw.external_thumbnails.socket.getaddrinfo')
    def test_limits_redirects_and_image_size(self, getaddrinfo, create_connection, connection_class):
        getaddrinfo.return_value = addresses('8.8.8.8')
        response = Mock(status=302)
        response.getheader.return_value = '/next'
        connection_class.return_value.getresponse.return_value = response
        with self.assertRaisesMessage(external_thumbnails.ThumbnailResolutionError, 'Too many'):
            external_thumbnails.fetch_public_resource(
                'http://example.org/', {'text/html'}, 100
            )
        self.assertEqual(create_connection.call_count, external_thumbnails.MAX_REDIRECTS + 1)

        response.status = 200
        response.getheader.side_effect = lambda name, default=None: {
            'Content-Type': 'image/png',
        }.get(name, default)
        response.read.return_value = b'x' * (external_thumbnails.MAX_IMAGE_BYTES + 1)
        with self.assertRaisesMessage(external_thumbnails.ThumbnailResolutionError, 'too large'):
            external_thumbnails.fetch_public_resource(
                'http://example.org/image', external_thumbnails.IMAGE_TYPES,
                external_thumbnails.MAX_IMAGE_BYTES,
            )

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.fetch_public_resource')
    def test_resolves_metadata_thumbnail_relative_to_final_page(self, fetch):
        image = 'https://example.org/image.png'
        icon = 'https://example.org/records/icon.png'
        responses = {
            'https://example.org/start': (
                b'<title>Site name</title>'
                b'<meta property="og:title" content="Plants &amp; fungi">'
                b'<meta property="og:description" content="Specimens from the collection.">'
                b'<meta name="twitter:image" content="/twitter.png">'
                b'<meta property="og:image" content="../image.png">'
                b'<link rel="icon" href="icon.png">',
                'https://example.org/records/123', 'text/html',
            ),
            image: (b'image', image, 'image/png'),
            icon: (b'icon', icon, 'image/png'),
        }
        fetch.side_effect = lambda url, *args, **kwargs: responses[url]
        result = external_thumbnails.resolve_thumbnail('https://example.org/start')
        self.assertEqual(result, PAGE_PREVIEW)

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.fetch_public_resource')
    def test_resolves_twitter_image_and_favicon_against_html_base(self, fetch):
        page = 'https://example.org/records/123'
        image = 'https://example.org/assets/preview.png'
        icon = 'https://example.org/assets/icon.png'
        responses = {
            page: (
                b'<base href="../assets/">'
                b'<meta name="twitter:image" content="preview.png">'
                b'<link rel="shortcut icon" href="icon.png">',
                page, 'text/html',
            ),
            image: (b'image', image, 'image/png'),
            icon: (b'icon', icon, 'image/png'),
        }
        fetch.side_effect = lambda url, *args, **kwargs: responses[url]
        result = external_thumbnails.resolve_thumbnail(page)
        self.assertEqual(result['thumbnail'], PAGE_PREVIEW['thumbnail'])
        self.assertEqual(result['favicon'], PAGE_PREVIEW['favicon'])

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.fetch_public_resource')
    def test_preserves_page_text_when_assets_fail(self, fetch):
        page = 'https://example.org/records/123'

        def fetch_resource(url, *args, **kwargs):
            if url == page:
                return (
                    b'<title>Plants &amp; fungi</title>'
                    b'<meta name="description" content="Specimens from the collection.">'
                    b'<meta property="og:image" content="/missing.jpg">',
                    page, 'text/html',
                )
            raise external_thumbnails.ThumbnailResolutionError('Resource unavailable')

        fetch.side_effect = fetch_resource
        self.assertEqual(external_thumbnails.resolve_thumbnail(page), {
            'thumbnail': None,
            'title': PAGE_PREVIEW['title'],
            'description': PAGE_PREVIEW['description'],
        })
        self.assertIn('https://example.org/missing.jpg', [c.args[0] for c in fetch.call_args_list])

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.fetch_public_resource')
    def test_non_html_does_not_trigger_asset_requests(self, fetch):
        url = 'https://example.org/document.pdf'
        fetch.return_value = (None, url, 'application/pdf')
        self.assertEqual(external_thumbnails.resolve_thumbnail(url), {'thumbnail': None})
        fetch.assert_called_once()

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.fetch_public_resource')
    def test_preview_does_not_require_a_declared_media_type(self, fetch):
        page = 'https://example.org/media/42'
        for card in (
            b'',
            b'<meta property="og:type" content="website">',
            b'<meta property="og:type" content="article">',
            b'<meta name="twitter:card" content="summary_large_image">',
        ):
            with self.subTest(card=card):
                fetch.side_effect = [
                    (
                        card + b'<title>Specimen 42</title>'
                        b'<meta name="description" content="Dorsal view">'
                        b'<meta property="og:image" content="/preview.jpg">',
                        page, 'text/html',
                    ),
                    (b'image', 'https://example.org/preview.jpg', 'image/jpeg'),
                    (b'icon', 'https://example.org/favicon.ico', 'image/x-icon'),
                ]
                self.assertEqual(external_thumbnails.resolve_thumbnail(page), {
                    'title': 'Specimen 42',
                    'description': 'Dorsal view',
                    'thumbnail': 'data:image/jpeg;base64,aW1hZ2U=',
                    'favicon': 'data:image/x-icon;base64,aWNvbg==',
                })

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.fetch_public_resource')
    def test_missing_metadata_returns_no_thumbnail(self, fetch):
        fetch.side_effect = [
            (b'<html></html>', 'https://example.org/records/123', 'text/html'),
            external_thumbnails.ThumbnailResolutionError('No favicon'),
        ]
        self.assertEqual(external_thumbnails.resolve_thumbnail('https://example.org/'), {'thumbnail': None})
        self.assertEqual(fetch.call_args_list[1].args[0], 'https://example.org/favicon.ico')

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.fetch_public_resource')
    def test_recognizes_direct_media_without_file_extensions(self, fetch):
        url = 'https://example.org/media/123'
        for mime, kind in (('audio/wav', 'audio'), ('video/mp4', 'video'), ('model/gltf-binary', 'model')):
            with self.subTest(mime=mime):
                fetch.reset_mock()
                fetch.return_value = (None, url, mime)
                self.assertEqual(external_thumbnails.resolve_thumbnail(url), {
                    'thumbnail': None, 'mediaType': kind,
                })
                fetch.assert_called_once()

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.fetch_public_resource')
    def test_unsupported_image_returns_no_thumbnail(self, fetch):
        page = 'https://example.org/'
        image = 'https://example.org/image.svg'
        icon = 'https://example.org/favicon.ico'
        responses = {
            page: (b'<meta property="og:image" content="/image.svg">', page, 'text/html'),
            image: (None, image, 'image/svg+xml'),
            icon: (b'icon', icon, 'image/x-icon'),
        }
        fetch.side_effect = lambda url, *args, **kwargs: responses[url]
        self.assertEqual(external_thumbnails.resolve_thumbnail(page), {
            'thumbnail': None,
            'favicon': 'data:image/x-icon;base64,aWNvbg==',
        })

    def test_invalid_unicode_and_overlong_url_are_rejected_before_cache_lookup(self):
        for url in ('https://example.org/\ud800', 'https://example.org/' + 'a' * 2048):
            with self.subTest(url=url):
                with self.assertRaises(external_thumbnails.ThumbnailResolutionError):
                    external_thumbnails.cached_thumbnail(url, Mock())

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.resolve_thumbnail_bounded')
    @patch('specifyweb.backend.cache.redis.connect.RedisString')
    @patch('specifyweb.backend.cache.redis.connect.RedisConnection')
    def test_caches_resolved_and_missing_thumbnails(self, connection, redis_string, resolve):
        cache = redis_string.return_value
        for result in (PAGE_PREVIEW, {'thumbnail': None}):
            with self.subTest(result=result):
                cache.reset_mock()
                resolve.reset_mock()
                before_resolve = Mock()
                cache.get.side_effect = [None, json.dumps(result)]
                resolve.return_value = result
                self.assertEqual(external_thumbnails.cached_thumbnail('https://example.org/', before_resolve), result)
                self.assertEqual(external_thumbnails.cached_thumbnail('https://example.org/', before_resolve), result)
                before_resolve.assert_called_once_with()
                resolve.assert_called_once()
                self.assertEqual(cache.set.call_args.kwargs['time_to_live'], 86400)

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.resolve_thumbnail_bounded')
    def test_caches_resolution_failures_briefly(self, resolve):
        url = 'https://example.org/'
        resolve.side_effect = external_thumbnails.ThumbnailResolutionError('fetch failed')
        before_resolve = Mock()
        with override_settings(DATABASE_NAME=f'thumbnail-test-{uuid4().hex}'):
            redis = RedisConnection(socket_timeout=1).connection
            key = _format_key('media-preview:v2:' + hashlib.sha256(url.encode()).hexdigest())
            try:
                for _ in range(2):
                    with self.assertRaisesMessage(
                        external_thumbnails.ThumbnailResolutionError, 'fetch failed'
                    ):
                        external_thumbnails.cached_thumbnail(url, before_resolve)
                before_resolve.assert_called_once_with()
                resolve.assert_called_once_with(url)
                self.assertEqual(json.loads(redis.get(key)), {'error': 'fetch failed'})
                self.assertGreater(redis.ttl(key), 0)
                self.assertLessEqual(redis.ttl(key), external_thumbnails.FAILURE_CACHE_SECONDS)
                self.assertEqual(external_thumbnails.FAILURE_CACHE_SECONDS, 300)
                self.assertEqual(redis.zcard(_format_key('external-thumbnail-resolutions')), 0)
            finally:
                redis.delete(key)
                redis.close()

    def test_concurrency_slots_enforce_limit_and_release_safely(self):
        with override_settings(DATABASE_NAME=f'thumbnail-test-{uuid4().hex}'):
            redis = RedisConnection(socket_timeout=1).connection
            key = _format_key('external-thumbnail-resolutions')
            try:
                first = external_thumbnails.thumbnail_resolution_slot()
                first.__enter__()
                try:
                    first_token = redis.zrange(key, 0, -1)[0]
                    with external_thumbnails.thumbnail_resolution_slot():
                        self.assertEqual(redis.zcard(key), 2)
                        self.assertGreaterEqual(
                            redis.ttl(key), external_thumbnails.RESOLUTION_TIMEOUT
                        )
                        with self.assertRaises(external_thumbnails.ThumbnailConcurrencyUnavailable):
                            with external_thumbnails.thumbnail_resolution_slot():
                                self.fail('Exceeded concurrency limit')

                        redis.zadd(key, {first_token: 0})
                        with external_thumbnails.thumbnail_resolution_slot():
                            first.__exit__(None, None, None)
                            first = None
                            self.assertEqual(redis.zcard(key), 2)
                    self.assertEqual(redis.zcard(key), 0)
                finally:
                    if first is not None:
                        first.__exit__(None, None, None)

                def fail_inside_slot():
                    with external_thumbnails.thumbnail_resolution_slot():
                        raise RuntimeError('failed')

                self.assertRaisesMessage(RuntimeError, 'failed', fail_inside_slot)
                self.assertEqual(redis.zcard(key), 0)
            finally:
                redis.delete(key)
                redis.close()

    @patch('specifyweb.backend.cache.redis.connect.RedisConnection')
    def test_concurrency_failure_does_not_run_resolution(self, connection):
        connection.return_value.connection.eval.side_effect = RedisError('unavailable')
        with self.assertLogs('specifyweb.backend.attachment_gw.external_thumbnails', level='WARNING'):
            with self.assertRaises(external_thumbnails.ThumbnailConcurrencyUnavailable):
                with external_thumbnails.thumbnail_resolution_slot():
                    self.fail('Acquired a slot without Redis')
        connection.return_value.connection.close.assert_called_once()

    def test_deadline_kills_and_reaps_worker(self):
        run = subprocess.run
        with tempfile.TemporaryDirectory() as directory:
            pid_path = Path(directory) / 'pid'

            def slow_worker(_command, **kwargs):
                kwargs['timeout'] = 0.5
                return run(
                    [sys.executable, '-c',
                     'import os, pathlib, sys, time; ' +
                     'pathlib.Path(sys.argv[1]).write_text(str(os.getpid())); ' +
                     'time.sleep(30)', str(pid_path)],
                    **kwargs,
                )

            started = time.monotonic()
            with patch.object(external_thumbnails.subprocess, 'run', side_effect=slow_worker):
                with self.assertRaisesMessage(
                    external_thumbnails.ThumbnailResolutionError, 'timed out'
                ):
                    external_thumbnails.resolve_thumbnail_bounded('https://example.org/')
            self.assertLess(time.monotonic() - started, 5)
            pid = int(pid_path.read_text())
            with self.assertRaises(ProcessLookupError):
                os.kill(pid, 0)

    def test_real_worker_rejects_private_address(self):
        with self.assertRaises(external_thumbnails.ThumbnailResolutionError):
            external_thumbnails.resolve_thumbnail_bounded('http://127.0.0.1/')

    def test_deadline_stops_a_slow_stream(self):
        stopped = threading.Event()
        started_stream = threading.Event()

        class SlowResponse(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.send_header('Content-Type', 'text/html')
                self.end_headers()
                started_stream.set()
                try:
                    while not stopped.wait(0.05):
                        self.wfile.write(b'x')
                        self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError):
                    return

            def log_message(self, *_args):
                pass

        server = ThreadingHTTPServer(('127.0.0.1', 0), SlowResponse)
        thread = threading.Thread(target=server.serve_forever)
        thread.start()
        run = subprocess.run
        try:
            def slow_fetch(_command, **kwargs):
                kwargs['timeout'] = 1
                script = (
                    'import sys; from urllib.parse import urlsplit; '
                    'from specifyweb.backend.attachment_gw import external_thumbnails as m; '
                    'm.public_target = lambda u: (urlsplit(u), "localhost", '
                    f'{server.server_port}, "127.0.0.1"); '
                    'm.resolve_thumbnail(sys.stdin.read())'
                )
                return run([sys.executable, '-c', script], **kwargs)

            started = time.monotonic()
            with patch.object(external_thumbnails.subprocess, 'run', side_effect=slow_fetch):
                with self.assertRaisesMessage(
                    external_thumbnails.ThumbnailResolutionError, 'timed out'
                ):
                    external_thumbnails.resolve_thumbnail_bounded('http://example.org/')
            self.assertTrue(started_stream.is_set())
            self.assertLess(time.monotonic() - started, 5)
        finally:
            stopped.set()
            server.shutdown()
            server.server_close()
            thread.join()

    @patch('specifyweb.backend.attachment_gw.views.RedisConnection')
    def test_rate_limit_is_shared_and_expires(self, redis_class):
        redis = redis_class.return_value.connection
        redis.eval.side_effect = [1, views.THUMBNAIL_REQUESTS_PER_MINUTE + 1]
        self.assertTrue(views.allow_thumbnail_request(123))
        self.assertFalse(views.allow_thumbnail_request(123))
        self.assertIn("EXPIRE", redis.eval.call_args.args[0])
        self.assertIn('external-thumbnail-rate:123', redis.eval.call_args.args[2])

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.resolve_thumbnail_bounded')
    @patch('specifyweb.backend.cache.redis.connect.RedisString')
    @patch('specifyweb.backend.cache.redis.connect.RedisConnection')
    @patch('specifyweb.backend.attachment_gw.views.allow_thumbnail_request', return_value=False)
    @patch('specifyweb.backend.attachment_gw.views.check_table_permissions')
    def test_endpoint_cache_hits_do_not_consume_rate_limit(
        self, check_permission, allow, connection, redis_string, resolve
    ):
        request = RequestFactory().post(
            '/attachment_gw/external_thumbnail/',
            data=json.dumps({'url': 'https://example.org/'}),
            content_type='application/json',
        )
        request.user = SimpleNamespace(is_authenticated=True)
        request.specify_user = SimpleNamespace(id=1)
        request.specify_collection = object()
        for preview in (PAGE_PREVIEW, {'thumbnail': None}):
            with self.subTest(preview=preview):
                redis_string.return_value.get.return_value = json.dumps(preview)
                response = views.external_thumbnail(request)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(json.loads(response.content), preview)
        allow.assert_not_called()
        resolve.assert_not_called()

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.resolve_thumbnail_bounded')
    @patch('specifyweb.backend.cache.redis.connect.RedisString')
    @patch('specifyweb.backend.cache.redis.connect.RedisConnection')
    @patch('specifyweb.backend.attachment_gw.views.allow_thumbnail_request')
    @patch('specifyweb.backend.attachment_gw.views.check_table_permissions')
    def test_endpoint_cached_failure_and_full_capacity(
        self, check_permission, allow, connection, redis_string, resolve
    ):
        request = RequestFactory().post(
            '/attachment_gw/external_thumbnail/',
            data=json.dumps({'url': 'https://example.org/'}),
            content_type='application/json',
        )
        request.user = SimpleNamespace(is_authenticated=True)
        request.specify_user = SimpleNamespace(id=1)
        request.specify_collection = object()
        cache = redis_string.return_value
        cache.get.return_value = json.dumps({'error': 'fetch failed'})
        with self.assertLogs('specifyweb.backend.attachment_gw.views', level='WARNING'):
            self.assertEqual(views.external_thumbnail(request).status_code, 502)
        cache.get.return_value = None
        connection.return_value.connection.eval.return_value = 0
        self.assertEqual(views.external_thumbnail(request).status_code, 503)
        allow.assert_not_called()
        resolve.assert_not_called()
        cache.set.assert_not_called()

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.resolve_thumbnail_bounded')
    @patch('specifyweb.backend.cache.redis.connect.RedisString')
    @patch('specifyweb.backend.cache.redis.connect.RedisConnection')
    @patch('specifyweb.backend.attachment_gw.views.allow_thumbnail_request', return_value=True)
    @patch('specifyweb.backend.attachment_gw.views.check_table_permissions')
    def test_endpoint_rate_limits_cache_misses_before_resolution(
        self, check_permission, allow, connection, redis_string, resolve
    ):
        request = RequestFactory().post(
            '/attachment_gw/external_thumbnail/',
            data=json.dumps({'url': 'https://example.org/'}),
            content_type='application/json',
        )
        request.user = SimpleNamespace(is_authenticated=True)
        request.specify_user = SimpleNamespace(id=1)
        request.specify_collection = object()
        cache = redis_string.return_value
        cache.get.return_value = None
        resolve.return_value = PAGE_PREVIEW
        calls = Mock()
        calls.attach_mock(cache.get, 'cache_get')
        calls.attach_mock(allow, 'allow')
        calls.attach_mock(resolve, 'resolve')
        calls.attach_mock(cache.set, 'cache_set')

        response = views.external_thumbnail(request)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(json.loads(response.content), resolve.return_value)
        self.assertEqual(calls.mock_calls, [
            call.cache_get(ANY),
            call.allow(1),
            call.resolve('https://example.org/'),
            call.cache_set(ANY, json.dumps(resolve.return_value), time_to_live=86400),
        ])

    @patch('specifyweb.backend.attachment_gw.views.allow_thumbnail_request', return_value=True)
    @patch('specifyweb.backend.attachment_gw.views.cached_thumbnail')
    @patch('specifyweb.backend.attachment_gw.views.check_table_permissions')
    def test_endpoint_checks_permission_and_returns_result(self, check_permission, resolve, allow):
        request = RequestFactory().post(
            '/attachment_gw/external_thumbnail/',
            data=json.dumps({'url': 'https://example.org/'}),
            content_type='application/json',
        )
        request.user = SimpleNamespace(is_authenticated=True)
        request.specify_user = SimpleNamespace(id=1)
        request.specify_collection = object()
        resolve.return_value = PAGE_PREVIEW
        response = views.external_thumbnail(request)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(json.loads(response.content), resolve.return_value)
        check_permission.assert_called_once_with(
            request.specify_collection, request.specify_user, models.Attachment, 'read'
        )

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

    @patch('specifyweb.backend.attachment_gw.views.allow_thumbnail_request', return_value=True)
    @patch('specifyweb.backend.attachment_gw.views.cached_thumbnail')
    @patch('specifyweb.backend.attachment_gw.views.check_table_permissions')
    def test_endpoint_rejects_bad_json_and_reports_resolution_failure(self, check_permission, resolve, allow):
        request = RequestFactory().post(
            '/attachment_gw/external_thumbnail/', data='[', content_type='application/json'
        )
        request.user = SimpleNamespace(is_authenticated=True)
        request.specify_user = SimpleNamespace(id=1)
        request.specify_collection = object()
        self.assertEqual(views.external_thumbnail(request).status_code, 400)
        resolve.assert_not_called()

        request = RequestFactory().post(
            '/attachment_gw/external_thumbnail/',
            data=json.dumps({'url': 'https://example.org/'}),
            content_type='application/json',
        )
        request.user = SimpleNamespace(is_authenticated=True)
        request.specify_user = SimpleNamespace(id=1)
        request.specify_collection = object()
        resolve.side_effect = external_thumbnails.ThumbnailResolutionError('failed')
        with self.assertLogs('specifyweb.backend.attachment_gw.views', level='WARNING'):
            self.assertEqual(views.external_thumbnail(request).status_code, 502)

    @patch('specifyweb.backend.attachment_gw.external_thumbnails.resolve_thumbnail_bounded')
    @patch('specifyweb.backend.cache.redis.connect.RedisString')
    @patch('specifyweb.backend.cache.redis.connect.RedisConnection')
    @patch('specifyweb.backend.attachment_gw.views.allow_thumbnail_request', return_value=False)
    @patch('specifyweb.backend.attachment_gw.views.check_table_permissions')
    def test_endpoint_rate_limit_prevents_resolution(
        self, check_permission, allow, connection, redis_string, resolve
    ):
        request = RequestFactory().post(
            '/attachment_gw/external_thumbnail/',
            data=json.dumps({'url': 'https://example.org/'}),
            content_type='application/json',
        )
        request.user = SimpleNamespace(is_authenticated=True)
        request.specify_user = SimpleNamespace(id=1)
        request.specify_collection = object()
        redis_string.return_value.get.return_value = None
        self.assertEqual(views.external_thumbnail(request).status_code, 429)
        allow.assert_called_once_with(1)
        resolve.assert_not_called()
        redis_string.return_value.set.assert_not_called()
        connection.return_value.connection.zrem.assert_called_once()

        allow.side_effect = RedisError('unavailable')
        with self.assertLogs('specifyweb.backend.attachment_gw.views', level='WARNING'):
            self.assertEqual(views.external_thumbnail(request).status_code, 503)
        resolve.assert_not_called()
        redis_string.return_value.set.assert_not_called()

        redis_string.return_value.get.side_effect = RedisError('cache unavailable')
        allow.side_effect = ValueError('rate limit unavailable')
        with self.assertLogs('specifyweb.backend.attachment_gw', level='WARNING'):
            self.assertEqual(views.external_thumbnail(request).status_code, 503)
        resolve.assert_not_called()
