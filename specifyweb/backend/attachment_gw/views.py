import os
import hmac
import json
import logging
import time
from threading import Lock
from tempfile import mkdtemp
from os.path import splitext
from uuid import uuid4
from xml.etree import ElementTree
from datetime import datetime
from django.apps import apps
from stream_zip import ZIP_32, stream_zip
from stat import S_IFREG

import requests
from django.conf import settings
from django.http import HttpResponse, HttpResponseBadRequest, HttpResponseForbidden, \
    StreamingHttpResponse
from django.db import transaction
from django.db.models import Q
from django.utils.translation import gettext as _
from django.views.decorators.cache import cache_control, never_cache
from django.views.decorators.http import require_POST
from django.utils.text import get_valid_filename

from specifyweb.middleware.general import require_http_methods
from specifyweb.specify.views import login_maybe_required, openapi
from specifyweb.specify import models
from specifyweb.backend.permissions.permissions import enforce
from specifyweb.specify.api.filter_by_col import filter_by_collection
from specifyweb.specify.models_utils.models_by_table_id import get_model_by_table_id

from .dataset_views import dataset_view, datasets_view
logger = logging.getLogger(__name__)

server_urls = None
server_time_delta = None
initialization_lock = Lock()
next_initialization_attempt = 0
initialization_failures = 0
MAX_INITIALIZATION_RETRY_DELAY = 60

from .models import Spattachmentdataset


class AttachmentError(Exception):
    pass

def get_collection(request=None):
    """Return the collection name to pass to the asset server.

    The asset server has an anti-feature that allows it to save assets
    for different collections in different directories. The idea is
    unsound, however, because some assets may be attached to records
    which are shared by objects in different collections. For
    instance, Localities may have attachments, but the same Locality
    may be used by multiple collections. If we save a locality
    attachment into a directory associated with the currently logged
    in collection, it will be unavailable to other collections.

    For this reason it is recommend to store all assets for a database
    in the same directory. This can be accomplished for Sp6 by
    configuring the asset server to map all collections to the same
    folder. For Sp7 we often override the collection using the
    WEB_ATTACHMENT_COLLECTION setting to use the database name. This
    allows a single asset server to service multiple Sp7 instances.
    """

    if settings.WEB_ATTACHMENT_COLLECTION:
        # A specific collection name is defined in the settings.
        return settings.WEB_ATTACHMENT_COLLECTION

    if request is not None \
        and hasattr(settings, 'SEPARATE_WEB_ATTACHMENT_FOLDERS') \
        and settings.SEPARATE_WEB_ATTACHMENT_FOLDERS:
        # We use the client's logged in collection.
        # This will work OK for saving and retrieving assets
        # attached to records scoped to the collection level.
        return request.specify_collection.collectionname

    # If there's no request object to tell us which
    # collection the client is logged into, we can't
    # do any better than using the first collection
    # and hoping that all the assets are in the same
    # folder.
    from specifyweb.specify.models import Collection
    return Collection.objects.all()[0].collectionname

@openapi(schema={
    "get": {
        "responses": {
            "200": {
                "description": "Information required for interacting with the asset server.",
                "content": {"application/json": {"schema": {
                    'type': 'object',
                    'nullable': True,
                    'properties': {
                        'collection': {'type': 'string', 'description': 'The collection name to use.'},
                        'token_required_for_get': {'type': 'boolean', 'description': 'Whether a token is required for retrieving assets.'},
                    },
                    'additionalProperties': {'type': 'string', 'description': 'URL for accessing the asset server.'},
                    'required': ['collection', 'token_required_for_get']
                    }
                }}},
        }
    }
})
@login_maybe_required
@require_http_methods(['GET', 'HEAD'])
@cache_control(max_age=86400, private=True)
def get_settings(request):
    "Returns settings needed to access the asset server for this Specify instance."
    if server_urls is None:
        return HttpResponse("{}", content_type='application/json')

    data = {
        'collection': get_collection(request),
        'token_required_for_get': settings.WEB_ATTACHMENT_REQUIRES_KEY_FOR_GET
        }
    data.update(server_urls)
    return HttpResponse(json.dumps(data), content_type='application/json')

@openapi(schema={
    "get": {
        "parameters": [
            {'in': 'query', 'name': 'filename', 'required': True, 'schema': {'type': 'string', 'description': 'The attachmentlocation filename.'}}
        ],
        "responses": {
            "200": {
                "description": "Returns a token for accessing a file from the asset server. This is needed if the asset server is "
                + "configure to require a token for GET requests.",
                "content": {"text/plain": {"schema": {
                    'type': 'string',
                    'nullable': True,
                }}},
            }
        }
    }
})
@login_maybe_required
@require_http_methods(['GET', 'HEAD'])
def get_token(request):
    "Returns an asset server access token. Must be supplied 'filename' GET parameter."
    filename = request.GET['filename']
    token = generate_token(get_timestamp(), filename) if server_urls is not None else ""
    return HttpResponse(token, content_type='text/plain')

@openapi(schema={
    "post": {
        "parameters": [
            {'in': 'query', 'name': 'filename', 'required': True, 'schema': {'type': 'string', 'description': 'The name of the file to be uploaded.'}}
        ],
        "responses": {
            "200": {
                "description": "Returns the information needed to upload the files to the asset server.",
                "content": {"application/json": {"schema": {
                    'type': 'object',
                    'nullable': True,
                    'properties': {
                        'attachmentlocation': {'type': 'string', 'description': 'The filename to use for uploading to the asset server.'},
                        'token': {'type': 'string', 'description': 'The token allows the asset server to accept the request.'},
                    },
                    'required': ['attachmentlocation', 'token']
                    }
                }}},
        }
    }
})
@login_maybe_required
@require_http_methods(['POST', 'HEAD'])
def get_upload_params(request):
    "Returns information for uploading a file with GET parameter 'filename' to the asset server."
    filenames = json.loads(request.body)['filenames']
    data = list(map(make_attachment_location_token, filenames))
    return HttpResponse(json.dumps(data), content_type='application/json')

def make_attachment_location_token(filename):
    attch_loc = make_attachment_filename(filename)
    return {
        'attachmentLocation': attch_loc,
        'token': generate_token(get_timestamp(), attch_loc),
    }

def make_attachment_filename(filename):
    uuid = str(uuid4())
    name, extension = splitext(filename)
    return uuid + extension

def delete_attachment_file(attch_loc):
    data = {
        'filename': attch_loc,
        # Here we have no reference to the client's logged collection,
        # if any.  Even if we did there would be no guarantee the
        # asset was originally saved in that collection. The best we
        # can do is hope all the assets are going to the same
        # directory. Another option would be just to disable deletion
        # and use some sort of asynchronous garbage collection.
        'coll': get_collection(),
        'token': generate_token(get_timestamp(), attch_loc)
        }
    r = requests.post(server_urls["delete"], data=data)
    update_time_delta(r)
    if r.status_code not in (200, 404):
        # TODO: make back-end return localization keys that are resolved on the
        #   front-end
        raise AttachmentError(_("Deletion failed: %(reason)s") % {'reason': r.text})

def generate_token(timestamp, filename):
    """Generate the auth token for the given filename and timestamp. """
    msg = str(timestamp).encode() + filename.encode()
    mac = hmac.new(settings.WEB_ATTACHMENT_KEY.encode(), msg, 'md5')
    return ':'.join((mac.hexdigest(), str(timestamp)))

def get_timestamp():
    """Return an integer timestamp with one second resolution for
    the current moment.
    """
    return int(time.time()) + server_time_delta

def update_time_delta(response):
    try:
        timestamp = response.headers['X-Timestamp']
    except KeyError:
        return
    global server_time_delta
    server_time_delta = int(timestamp) - int(time.time())

def init():
    global server_urls

    if settings.WEB_ATTACHMENT_URL in (None, ''):
        logger.info('Asset server is not configured')
        return

    try:
        r = requests.get(settings.WEB_ATTACHMENT_URL, timeout=settings.WEB_ATTACHMENT_TIMEOUT)
        if r.status_code != 200:
            logger.error('Failed fetching asset server configuration')
            return

        update_time_delta(r)

        try:
            urls_xml = ElementTree.fromstring(r.text)
        except ElementTree.ParseError:
            logger.error('Failed parsing the response')
            return

        try:
            urls = {url.attrib['type']: url.text
                    for url in urls_xml.findall('url')}
            required_url_types = (
                'delete',
                'getmetadata',
                'read',
                'testkey',
                'write',
            )
            if any(not urls.get(url_type) for url_type in required_url_types):
                raise AttachmentError('Incomplete asset server configuration.')
            test_key(urls)
            server_urls = urls
        except (AttachmentError, requests.RequestException, KeyError) as error:
            logger.error('Invalid asset server configuration: %s', str(error))
            server_urls = None
    except requests.RequestException as error:
        logger.error('Failed to connect to asset server: %s', str(error))
        server_urls = None

def retry_initialization():
    """Attempt a bounded, backoff-limited asset server initialization."""
    global initialization_failures, next_initialization_attempt

    now = time.monotonic()
    if now < next_initialization_attempt or not initialization_lock.acquire(blocking=False):
        return False

    try:
        if server_urls is not None:
            return True
        if now < next_initialization_attempt:
            return False

        init()
        if server_urls is not None:
            initialization_failures = 0
            next_initialization_attempt = 0
            return True

        initialization_failures += 1
        next_initialization_attempt = time.monotonic() + min(
            2 ** initialization_failures,
            MAX_INITIALIZATION_RETRY_DELAY,
        )
        return False
    finally:
        initialization_lock.release()

def test_key(urls=None):
    random = str(uuid4())
    token = generate_token(get_timestamp(), random)
    r = requests.get((urls or server_urls)["testkey"],
                     params={'random': random, 'token': token},
                     timeout=settings.WEB_ATTACHMENT_TIMEOUT)

    if r.status_code == 200:
        return
    elif r.status_code == 403:
        raise AttachmentError("Bad attachment key.")
    else:
        raise AttachmentError("Attachment key test failed.")

@login_maybe_required
@require_http_methods(['GET', 'HEAD'])
@never_cache
def health(request):
    if server_urls is None:
        if settings.WEB_ATTACHMENT_URL in (None, ''):
            return HttpResponse(status=404)
        if not retry_initialization():
            return HttpResponse(status=503)

    try:
        test_key()
    except (AttachmentError, requests.RequestException) as error:
        logger.error('Health check failed: %s', str(error))
        return HttpResponse(status=503)

    return HttpResponse(status=204)

@openapi(schema={
    "get": {
        "parameters": [
            {'in': 'query', 'name': 'filename', 'required': True,
             'schema': {'type': 'string',
                        'description': 'The name of the file to be uploaded.'}},
            {'in': 'query', 'name': 'coll', 'required': True,
             'schema': {'type': 'string',
                        'description': 'Collection Name'}},
            {'in': 'query', 'name': 'coll', 'required': True,
             'schema': {'type': 'string',
                        'description': 'Attachment Type. For now, it\'s always "O"'}},
            {'in': 'query', 'name': 'token', 'required': False,
             'schema': {'type': 'string',
                        'description': 'Access Token'}},
            {'in': 'query', 'name': 'filename', 'required': False,
             'schema': {'type': 'string',
                        'description': 'File Name'}},
            {'in': 'query', 'name': 'downloadname', 'required': False,
             'schema': {'type': 'string',
                        'description': 'Download file name'}},
        ],
        "responses": {
            "200": {
                "description": "Proxy asset server requests. This is needed to allow downloading files",
                "content": {"application/octet-stream": {"schema": {
                    'type': 'string',
                    'format': 'binary',
                }}}},
        }
    }
})
@login_maybe_required
@require_http_methods(['GET', 'HEAD'])
def proxy(request):
    """
    Proxy asset server requests. This is needed to allow downloading files
    (browsers don't allow <a download> for cross-origin urls)
    """
    if server_urls is None:
        return HttpResponseBadRequest({'error':'Asset server is not configured'}, content_type='application/json')
    response = requests.get(server_urls['read'] + '?' + request.META['QUERY_STRING'])
    return StreamingHttpResponse(
        (chunk for chunk in response.iter_content(512 * 1024)),
        content_type=response.headers['Content-Type'])

@openapi(schema={
    "post": {
        "requestBody": {
            "required": True,
            "content": {
                "application/json": {
                    "schema": {
                        "type": "object",
                        "properties": {
                            "attachmentlocations": {
                                "type": "array",
                                "items": {"type": "string"},
                                "description": "URL locations of the attachments to download",
                            },
                            "origfilenames": {
                                "type": "array",
                                "items": {"type": "string"},
                                "description": "Original attachment filenames of the attachments to be downloaded",
                            },
                            "recordsetid": {
                                "type": "integer",
                                "description": "Optional. Will download all attachments in the recordset. Using this will ignore all other properties.",
                            },
                        },
                        "anyOf": [
                            {"required": ["attachmentlocations", "origfilenames"]},
                            {"required": ["recordsetid"]}
                        ],
                    }
                }
            }
        },
        "responses": {
            "200": {
                "description": "A zip file containing all requested attachments.",
                "content": {
                    "application/octet-stream": {
                        "schema": {
                            "type": "string",
                            "format": "binary",
                        }
                    }
                },
            },
        }
    }
})
@require_POST
@login_maybe_required
@never_cache
def download_all(request):
    """
    Download all attachments from a list of attachment locations and put them into a zip file.
    """
    try:
        r = json.load(request)
    except ValueError as e:
        return HttpResponseBadRequest(e)

    if not isinstance(r, dict):
        return HttpResponseBadRequest('Expected an object')

    collection = request.specify_collection
    user = request.specify_user
    enforce(collection, user, ['/table/attachment'], 'read')
    visible = filter_by_collection(models.Attachment.objects.all(), collection)
    recordset_id = r.get('recordsetid')
    if recordset_id is not None:
        if not isinstance(recordset_id, int) or isinstance(recordset_id, bool):
            return HttpResponseBadRequest('Invalid record set ID')
        enforce(collection, user, ['/table/recordset'], 'read')
        recordset = models.Recordset.objects.filter(
            pk=recordset_id, collectionmemberid=collection.id, specifyuser=user,
        ).first()
        if recordset is None:
            return HttpResponseForbidden()

        try:
            table = get_model_by_table_id(recordset.dbtableid)
        except ValueError:
            return HttpResponseBadRequest('Unknown record set table')
        name = table._meta.model_name
        enforce(collection, user, [f'/table/{name}'], 'read')
        try:
            join_table = apps.get_model(table._meta.app_label, name + 'attachment')
        except LookupError:
            return HttpResponseBadRequest('This table does not support attachments')

        # Scope both sides of the join, even when the record set itself is visible.
        items = recordset.recordsetitems.values('recordid')
        if table in (models.Conservdescription, models.Treatmentevent):
            # These records can belong directly to a division without a collection object.
            records = table.objects.filter(
                Q(collectionobject__collection=collection)
                | Q(collectionobject__isnull=True, division=collection.discipline.division)
            )
        else:
            records = filter_by_collection(table.objects.all(), collection, strict=False)

        # Check every link in the same query, before sending any part of the ZIP.
        links = join_table.objects.filter(**{f'{name}_id__in': items}).values_list(
            Q(**{f'{name}__in': records}, attachment__in=visible),
            'attachment__attachmentlocation', 'attachment__origfilename',
        )
        attachment_locations = []
        orig_filenames = []
        for allowed, location, original in links:
            if not allowed:
                return HttpResponseForbidden()
            if location:
                attachment_locations.append(location)
                orig_filenames.append(os.path.basename(original or location))
    else:
        attachment_locations = r.get('attachmentlocations')
        orig_filenames = r.get('origfilenames')
        if not all(
            isinstance(values, list) and all(isinstance(v, str) for v in values)
            for values in (attachment_locations, orig_filenames)
        ):
            return HttpResponseBadRequest('Expected attachment locations and filenames')
        allowed = visible.filter(attachmentlocation__in=attachment_locations).values_list(
            'attachmentlocation', flat=True
        )
        if set(attachment_locations).difference(allowed):
            return HttpResponseForbidden()

    filename = 'attachments_%s.zip' % datetime.now().isoformat()

    response = StreamingHttpResponse(
        stream_attachment_zip(attachment_locations, orig_filenames, get_collection(request)),
        content_type='application/octet-stream')
    response['Content-Disposition'] = f'attachment; filename="{filename}"'
    return response

def stream_attachment_zip(attachment_locations, orig_filenames, collection):
    "Streams attachment zip file to the frontend as its being created"
    session = requests.Session()
    filename_appearances = {}
    def file_iterator():
        modified_at = datetime.now()
        mode = S_IFREG | 0o600 # default file permissions
        for i, attachment_location in enumerate(attachment_locations):
            data = {
                'filename': attachment_location,
                'coll': collection,
                'type': 'O',
                'token': generate_token(get_timestamp(), attachment_location)
            }
            response = session.get(server_urls['read'], params=data, stream=True)
            if response.status_code == 200:
                download_filename = get_valid_filename(orig_filenames[i] if i < len(orig_filenames) else attachment_location)
                filename_appearances[download_filename] = filename_appearances.get(download_filename, 0) + 1
                if filename_appearances[download_filename] > 1:
                    # De-duplicate filename
                    name, extension = os.path.splitext(download_filename)
                    download_filename = f'{name}_{filename_appearances[download_filename]-1}{extension}'
                def data_iterator():
                    for chunk in response.iter_content(512 * 1024):
                        yield chunk
                yield (download_filename, modified_at, mode, ZIP_32, data_iterator())
    return stream_zip(file_iterator())

@transaction.atomic()
@login_maybe_required
@require_http_methods(['GET', 'POST', 'HEAD'])
def datasets(request):
    return datasets_view(request)

@transaction.atomic()
@login_maybe_required
@require_http_methods(['GET', 'PUT', 'DELETE', 'HEAD'])
@Spattachmentdataset.validate_dataset_request(raise_404=False, lock_object=True)
def dataset(request, ds: Spattachmentdataset):
    return dataset_view(request, ds)


init()

