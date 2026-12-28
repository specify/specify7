import base64
import hashlib
import http.client
import ipaddress
import json
import logging
import socket
import ssl
import subprocess
import sys
from collections.abc import Callable
from contextlib import contextmanager
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, urlunsplit
from uuid import uuid4

from redis.exceptions import RedisError

logger = logging.getLogger(__name__)

CACHE_SECONDS = 24 * 60 * 60
FAILURE_CACHE_SECONDS = 5 * 60
MAX_PAGE_BYTES = 512 * 1024
MAX_IMAGE_BYTES = 2 * 1024 * 1024
MAX_ICON_BYTES = 128 * 1024
MAX_REDIRECTS = 3
REQUEST_TIMEOUT = 5
RESOLUTION_TIMEOUT = 12
MAX_CONCURRENT_RESOLUTIONS = 2
RESOLUTION_SLOT_SECONDS = 2 * RESOLUTION_TIMEOUT + 5
IMAGE_TYPES = {'image/jpeg', 'image/png', 'image/gif', 'image/webp'}
ICON_TYPES = IMAGE_TYPES | {'image/x-icon', 'image/vnd.microsoft.icon'}


class ThumbnailResolutionError(Exception):
    pass


class ThumbnailConcurrencyUnavailable(Exception):
    pass


def public_target(url):
    try:
        parts = urlsplit(url)
        if (
            parts.scheme not in ('http', 'https')
            or not parts.hostname
            or parts.username is not None
            or parts.password is not None
            or len(url) > 2048
        ):
            raise ThumbnailResolutionError('Invalid external URL')
        host = parts.hostname.encode('idna').decode('ascii')
        port = parts.port
        if port is None:
            port = 443 if parts.scheme == 'https' else 80
        if port == 0:
            raise ThumbnailResolutionError('Invalid external URL port')
        addresses = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        # Preserve the resolver's address preference after checking every result.
        ips = [ipaddress.ip_address(address[4][0]) for address in addresses]
    except (ValueError, UnicodeError, OSError) as error:
        raise ThumbnailResolutionError('Unable to resolve external URL') from error

    if not ips or any(
        not ip.is_global or ip.is_multicast or ip.is_reserved
        or (ip.version == 6 and ip.ipv4_mapped is not None
            and not ip.ipv4_mapped.is_global)
        for ip in ips
    ):
        raise ThumbnailResolutionError('External URL is not publicly routable')
    return parts, host, port, str(ips[0])


class ThumbnailMetadata(HTMLParser):
    image_keys = ('og:image', 'og:image:url', 'og:image:secure_url',
                  'twitter:image', 'twitter:image:src', 'image_src')
    title_keys = ('og:title', 'twitter:title', 'title')
    description_keys = ('og:description', 'twitter:description', 'description')

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.fields = {}
        self.in_title = False
        self.finished = False

    def handle_data(self, data):
        if self.in_title and not self.finished:
            self.fields.setdefault('title', data)

    def handle_endtag(self, tag):
        if tag == 'title':
            self.in_title = False
        elif tag == 'head':
            self.finished = True

    def handle_starttag(self, tag, attrs):
        if self.finished:
            return
        attrs = {key: value.strip() for key, value in attrs if value}
        if tag == 'body':
            self.finished = True
        elif tag == 'title':
            self.in_title = True
        elif tag == 'meta' and attrs.get('content'):
            name = (attrs.get('property') or attrs.get('name', '')).lower()
            if name in self.image_keys + self.title_keys + self.description_keys:
                self.fields.setdefault(name, attrs['content'])
        elif tag == 'base' and attrs.get('href'):
            self.fields.setdefault('base', attrs['href'])
        elif tag == 'link' and attrs.get('href'):
            rel = attrs.get('rel', '').lower().split()
            if 'image_src' in rel:
                self.fields.setdefault('image_src', attrs['href'])
            if (attrs.get('type', '').lower() == 'image/svg+xml'
                    or attrs['href'].split('?')[0].lower().endswith('.svg')):
                return
            for kind in ('icon', 'apple-touch-icon', 'apple-touch-icon-precomposed'):
                if kind in rel:
                    self.fields.setdefault(kind, attrs['href'])

    def first(self, keys):
        return next((self.fields[name] for name in keys if self.fields.get(name)), None)


def fetch_public_resource(url, accepted_types, max_bytes, *, read_prefix=False, timeout=REQUEST_TIMEOUT):
    for _ in range(MAX_REDIRECTS + 1):
        parts, host, port, ip = public_target(url)
        connection = http.client.HTTPConnection(host, port, timeout=timeout)
        try:
            connection.sock = socket.create_connection((ip, port), timeout=timeout)
            if parts.scheme == 'https':
                context = ssl.create_default_context()
                context.minimum_version = ssl.TLSVersion.TLSv1_2
                connection.sock = context.wrap_socket(
                    connection.sock, server_hostname=host
                )
            path = urlunsplit(('', '', parts.path or '/', parts.query, ''))
            connection.request(
                'GET', path,
                headers={
                    'Accept': ', '.join(sorted(accepted_types)),
                    'Accept-Encoding': 'identity',
                    'User-Agent': 'Specify7/1.0 (media preview)',
                },
            )
            response = connection.getresponse()
            if response.status in (301, 302, 303, 307, 308):
                location = response.getheader('Location')
                if not location:
                    raise ThumbnailResolutionError('Redirect has no location')
                url = urljoin(url, location)
                continue
            if response.status != 200:
                raise ThumbnailResolutionError(f'External page returned HTTP {response.status}')
            content_type = response.getheader('Content-Type', '').split(';', 1)[0].strip().lower()
            if content_type not in accepted_types:
                return None, url, content_type
            if response.getheader('Content-Encoding', 'identity').lower() != 'identity':
                raise ThumbnailResolutionError('Unsupported external page encoding')
            body = response.read(max_bytes if read_prefix else max_bytes + 1)
            if len(body) > max_bytes:
                raise ThumbnailResolutionError('External resource is too large')
            return body, url, content_type
        except (OSError, ValueError, http.client.HTTPException) as error:
            raise ThumbnailResolutionError('Unable to fetch external resource') from error
        finally:
            connection.close()
    raise ThumbnailResolutionError('Too many external page redirects')


def preview_image(base, path, accepted_types, max_bytes):
    if not path:
        return None
    try:
        data, _, content_type = fetch_public_resource(
            urljoin(base, path), accepted_types, max_bytes, timeout=3
        )
    except (ValueError, ThumbnailResolutionError):
        # The page metadata is still useful when an optional asset is unavailable.
        return None
    if not data:
        return None
    encoded = base64.b64encode(data).decode('ascii')
    return f'data:{content_type};base64,{encoded}'


def resolve_thumbnail(url):
    # Large pages can still publish a complete preview in the HTML head.
    body, page_url, content_type = fetch_public_resource(
        url, {'text/html', 'application/xhtml+xml'}, MAX_PAGE_BYTES, read_prefix=True
    )
    preview = {'thumbnail': None}
    if body is None:
        kind = content_type.partition('/')[0]
        if kind in ('audio', 'video', 'model'):
            preview['mediaType'] = kind
        return preview
    # A preview describes the linked page. It does not determine the attachment's type.
    metadata = ThumbnailMetadata()
    metadata.feed(body.decode('utf-8', errors='replace'))
    for field, keys, limit in (
        ('title', metadata.title_keys, 200),
        ('description', metadata.description_keys, 320),
    ):
        value = ' '.join((metadata.first(keys) or '').split())
        if value:
            preview[field] = value if len(value) <= limit else value[:limit - 1].rstrip() + '…'
    try:
        base = urljoin(page_url, metadata.fields.get('base', ''))
    except ValueError:
        base = page_url
    preview['thumbnail'] = preview_image(
        base, metadata.first(metadata.image_keys), IMAGE_TYPES, MAX_IMAGE_BYTES
    )
    icon = metadata.first(('icon', 'apple-touch-icon', 'apple-touch-icon-precomposed'))
    favicon = preview_image(
        base if icon else page_url, icon or '/favicon.ico', ICON_TYPES, MAX_ICON_BYTES
    )
    if favicon:
        preview['favicon'] = favicon
    return preview


def resolve_thumbnail_bounded(url):
    try:
        result = subprocess.run(
            [sys.executable, '-m', 'specifyweb.backend.attachment_gw.external_thumbnails'],
            input=url, text=True, capture_output=True, timeout=RESOLUTION_TIMEOUT,
            check=True,
        )
        response = json.loads(result.stdout)
    except subprocess.TimeoutExpired as error:
        raise ThumbnailResolutionError('External thumbnail resolution timed out') from error
    except (OSError, subprocess.CalledProcessError, ValueError) as error:
        logger.warning('External thumbnail worker failed: %s', error)
        raise ThumbnailResolutionError('External thumbnail worker failed') from error
    if 'error' in response:
        raise ThumbnailResolutionError(response['error'])
    return response


@contextmanager
def thumbnail_resolution_slot():
    """Count expiring worker leases; tokens prevent stale releases removing new slots."""
    from specifyweb.backend.cache.redis.connect import RedisConnection, _format_key

    redis = None
    acquired = False
    token = uuid4().hex
    key = _format_key('external-thumbnail-resolutions')
    try:
        try:
            redis = RedisConnection(socket_timeout=1).connection
            acquired = bool(redis.eval(
                "local time = redis.call('TIME'); "
                "local now = time[1] * 1000 + math.floor(time[2] / 1000); "
                "redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now); "
                "if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[1]) then return 0 end; "
                "redis.call('ZADD', KEYS[1], now + tonumber(ARGV[2]), ARGV[3]); "
                "redis.call('PEXPIRE', KEYS[1], ARGV[2]); return 1",
                1, key, MAX_CONCURRENT_RESOLUTIONS, RESOLUTION_SLOT_SECONDS * 1000, token,
            ))
        except (ValueError, RedisError) as error:
            logger.warning('External thumbnail concurrency limit unavailable', exc_info=True)
            raise ThumbnailConcurrencyUnavailable() from error
        if not acquired:
            raise ThumbnailConcurrencyUnavailable()
        yield
    finally:
        if redis is not None:
            if acquired:
                try:
                    redis.zrem(key, token)
                except RedisError:
                    logger.warning('External thumbnail slot release failed', exc_info=True)
            redis.close()


def cached_thumbnail(url, before_resolve: Callable[[], None]):
    from specifyweb.backend.cache.redis.connect import RedisConnection, RedisString

    try:
        if len(url) > 2048:
            raise ThumbnailResolutionError('Invalid external URL')
        key = 'media-preview:v2:' + hashlib.sha256(url.encode()).hexdigest()
    except UnicodeEncodeError as error:
        raise ThumbnailResolutionError('Invalid external URL') from error
    try:
        cache = RedisString(RedisConnection(socket_timeout=1))
        cached = cache.get(key)
    except (ValueError, RedisError):
        logger.warning('External thumbnail cache read failed', exc_info=True)
        cache = None
        cached = None
    if cached is not None:
        result = json.loads(cached)
        if 'error' in result:
            raise ThumbnailResolutionError(result['error'])
        return result

    def cache_result(result, ttl):
        if cache is not None:
            try:
                cache.set(key, json.dumps(result), time_to_live=ttl)
            except RedisError:
                logger.warning('External thumbnail cache write failed', exc_info=True)

    with thumbnail_resolution_slot():
        before_resolve()
        try:
            preview = resolve_thumbnail_bounded(url)
        except ThumbnailResolutionError as error:
            cache_result({'error': str(error)}, FAILURE_CACHE_SECONDS)
            raise
        cache_result(preview, CACHE_SECONDS)
    return preview


if __name__ == '__main__':
    try:
        print(json.dumps(resolve_thumbnail(sys.stdin.read())))
    except ThumbnailResolutionError as error:
        print(json.dumps({'error': str(error)}))
