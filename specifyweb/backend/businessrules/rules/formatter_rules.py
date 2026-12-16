from xml.etree import ElementTree

from specifyweb.backend.businessrules.orm_signal_handler import orm_signal_handler
from specifyweb.specify.utils.uiformatters import FormatMismatch, read_formatter, validate_formats


@orm_signal_handler('pre_save', 'Spappresourcedata')
def check_formatter_definitions(resource):
    data = resource.data
    if not data:
        return
    if isinstance(data, str):
        data = data.encode('utf-8')
    if b'<alternative' not in bytes(data):
        return
    if getattr(resource.spappresource, 'name', None) != 'UIFormatters':
        return
    for node in ElementTree.fromstring(data).iter('format'):
        if node.find('alternative') is not None:
            if (node.findtext('external') or '').strip().split('.')[-1] == 'CatalogNumberStringUIFieldFormatter':
                raise FormatMismatch("Unrestricted catalog numbers cannot have alternative formats",
                                     value='', formatter=node.get('name', ''))
            formatter = read_formatter(node)
            if formatter is not None:
                validate_formats(formatter)
