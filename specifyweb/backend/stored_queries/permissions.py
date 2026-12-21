from specifyweb.backend.permissions.permissions import PermissionTarget, PermissionTargetAction


class QueryBuilderPt(PermissionTarget):
    resource = "/querybuilder/query"
    execute = PermissionTargetAction()
    share = PermissionTargetAction()
    export_csv = PermissionTargetAction()
    export_kml = PermissionTargetAction()
    export_to_web_portal = PermissionTargetAction()
    create_recordset = PermissionTargetAction()
