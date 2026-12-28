# Attachments

Use **Link Media** to associate a record with an image, sound recording, video,
or 3D model hosted elsewhere. Enter the address of the file or its dedicated
media page in **Media URL**. A model viewer or a recording's repository page
qualifies. Use the appropriate record relationships for publications, social
posts, other specimens, or general websites.

Uploading files requires a configured asset server. Linked media works
independently of the asset server. The attachment form adds `https://` to bare
addresses when you leave the field or link the media. Explicit `http://` links
keep their protocol. Clear any unsubmitted URL before selecting or dropping a
file.

## Previews

Images appear directly in the gallery and viewer. For supported videos, the
browser loads a still frame for the gallery and the paused player. This can
request part of the video from its host. The gallery falls back to a file icon
if the browser cannot decode the video.

For links that the browser cannot display directly, Specify checks the response
type. The viewer offers playback controls for direct audio and video and **Open
Media** to use the host's viewer, including for 3D models.

For linked pages, Specify reads the first 512 KiB of HTML for a title,
description, thumbnail, and favicon. It uses Open Graph, Twitter Card, and
standard HTML metadata even when the host omits the media type. The server does
not run page scripts. It caches previews for 24 hours. Preview images never
replace the saved media URL or change what gets exported.

The server needs public access to resolve a preview. Requests have a 12-second
deadline and a per-user rate limit. The toolbar still lets you open or copy the
link when a preview is unavailable.

## Queries and exports

Queries and exports prefer a nonblank **Media URL** over a managed-file URL.
Exports also resolve mapped attachment locations and attachment relationships,
including Darwin Core `dwc:associatedMedia`. When the Asset Server is
unavailable or requires temporary read tokens, managed-file URLs are left blank
and a warning is shown. Querying the attachment location directly still returns
the stored filename. The Asset Server must advertise a read URL reachable by the
people or services using the export. Filters, sorting and Batch Edit use the
stored `Attachment.resourceURL` value.

For a list of media URLs in a query, select **Associated Media** as the
formatter for an attachments relationship. The stored format name remains
`Attachment URLs` for compatibility. Existing query aggregators keep their
configured format. When exported, an attachment relationship aggregation uses
URLs and its configured separator. In a Darwin Core core mapping, an unfiltered
attachment URL field mapped to `associatedMedia` is aggregated automatically.
Filtered fields retain row-based behavior and may produce duplicate core
identifiers if multiple attachments match.

Review the selected attachments before publishing. A media page can identify an
item in `dwc:associatedMedia`. For an Audiovisual Core `ac:accessURI` mapping,
check that the URL provides access to a representation of the media. Preview
availability is independent of what gets exported.

## Validation

WorkBench and attachment saves validate the HTTP(S) URL syntax without
contacting the host. The person linking or importing the media determines
whether the URL identifies a media item. Optional URL cells may be left blank.
An attachment cannot have both a media URL and a managed file location.
