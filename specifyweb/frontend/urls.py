"""
Just provide a URL that serves the HTML container for the front end
"""

from django.urls import re_path

from . import views

urlpatterns = [
    re_path(r'^overlay/force-update-feed/?$', views.institution_admin_tool),
    re_path(r'^overlay/make-dwca/?$', views.institution_admin_tool),
    re_path(r'^(?:overlay/)?resources/app-resource/(?P<id>[^/]+)(?:/.*)?$', views.publishing_resource_editor),
    re_path(r'^appresources/(?P<id>[^/]+)/?$', views.publishing_resource_editor),
    re_path(r'', views.specify),
]
