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
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, urlunsplit

from redis.exceptions import RedisError

logger = logging.getLogger(__name__)

CACHE_SECONDS = 24 * 60 * 60
MAX_PAGE_BYTES = 512 * 1024
MAX_IMAGE_BYTES = 2 * 1024 * 1024
MAX_REDIRECTS = 3
REQUEST_TIMEOUT = 5
RESOLUTION_TIMEOUT = 12
IMAGE_TYPES = {'image/jpeg', 'image/png', 'image/gif', 'image/webp'}


class ThumbnailResolutionError(Exception):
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
        ips = {ipaddress.ip_address(address[4][0]) for address in addresses}
    except (ValueError, UnicodeError, OSError) as error:
        raise ThumbnailResolutionError('Unable to resolve external URL') from error

    if not ips or any(
        not ip.is_global or ip.is_multicast or ip.is_reserved
        or (ip.version == 6 and ip.ipv4_mapped is not None
            and not ip.ipv4_mapped.is_global)
        for ip in ips
    ):
        raise ThumbnailResolutionError('External URL is not publicly routable')
    return parts, host, port, str(next(iter(ips)))


class ThumbnailMetadata(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.images = {}

    def handle_starttag(self, tag, attrs):
        attrs = {key.lower(): value for key, value in attrs}
        if tag.lower() == 'meta':
            name = (attrs.get('property') or attrs.get('name') or '').lower()
            if name in ('og:image', 'og:image:url', 'twitter:image', 'twitter:image:src'):
                self.images.setdefault(name, attrs.get('content'))

    def image(self):
        return next(
            (self.images[name] for name in (
                'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src'
            ) if self.images.get(name)),
            None,
        )


def fetch_public_resource(url, accepted_types, max_bytes):
    for _ in range(MAX_REDIRECTS + 1):
        parts, host, port, ip = public_target(url)
        connection = http.client.HTTPConnection(host, port, timeout=REQUEST_TIMEOUT)
        try:
            connection.sock = socket.create_connection((ip, port), timeout=REQUEST_TIMEOUT)
            if parts.scheme == 'https':
                connection.sock = ssl.create_default_context().wrap_socket(
                    connection.sock, server_hostname=host
                )
            path = urlunsplit(('', '', parts.path or '/', parts.query, ''))
            connection.request(
                'GET', path,
                headers={'Accept': ', '.join(sorted(accepted_types)), 'Accept-Encoding': 'identity'},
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
            body = response.read(max_bytes + 1)
            if len(body) > max_bytes:
                raise ThumbnailResolutionError('External resource is too large')
            return body, url, content_type
        except (OSError, ValueError, http.client.HTTPException) as error:
            raise ThumbnailResolutionError('Unable to fetch external resource') from error
        finally:
            connection.close()
    raise ThumbnailResolutionError('Too many external page redirects')


def resolve_thumbnail(url):
    body, page_url, _ = fetch_public_resource(
        url, {'text/html', 'application/xhtml+xml'}, MAX_PAGE_BYTES
    )
    if body is None:
        return None
    metadata = ThumbnailMetadata()
    metadata.feed(body.decode('utf-8', errors='replace'))
    image = metadata.image()
    if not image:
        return None
    try:
        image_url = urljoin(page_url, image.strip())
    except ValueError as error:
        raise ThumbnailResolutionError('Invalid thumbnail URL') from error
    image_data, _, content_type = fetch_public_resource(
        image_url, IMAGE_TYPES, MAX_IMAGE_BYTES
    )
    if image_data is None:
        return None
    encoded = base64.b64encode(image_data).decode('ascii')
    return f'data:{content_type};base64,{encoded}'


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
    return response['thumbnail']


def cached_thumbnail(url, before_resolve: Callable[[], None]):
    from specifyweb.backend.cache.redis.connect import RedisConnection, RedisString

    try:
        if len(url) > 2048:
            raise ThumbnailResolutionError('Invalid external URL')
        key = 'external-thumbnail:' + hashlib.sha256(url.encode()).hexdigest()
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
        return json.loads(cached)['thumbnail']

    before_resolve()
    thumbnail = resolve_thumbnail_bounded(url)
    if cache is not None:
        try:
            cache.set(key, json.dumps({'thumbnail': thumbnail}), time_to_live=CACHE_SECONDS)
        except RedisError:
            logger.warning('External thumbnail cache write failed', exc_info=True)
    return thumbnail


if __name__ == '__main__':
    try:
        print(json.dumps({'thumbnail': resolve_thumbnail(sys.stdin.read())}))
    except ThumbnailResolutionError as error:
        print(json.dumps({'error': str(error)}))
