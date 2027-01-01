from django.urls import path, re_path

from specifyweb.backend.series import views

urlpatterns = [
    # retrieve auto numbered fields
    re_path(r'^series_autonumber_range', views.series_autonumber_range),
    path('next_autonumber/', views.next_autonumber),
]
