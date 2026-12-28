from django.core.validators import URLValidator

validate_resource_url = URLValidator(schemes=['http', 'https'])
