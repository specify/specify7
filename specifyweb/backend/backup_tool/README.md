# Upgrading backup storage

1. Apply the bundled nginx rules or equivalent restrictions on every web server sharing the depository. Keep those restrictions in place across upgrades and rollbacks. Confirm that neither SQL dumps nor compressed SQL archives can be served as static files.
2. Drain backup jobs and stop older workers before upgrading. Mount the same persistent `private-backups` directory beside `DEPOSITORY_DIR` for the application and workers. It must be outside the served directories, owned by the application user, and accessible only to that user (0700). Allow space to stage a full archive.
3. Start the upgraded application and workers for each database. Each instance imports only its own completed archive. Other databases on the volume must be upgraded separately. During a rolling deployment, the new download service cannot read backups for an instance still running the old application.
4. Check **Backup Database** with an authorized account. A raw SQL file means an older worker may still need both files. Specify leaves them alone regardless of age. If the worker has stopped permanently, move the abandoned raw file into private storage after confirming all writers have stopped. Recheck backups to retry migration. Files marked `.incomplete` are retained for investigation and are never offered for download.

Imported archives live under `private-backups/<database>.sql.gz.legacy/`. The worker writes its latest archive separately. Older task results identify imported files by completion time and size. If an old notification could refer to either store, its link returns 404. Use **Backup Database** for the latest complete archive. Keep the imported files for as long as their restore points are needed.

## Rollback and recovery

Rolling back the application does not reverse the file migration. The old backup interface cannot list migrated archives. Before rolling back, drain workers and save a verified copy of the required archive in restricted storage using the upgraded application. Preserve the private volume and the web server restrictions.

If the application has already been rolled back, use a maintenance instance of the upgraded application with the same database and private volume, or have an authorized operator recover the archive directly from the private volume. Verify the selected database, completion time, gzip integrity and SQL completion marker before using it. Keep recovered files outside web-served directories. Do not move archives back to the depository.
