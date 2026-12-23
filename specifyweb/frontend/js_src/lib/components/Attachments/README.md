# Attachments

Uploaded file attachments require the asset server to be configured. External
HTTP(S) resource URLs can be attached to records and opened without an asset
server.

External images appear directly in the gallery and viewer. For web pages,
Specify looks for a title, description, favicon, and image in the first 512 KiB
of HTML. It reads Open Graph, Twitter Card, and standard HTML metadata without
running page scripts. These previews are cached for 24 hours and never change
the saved attachment fields.

The page and its assets must be publicly reachable by the Specify server.
Missing images leave the page text available in the viewer and a file-type icon
in the gallery. Preview requests have a 12-second deadline and a per-user rate
limit. The toolbar still lets you open or copy the link if a site blocks
previews or Redis is unavailable.

Queries and exports prefer a nonblank external resource URL over a managed-file
URL. Exports also resolve mapped attachment locations and attachment
relationships, including Darwin Core `associatedMedia`. When the Asset Server is
unavailable or requires temporary read tokens, managed-file URLs are left blank
and a warning is shown. Querying the attachment location directly still returns
the stored filename. The Asset Server must advertise a read URL reachable by the
people or services using the export. Filters and sorting on Resource URL use the
stored external URL, and Batch Edit uses the stored value rather than the
derived URL.

For a list of URLs in a query, select **Attachment URLs** as the formatter for
an attachments relationship. Existing query aggregators keep their configured
format. Exports of directly selected attachment relationship aggregations use
URLs and their configured separator. In a Darwin Core core mapping, an
unfiltered attachment URL field mapped to `associatedMedia` is aggregated
automatically. Filtered fields retain row-based behavior and may produce
duplicate core identifiers if multiple attachments match.

The attachment form adds `https://` to bare addresses such as `example.org` when
you leave the field or add the link. Explicit `http://` links keep their
protocol. Clear any unsubmitted URL before selecting or dropping a file.

WorkBench validates mapped `Attachment.resourceURL` values during validation and
upload. Non-empty values must be valid HTTP(S) URLs; optional URL cells may be
left blank. Attachment saves, including API saves, also reject invalid external
URLs. An attachment cannot have both a resource URL and a managed file location;
saves and WorkBench imports reject that combination.
