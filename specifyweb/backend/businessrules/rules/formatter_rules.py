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
    if getattr(resource.spappresource, 'name', None) != 'UIFormatters':
        return
    try:
        root = ElementTree.fromstring(data)
    except (ElementTree.ParseError, LookupError) as exc:
        raise FormatMismatch("Invalid UIFormatters XML", value='', formatter='') from exc
    for node in root.iter('format'):
        if node.find('alternative') is not None:
            if (node.findtext('external') or '').strip().split('.')[-1] == 'CatalogNumberStringUIFieldFormatter':
                raise FormatMismatch("Unrestricted catalog numbers cannot have alternative formats",
                                     value='', formatter=node.get('name', ''))
            try:
                formatter = read_formatter(node)
                if formatter is not None:
                    validate_formats(formatter)
            except FormatMismatch:
                raise
            except (KeyError, ValueError, TypeError, AttributeError) as exc:
                raise FormatMismatch("Invalid field definition", value='', formatter=node.get('name', '')) from exc
