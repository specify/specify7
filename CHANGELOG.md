# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [7.12.2](https://github.com/specify/specify7/compare/v7.12.1.2...v7.12.2) (29 October 2026)

### Added

* All-new Data Views tool for viewing records in any table ([#8251](https://github.com/specify/specify7/pull/8251), [#8475](https://github.com/specify/specify7/pull/8475) – *Requested by Commonwealth Scientific and Industrial Research Organisation and many others*)
* Improved Schema Config interface ([#8427](https://github.com/specify/specify7/pull/8427) – *Requested by many members*)
* Schema Config import tool ([#8452](https://github.com/specify/specify7/pull/8452) – *Commonwealth Scientific and Industrial Research Organisation, University of Michigan, Fisheries and Oceans Canada, Canadian Forest Service, University of Kansas, and many others*)
* Choose Taxon or Preferred Taxon for searches ([#7837](https://github.com/specify/specify7/pull/7837) – *Requested by Canadian Food Inspection Agency, University of Kansas, Museu de Ciències Naturals de Barcelona, Royal Botanic Garden Edinburgh, and California Academy of Sciences*)
* Display synonym counts in the Taxon Tree ([#8437](https://github.com/specify/specify7/pull/8437) – *Requested by Museu de Ciències Naturals de Barcelona, Royal Botanic Garden Edinburgh, and Muséum d'histoire naturelle Geneva*)
* Agent relationship prefixes in Query Builder ([#8586](https://github.com/specify/specify7/pull/8586) – *Requested by Muséum d'histoire naturelle Geneva and others*)
* Add support for text before and after, and static values, in table formats ([#8552](https://github.com/specify/specify7/pull/8552) – *Requested by Muséum d'histoire naturelle Geneva, University of Kansas, Commonwealth Scientific and Industrial Research Organisation, The Ohio State University Museum of Biological Diversity, and many others*)


### Fixed
* Preserve Agent Type when merging agents without auto-populate ([#7828](https://github.com/specify/specify7/pull/7828))
* Handle empty system information during setup ([#8415](https://github.com/specify/specify7/pull/8415))
* Prevent the Attachments page from crashing when the asset server is unavailable ([#8421](https://github.com/specify/specify7/pull/8421))
* Add a custom delete operation for the parent field in `TaxonTreeDefItem` ([#8375](https://github.com/specify/specify7/pull/8375))
* Pull existing locality values from WorkBench datasets ([#8374](https://github.com/specify/specify7/pull/8374))
* Preserve WorkBench business rule payloads so validation errors are clearer ([#8048](https://github.com/specify/specify7/pull/8048))
* Update attachments in Batch Edit instead of cloning the record ([#8400](https://github.com/specify/specify7/pull/8400))
* Reopen rollback status after a conflict response ([#8373](https://github.com/specify/specify7/pull/8373))
* Correctly audit tree deletions and merges ([#8456](https://github.com/specify/specify7/pull/8456) – *Reported by Commonwealth Scientific and Industrial Research Organisation*)
* Stabilize GeoMap Leaflet map data ([#8548](https://github.com/specify/specify7/pull/8548))
* Skip missing tree ranks in queries ([#8510](https://github.com/specify/specify7/pull/8510))
* Treat a missing picklist as unassigned in WorkBench ([#8591](https://github.com/specify/specify7/pull/8591) – *Reported by Museo Cantonale di Storia Naturale, Naturhistorisches Museum Basel, and Museum für Naturkunde Berlin*)
* Keep autocomplete suggestions usable in form tables ([#8592](https://github.com/specify/specify7/pull/8592))
* Avoid assigning a Collection Object Type that is already in use in the collection ([#8594](https://github.com/specify/specify7/pull/8594))
* Resolve duplicate picklist titles by using the first match in WorkBench ([#8585](https://github.com/specify/specify7/pull/8585))
* Scope 'Entire Table' pick lists can now be disabled ([#8538](https://github.com/specify/specify7/pull/8538))

### Internal
* Embedded the [Francois One](https://fonts.google.com/specimen/Francois+One?preview.script=Latn) font, used for table icons, to improve performance ([#8601](https://github.com/specify/specify7/pull/8601))
* Upgraded the back end from Django 4.2 to Django 5.2 LTS ([#8052](https://github.com/specify/specify7/pull/8052)); updated Django requirements ([#8468](https://github.com/specify/specify7/pull/8468))
* Updated Node.js ([#8417](https://github.com/specify/specify7/pull/8417))
* Added Dependabot rules ([#8436](https://github.com/specify/specify7/pull/8436))
* Updated project dependencies ([#8357](https://github.com/specify/specify7/pull/8357), [#8398](https://github.com/specify/specify7/pull/8398), [#8412](https://github.com/specify/specify7/pull/8412), [#8445](https://github.com/specify/specify7/pull/8445), [#8459](https://github.com/specify/specify7/pull/8459), [#8461](https://github.com/specify/specify7/pull/8461), [#8463](https://github.com/specify/specify7/pull/8463), [#8466](https://github.com/specify/specify7/pull/8466), [#8476](https://github.com/specify/specify7/pull/8476), [#8478](https://github.com/specify/specify7/pull/8478), [#8480](https://github.com/specify/specify7/pull/8480), [#8482](https://github.com/specify/specify7/pull/8482), [#8483](https://github.com/specify/specify7/pull/8483), [#8486](https://github.com/specify/specify7/pull/8486), [#8506](https://github.com/specify/specify7/pull/8506), [#8519](https://github.com/specify/specify7/pull/8519), [#8525](https://github.com/specify/specify7/pull/8525), [#8527](https://github.com/specify/specify7/pull/8527), [#8533](https://github.com/specify/specify7/pull/8533), [#8537](https://github.com/specify/specify7/pull/8537))
* Added automated tests for resources, accessions, gifts, borrowing, record sets, collection events, deaccessions, Batch Edit, loans, Security and Accounts, and disposals ([#8489](https://github.com/specify/specify7/pull/8489), [#8464](https://github.com/specify/specify7/pull/8464), [#8502](https://github.com/specify/specify7/pull/8502), [#8493](https://github.com/specify/specify7/pull/8493), [#8528](https://github.com/specify/specify7/pull/8528), [#8532](https://github.com/specify/specify7/pull/8532), [#8553](https://github.com/specify/specify7/pull/8553), [#8556](https://github.com/specify/specify7/pull/8556), [#8540](https://github.com/specify/specify7/pull/8540), [#8581](https://github.com/specify/specify7/pull/8581), [#8500](https://github.com/specify/specify7/pull/8500), [#8589](https://github.com/specify/specify7/pull/8589), [#8578](https://github.com/specify/specify7/pull/8578), [#8608](https://github.com/specify/specify7/pull/8608), [#8576](https://github.com/specify/specify7/pull/8576), [#8575](https://github.com/specify/specify7/pull/8575))

### Dependency Updates

| Dependency | Update | PR |
|----|----|----|
| Django | Upgraded from 4.2 to 5.2 LTS; requirements updated | [#8052](https://github.com/specify/specify7/pull/8052), [#8468](https://github.com/specify/specify7/pull/8468) |
| Node.js | Updated Node.js | [#8417](https://github.com/specify/specify7/pull/8417) |
| `undici` | 7.25.0 → 7.29.0 | [#8357](https://github.com/specify/specify7/pull/8357) |
| `fast-uri` | 3.1.0 → 3.1.5 | [#8398](https://github.com/specify/specify7/pull/8398) |
| `postcss` | 8.5.10 → 8.5.26 | [#8412](https://github.com/specify/specify7/pull/8412) |
| `pytest` | 7.2.1 → 9.0.3 | [#8459](https://github.com/specify/specify7/pull/8459) |
| YAML | Updated | [#8466](https://github.com/specify/specify7/pull/8466) |
| React Router | 6.30.3 → 6.30.5; `react-router-dom` also updated | [#8461](https://github.com/specify/specify7/pull/8461), [#8486](https://github.com/specify/specify7/pull/8486) |
| `dompurify` | Updated to 3.4.14 | [#8463](https://github.com/specify/specify7/pull/8463) |
| `ws` | Updated | [#8359](https://github.com/specify/specify7/pull/8359) |
| `brace-expansion` | Updated; a second version bump is listed separately | [#8476](https://github.com/specify/specify7/pull/8476), [#8482](https://github.com/specify/specify7/pull/8482) |
| `requests` | 2.32.4 → 2.33.0 | [#8478](https://github.com/specify/specify7/pull/8478) |
| jQuery and `@types/jquery` | Updated | [#8480](https://github.com/specify/specify7/pull/8480) |
| `webpack` | 5.106.2 → 5.110.3 | [#8445](https://github.com/specify/specify7/pull/8445) |
| `browserslist` | 4.28.2 → 4.28.9 | [#8483](https://github.com/specify/specify7/pull/8483) |
| `@babel/core` | Updated | [#8533](https://github.com/specify/specify7/pull/8533) |
| `csv-parse` | 5.6.0 → 7.0.2 | [#8506](https://github.com/specify/specify7/pull/8506) |
| `uuid` | Updated | [#8527](https://github.com/specify/specify7/pull/8527) |
| `baseline-browser-mapping` | Updated | [#8525](https://github.com/specify/specify7/pull/8525) |
| `postcss-selector-parser` | Updated | [#8537](https://github.com/specify/specify7/pull/8537) |
| `decode-uri-component` | Updated | [#8519](https://github.com/specify/specify7/pull/8519) |
| `esbuild` and `tsx` | Updated | [#8361](https://github.com/specify/specify7/pull/8361) |


## [7.12.1](https://github.com/specify/specify7/compare/v7.12.0.7...v7.12.1) (28 August 2026)

### Added

-   The Bulk Attachment Uploader supports a new **"match by mapping file"** option for attachment uploads ([#8311](https://github.com/specify/specify7/pull/8311) - *Requested by University of Michigan, University of Kansas, Queensland Herbarium, Muséum d'histoire naturelle Geneva, The University of Texas at Austin, and many others*)
-   All-new **Batch Identify** tool, enabling users to create and assign a new Determination to a batch of Collection Objects at once ([#7769](https://github.com/specify/specify7/pull/7769) - *Requested by University of Kansas and many others* )
-   New visual editor for configuring **Express Search** ([#7976](https://github.com/specify/specify7/pull/7976))
-   The Query Builder now has dramatically **improved row density** and added **column resizing** ([#7908](https://github.com/specify/specify7/pull/7908))
-   Query Builder can now search on **taxon synonyms** ([#5137](https://github.com/specify/specify7/pull/5137))
-   **Catalog number ranges** are now supported when using the "In" filter in Query Builder ([#7814](https://github.com/specify/specify7/pull/7814))
-   **Export to Web Portal** has been added to the Query Builder ([#7994](https://github.com/specify/specify7/pull/7994))
-   **Attachments can now be added to an existing rows** in WorkBench data sets with attachments ([#7068](https://github.com/specify/specify7/pull/7068))
-   Major **WorkBench** & **Batch Edit** user interface improvements ([#8165](https://github.com/specify/specify7/pull/8165))
	- "Upload Plan" has been renamed "Mapping"
	- Validation and Upload dialogs now show a breakdown of the record counts
	- The "Import/Export Mapping" dialog now properly validates the JSON file defining the mapping. It disallows invalid JSON.
	- Added a new button to "Choose Existing Mapping" when creating a new data set from scratch.
	- Warns before clearing mappings to prevent accidental loss of progress.
	- Added helper texts to various places to provide better guidance on WorkBench-specific terminology and features.
	- Added a link to the documentation on the Speciforum.
	- Fixed an issue with table icon appearance in Firefox.
-   A new **biostratigraphy filter** has been added to the Chronostratigraphy tree ([#8257](https://github.com/specify/specify7/pull/8257))
-   A **Close button** has been added to App Resources ([#8137](https://github.com/specify/specify7/pull/8137))
-   WorkBench supports a **new "Pick first" disambiguation option** to arbitrarily choose a record to match to ([#8054](https://github.com/specify/specify7/pull/8054))
-   **HEIC/HEIF thumbnail support** for attachments ([#8247](https://github.com/specify/specify7/pull/8247))
-   New command-line tool to sync schema configuration ([#7689](https://github.com/specify/specify7/pull/7689))
-   A notification will now be shown while a new collection is being created using System Config ([#7827](https://github.com/specify/specify7/pull/7827))
-   Support for Norwegian Bokmål and Croatian in the interface ([#7958](https://github.com/specify/specify7/pull/7958), [#7819](https://github.com/specify/specify7/pull/7819))
-   The "Show Interactions" button in Preparations now shows **all interactions** associated with the preparation, not just loans and gifts ([#6110](https://github.com/specify/specify7/pull/6110))
-   The Chronostratigraphy tree is now **sorted by period instead of name**, and **displays date ranges** ([#8254](https://github.com/specify/specify7/pull/8254))


### Changed
-   Merging tree nodes has been made substantially faster across all trees ([#8031](https://github.com/specify/specify7/pull/8031))
-   New disciplines can now be deleted once they have no users or collections attached ([#7812](https://github.com/specify/specify7/pull/7812))
-   Added better schema field descriptions throughout the app ([#8075](https://github.com/specify/specify7/pull/8075))
-   Attachment ordering now uses an explicit ordinal value ([#8017](https://github.com/specify/specify7/pull/8017) - *Reported by Natural History Museum of Denmark*)
-   Data model list is now sorted alphabetically ([#8139](https://github.com/specify/specify7/pull/8139))
-   Boolean form fields now correctly respect a `false` default value ([#7930](https://github.com/specify/specify7/pull/7930) - *Requested by Muséum d'histoire naturelle Geneva and California Academy of Sciences*)
-   The WorkBench now preserves the mapped `createdByAgent` value ([#7931](https://github.com/specify/specify7/pull/7931) - *Requested by California Academy of Sciences, Commonwealth Scientific and Industrial Research Organisation, and others*)
-   Updated the About dialog to add new members and update license mention to GLPv3 ([#8279](https://github.com/specify/specify7/pull/8279))

### Fixed
-   Fixed query field order not being preserved during Batch Edit ([#8023](https://github.com/specify/specify7/pull/8023) - *Reported by Cornell University Insect Collection, University of Michigan, University of Kansas, and many others*)
-   Custom view definitions for Attachment are now respected ([#7811](https://github.com/specify/specify7/pull/7811) - *Reported by Natural History Museum of Denmark, University of Kansas, Queensland Herbarium, and Muséum d'histoire naturelle Geneva*)
-   Fixed resolved loans incorrectly blocking preparation count updates ([#7829](https://github.com/specify/specify7/pull/7829) - *Reported by South African Institute for Aquatic Biodiversity, Florida Fish and Wildlife, and Virginia Institute of Marine Science*)
-   Fixed an issue where WorkBench and Batch Edit checks transfer permissions for both types of data sets  ([#7834](https://github.com/specify/specify7/pull/7834) - *Reported by Royal Botanic Garden Edinburgh*)
-   Fixed a crash that could occur when checking WorkBench attachment columns ([#7420](https://github.com/specify/specify7/pull/7420))
-   Fixed the "Preparation count cannot be negative" warning appearing repeatedly ([#7595](https://github.com/specify/specify7/pull/7595))
-   Removed duplicate "no preparation" warning ([#7902](https://github.com/specify/specify7/pull/7902))
-   Fixed the error message shown when deleting tree ranks that still have associated nodes ([#5029](https://github.com/specify/specify7/pull/5029))
-   Fixed an issue where setting an agent across collections in different divisions caused issues in Security & Accounts ([#7802](https://github.com/specify/specify7/pull/7802) - *Reported by Natural History Museum of Denmark*)
-   Fixed the Chronostratigraphy tree name not appearing correctly in new disciplines ([#7824](https://github.com/specify/specify7/pull/7824))
-   Fixed formatted fields to trim leading zeros while preserving decimal digits ([#7809](https://github.com/specify/specify7/pull/7809))
-   Removed a non-functional "Add" button from `SpAppResource`'s collection preferences ([#7684](https://github.com/specify/specify7/pull/7684))
-   Bad requests to Specify Network are now handled gracefully instead of erroring ([#7951](https://github.com/specify/specify7/pull/7951))
-   Fixed an issue that caused invalid results to appear when using express search ([#7911](https://github.com/specify/specify7/pull/7911) - *Reported by Pioneer Trails Regional Museum and The Ohio State University Museum of Biological Diversity)
-   Fixed autocomplete fields requiring a double click due to a blur/mousedown race condition ([#8011](https://github.com/specify/specify7/pull/8011))
-   Removed the limit on the number of record sets shown in the search dialog ([#7916](https://github.com/specify/specify7/pull/7916))
-   Fixed leading zeros being suppressed in Collection Object Catalog Numbers during data entry ([#8027](https://github.com/specify/specify7/pull/8027))
-   Fixed Query Builder crashes on Projects relationship queries ([#8087](https://github.com/specify/specify7/pull/8087))
-   Fixed miscellaneous console errors on the Collection Object form page ([#7907](https://github.com/specify/specify7/pull/7907))
-   Fixed WorkBench export using the wrong file extension for the selected delimiter ([#8051](https://github.com/specify/specify7/pull/8051))
-   Fixed `latitude2` not converting to `lat2text` in the WorkBench ([#8100](https://github.com/specify/specify7/pull/8100))
-   Fixed deleting attachments via the API alone ([#8073](https://github.com/specify/specify7/pull/8073))
-   Corrected "meta data" to "metadata" as one word ([#8135](https://github.com/specify/specify7/pull/8135))
-   Fixed the WorkBench column header sort toggle ([#8123](https://github.com/specify/specify7/pull/8123))
-   Fixed Query Builder CSV exports not respecting the applied sort order ([#8168](https://github.com/specify/specify7/pull/8168))
-   Fixed Accession Collection Object subview searches with multiple catalog numbers returning only the last number ([#8226](https://github.com/specify/specify7/pull/8226))
-   Fixed formatted Collection Object query results for nested relationship fields ([#7969](https://github.com/specify/specify7/pull/7969))
-   Fixed tree expand/collapse state syncing with the URL cache ([#8263](https://github.com/specify/specify7/pull/8263))
-   Fixed Record Sets created from queries so they can themselves be filtered by Record Set ([#8339](https://github.com/specify/specify7/pull/8339))
-   Fixed sort order not being preserved in exported CSVs ([#8394](https://github.com/specify/specify7/pull/8394))
-   Fixed duplicate roles being created when a role's description was edited ([#8391](https://github.com/specify/specify7/pull/8391))

### Internal

-   **Dependency upgrades:** flatted, lodash, fast-xml-parser, Django (4.2.27 → 4.2.30), react-router-dom, minimatch (transitive), Jest toolchain (28.1 → 30.3), underscore, handsontable, PyJWT,  ([#7890](https://github.com/specify/specify7/pull/7890), [#7892](https://github.com/specify/specify7/pull/7892), [#7899](https://github.com/specify/specify7/pull/7899), [#7886](https://github.com/specify/specify7/pull/7886), [#7895](https://github.com/specify/specify7/pull/7895), [#7917](https://github.com/specify/specify7/pull/7917), [#7914](https://github.com/specify/specify7/pull/7914), [#7947](https://github.com/specify/specify7/pull/7947), [#7944](https://github.com/specify/specify7/pull/7944), [#7920](https://github.com/specify/specify7/pull/7920), [#7888](https://github.com/specify/specify7/pull/7888), [#7997](https://github.com/specify/specify7/pull/7997), [#8332](https://github.com/specify/specify7/pull/8332))
-   **CI/tooling:** enabled CodeQL on push/PR, added a code-coverage measurement action, added a Django end-of-life checker script, added missing test requirements ([#8092](https://github.com/specify/specify7/pull/8092), [#8278](https://github.com/specify/specify7/pull/8278), [#8068](https://github.com/specify/specify7/pull/8068), [#8280](https://github.com/specify/specify7/pull/8280), [#8377](https://github.com/specify/specify7/pull/8377), [#8229](https://github.com/specify/specify7/pull/8229))
-   **Added indexes to Django models** and migration files; added a missing migration for `SpecifyUser.spprincipals` ([#7568](https://github.com/specify/specify7/pull/7568), [#8237](https://github.com/specify/specify7/pull/8237))
-   **Automatic test coverage added** across the Query Builder operators, permits, WorkBench uploads/exports, attachments, and more. ([#8235](https://github.com/specify/specify7/pull/8235), [#8258](https://github.com/specify/specify7/pull/8258), [#8259](https://github.com/specify/specify7/pull/8259), [#8260](https://github.com/specify/specify7/pull/8260), [#8273](https://github.com/specify/specify7/pull/8273), [#8274](https://github.com/specify/specify7/pull/8274), [#8277](https://github.com/specify/specify7/pull/8277), [#8281](https://github.com/specify/specify7/pull/8281), [#8283](https://github.com/specify/specify7/pull/8283), [#8290](https://github.com/specify/specify7/pull/8290), [#8292](https://github.com/specify/specify7/pull/8292), [#8294](https://github.com/specify/specify7/pull/8294), [#8296](https://github.com/specify/specify7/pull/8296), [#8301](https://github.com/specify/specify7/pull/8301), [#8304](https://github.com/specify/specify7/pull/8304), [#8309](https://github.com/specify/specify7/pull/8309), [#8316](https://github.com/specify/specify7/pull/8316), [#8319](https://github.com/specify/specify7/pull/8319), [#8321](https://github.com/specify/specify7/pull/8321), [#8327](https://github.com/specify/specify7/pull/8327), [#8335](https://github.com/specify/specify7/pull/8335), [#8337](https://github.com/specify/specify7/pull/8337), [#8341](https://github.com/specify/specify7/pull/8341), [#8342](https://github.com/specify/specify7/pull/8342), [#8344](https://github.com/specify/specify7/pull/8344), [#8346](https://github.com/specify/specify7/pull/8346), [#8352](https://github.com/specify/specify7/pull/8352), [#8353](https://github.com/specify/specify7/pull/8353), [#8354](https://github.com/specify/specify7/pull/8354), [#8367](https://github.com/specify/specify7/pull/8367), [#8368](https://github.com/specify/specify7/pull/8368), [#8380](https://github.com/specify/specify7/pull/8380), [#8383](https://github.com/specify/specify7/pull/8383), [#8389](https://github.com/specify/specify7/pull/8389))
- **Documented API schemas** for  `download_all` and `series_autonumber_range` ([#7815](https://github.com/specify/specify7/pull/7815))

## [7.12.0.7](https://github.com/specify/specify7/compare/v7.12.0.6...v7.12.0.7) (28 July 2026)

### Updated

* The [International Chronostratigraphic Chart](https://stratigraphy.org/chart/) graphic, published by the International Commission on Stratigraphy, has been updated to version `2026/06` ([#8248](https://github.com/specify/specify7/pull/8248))
   * The default data for the Chronostratigraphy tree (`GeologicTimePeriod`) has been updated to reflect these new values.

### Fixed

* Improves the initial database setup script ([#8156](https://github.com/specify/specify7/pull/8156))
    * More reliable DB provisioning, privilege verification and clearer failure diagnostics.
    * Fixed single-use-iterable bug affecting uniqueness rule creation.
    * Improved legacy-permissions detection and safer role/user assignment during initialization.
    * Startup validates DB alias and logs connection fallbacks.
    * Migration initialization now respects override behavior; container startup can skip automatic migrations. 
    * Credentials/config now come from environment variables with chained defaults.
    * Setup scripts run in stricter shell mode for safer execution. 
* Schema config and migration fixes ([#8154](https://github.com/specify/specify7/pull/8154))
    * Fixes model capitalizations and case sensitivity issues across schema config table labels and descriptions
    * Fixes Picklist Type filtering to use the correct type during database migrations
    * Fixes an issue where `SpLocaleItemStr` records were not created when generating Schema Config records for tables
    * Fixes incorrect Discipline to TectonicUnit tree definition pairing when resolving links
    * Fixes handling of synonymized root nodes during tree reverse migrations
    * Fixes handling of custom Tectonic Unit trees when reverting migrations
    * Fixes a case where the business rules app was not ready but migrations attempted to run
    * Fixes `MultipleObjectsReturned` errors by simplifying exception handling during schema repairs
    * Fixes localized string deduplication to scope by language, preventing cross-language string conflicts
    * Fixes catalog-number uniqueness shadowing in collection functions during migration
    * Fixes the `DisciplineType` PickList being created when creating a new Collection
    * Fixes `DisciplineType` picklist assignment for newly created Disciplines
    * Fixes partially migrated disciplines that could not be repaired due to exclusion logic
    * Fixes reuse prevention when pairing tree definitions with disciplines
    * Fixes discipline tree definition links being set before skipping rank creation
    * Fixes several schema migration reversibility issues (0021, 0023, 0027, 0033, 0040) to ensure safe rollbacks
    * Fixes `reverse_hide_component_fields` defaulting incorrectly
    * Fixes a typo in the `UserRole` description
    * Fixes component catalog number cache typing for consistency
    * Fixes an issue where `SP7_DEBUG` was not correctly set in all environments
    * Fixes validation of `AUDIT_LIFESPAN_MONTHS` before executing purge SQL to prevent unsafe operations
    * Fixes key escaping when fetching remote preferences to prevent injection vulnerabilities
    * Fixes comparison of full uniqueness rule definitions before deletion to prevent data loss
    * Fixes an issue where existing rows were not flipped back to `isDatabaseConstraint=True` where needed
    * Fixes the `Migrator` user being used for all migration key operations
    * Fixes the `is_sp6_user_permissions_migrated` check being re-introduced for proper legacy permission handling
    * Fixes database connection handling to use the correct alias for migration connections
    * Fixes `set_discipline_for_taxon_treedefs` being reduced to a single database query for improved performance
    * Fixes `fix_taxon_treedef_discipline_links` being optimized to a single query for improved performance
    * Fixes admin check ordering to evaluate common cases first for faster permission checks
    * Fixes use of Django defaults in `get_or_create` for Role creation
    * Fixes database connection used as a context manager for permission operations
    * Fixes `fix_global_rules` helper function being simplified for better migration performance
* Fixes missing data model relationships for attachments that could cause issues with record linking ([#8182](https://github.com/specify/specify7/pull/8182))
* Regex field-formatter fixes ([#8152](https://github.com/specify/specify7/pull/8152))
    * Fixes expression boundary markers being incorrectly inserted
    * Fixes handling of outer parentheses in regex expressions
    * Fixes regex trimming to intelligently handle ambiguous patterns
    * Adds `ariaLabel` and `placeholder` attributes for improved accessibility
* Schema config defaults hardening ([#8329](https://github.com/specify/specify7/pull/8329))
    * Introduces `SchemaWriter` and `SchemaReader` utility classes for consistent and optimized schema config operations
    * Introduces `ReadonlyDict` to prevent accidental mutation of schema default values, ensuring migration predictability
    * Fixes `QueryValues` list flattening in migrations 0035 and 0040
    * Fixes case-insensitive lookups in schema config helper functions
    * Improves fallback logic to use `schema_localization_en.json` defaults when generating localized strings
    * Ensures all passed-in default values are always respected during schema config creation
    * Eliminates redundant database hits when creating Schema Config records sequentially
* Database setup and permissions hardening ([#8313](https://github.com/specify/specify7/pull/8313))
    * Reverts automatic migrator privilege grants when the user already exists to avoid permission conflicts
    * Prevents access to collections belonging to disciplines that are still being created
    * Fixes regular expressions used when checking database permissions
    * Defaults `DATABASE_PORT` to 3306 for more reliable out-of-the-box configuration
    * Removes unused environment variables and host configuration from default `.env`
    * Fixes character escaping and host direction when creating database users
* Batch edit fixes ([#8317](https://github.com/specify/specify7/pull/8317))
    * Disables attachment relationships in batch edit mode to prevent invalid record linking
* Tree management improvements ([#8312](https://github.com/specify/specify7/pull/8312), [#8243](https://github.com/specify/specify7/pull/8243))
    * Allows deletion of unused tree ranks ([#8312](https://github.com/specify/specify7/pull/8312))
    * Replaces child and synonym `LEFT JOIN`s with scalar subqueries for significantly faster tree queries ([#8243](https://github.com/specify/specify7/pull/8243))
* Paleo discipline visibility fixes
    * Unhides PaleoContext, Chronostrat, and Lithostrat trees by default in paleo disciplines (Geology, InvertPaleo, Paleobotany, VertPaleo)
    * Fixes tree visibility and table descriptions across all disciplines for consistency
    * Fixes incorrect picklist name for Determination → nameUsages
    * Fixes null `catalogNumber` format specification
* Migration test suite ([#8225](https://github.com/specify/specify7/pull/8225))
    * Adds test coverage for `run_key_migration_functions` and discipline directory cleanup functions
    * Removes reliance on mocking in several migration tests for more reliable validation

## [7.12.0.6](https://github.com/specify/specify7/compare/v7.12.0.5...v7.12.0.6) (21 May 2026)

* Fix aggregated relation parsing for stored queries ([#8059](https://github.com/specify/specify7/pull/8059))
* Added context-scoped caching across bulk creation, uploads, permission lookups, uniqueness rules, and remote/global preferences to reduce repeated queries to improve database performance ([#8057](https://github.com/specify/specify7/pull/8057))
    * Refined catalog-number uniqueness checks to be more accurate and collection-scoped.
    * Made uniqueness-rule evaluation and permission checks more efficient and cache-aware.
    * Added and expanded tests covering uniqueness, caching behavior, and permissions.
* Enabled searching shared trees in the tree viewer ([#8104](https://github.com/specify/specify7/pull/8104))

## [7.12.0.5](https://github.com/specify/specify7/compare/v7.12.0...v7.12.0.5) (29 April 2026)

* Fixes an issue where WorkBench Schema records would be preserved instead of standard Schema Config records when deduplicating ([#7989](https://github.com/specify/specify7/pull/7989))
* Prevents schema container duplication when initializing the database and removes existing duplicates
* Added a 'schema repair' utility for adding missing schema config records
* Fixes Redis key collision so that keys are now automatically qualified by database name ([#7761](https://github.com/specify/specify7/pull/7761))
* Fixes a bug that prevented partial dates from appearing in query results in some cases ([#7970](https://github.com/specify/specify7/pull/7970))
* Fixes a bug preventing the use of the 'negate' operator on tree query fields ([#7986](https://github.com/specify/specify7/pull/7986))
* Fixes an issue that resulted in overly complex queries on the back-end ([#7981](https://github.com/specify/specify7/pull/7981))
* Fixes an issue where app resources are hidden for users that do not have permission to edit Collection Preferences ([#7990](https://github.com/specify/specify7/pull/7990))
* Fixes cascaded delete blocker issues preventing proper deletion of Disciplines associated with Divisions. Improves delete blocker handling for complex relationships, reducing cases where valid deletions were incorrectly prevented ([#7999](https://github.com/specify/specify7/pull/7999))
* Fixes form column definition precedence to ensure the correct configuration is selected when multiple definitions are present. Ensures proper fallback behavior when OS-specific column definitions are unavailable, improving cross-platform UI consistency ([#8028](https://github.com/specify/specify7/pull/8028))
* Fixes an issue in key migration functions that could create duplicate `SpLocaleContainer`, `SpLocaleContainerItem`, and `SpLocaleItemStr` records. Prevents unintended in-place modification of schema config records during migrations, protecting user-customized configurations. Fixes issues in the `fix_schema_config` migration step that could lead to data inconsistency or duplication ([#8039](https://github.com/specify/specify7/pull/8039))

## [7.12.0](https://github.com/specify/specify7/compare/v7.11.2...v7.12.0) (10 April 2026)

### Added

* Introduces the **Guided Setup Tool**, a step-by-step wizard for new Specify installations that enables the initial creation of institutions, divisions, and disciplines ([#7647](https://github.com/specify/specify7/pull/7647), [#7674](https://github.com/specify/specify7/pull/7674))
* Adds the **System Configuration Tool**, a new administrative interface for managing high-level system settings and infrastructure configurations without direct database access ([#7312](https://github.com/specify/specify7/pull/7312), [#7647](https://github.com/specify/specify7/pull/7647))
* Introduces a **UI Branding Refresh**, featuring new logos, updated color palettes, and modern graphics, including accessibility improvements to meet WCAG 2.1 AA compliance ([#7788](https://github.com/specify/specify7/pull/7788))
* Adds a **Visual Editor for Field Formatters**, providing a visual interface for configuration and reducing the need for manual XML/JSON editing ([#5075](https://github.com/specify/specify7/pull/5075))
* Adds a **Collection Preferences UI** for managing collection-specific settings directly within the application ([#7557](https://github.com/specify/specify7/pull/7557), [#7608](https://github.com/specify/specify7/pull/7608))
* Adds the **Tree Import** feature, enabling the direct import of new default tree data for Taxon, Storage, and other hierarchical trees ([#6429](https://github.com/specify/specify7/pull/6429))
* Adds support for using **Interaction Identifiers** (preparation identifiers) when creating or adding items in the Interactions modules, including Loans ([#7644](https://github.com/specify/specify7/pull/7644))
* Adds support for the **Components** data model, enabling the capture of constituent parts as named or numbered parts of a Collection Object ([#6721](https://github.com/specify/specify7/pull/6721))
* Adds zoom support for images within the attachment previewer ([#7526](https://github.com/specify/specify7/pull/7526))
* Adds Batch Edit support for attachment-related tables to streamline metadata management ([#7453](https://github.com/specify/specify7/pull/7453))
* Adds the `ALLOW_SUPPORT_LOGIN` environment variable to Docker to facilitate troubleshooting by support staff ([#7399](https://github.com/specify/specify7/pull/7399))
* Adds support for automatic database user creation for new Specify 7 instances ([#6389](https://github.com/specify/specify7/pull/6389))

### Changed

* Updates the **Query Builder "NOT" logic** to include records with empty (null) values by default for "In", "Contains", or "=" comparisons ([#7477](https://github.com/specify/specify7/pull/7477), [#7651](https://github.com/specify/specify7/pull/7651))
* Enhances the **Catalog Number Search** to intelligently detect if a number is numeric or alphanumeric before searching to prevent casting errors ([#7469](https://github.com/specify/specify7/pull/7469))
* Moves attachment downloading for record sets to the backend to improve performance ([#6625](https://github.com/specify/specify7/pull/6625))
* Changes **Object Formatters** to automatically apply date formatting to temporal fields ([#7807](https://github.com/specify/specify7/pull/7807))
* Replaces legacy table icons with modern `SvgIcon` components ([#7429](https://github.com/specify/specify7/pull/7429))
* Upgrades the backend framework **Django to version 4.2.27** ([#7591](https://github.com/specify/specify7/pull/7591))

### Fixed

* Fixes an issue in **Workbench** where attachment imports could become stuck ([#7798](https://github.com/specify/specify7/pull/7798))
* Fixes an issue where deleting a dataset in Workbench incorrectly navigated the user away from the page ([#7519](https://github.com/specify/specify7/pull/7519))
* Fixes an issue where **Quantity Resolved** enforcement was not correctly handled in validation ([#7670](https://github.com/specify/specify7/pull/7670))
* Fixes the **Auto-populate** preference during record merging ([#7478](https://github.com/specify/specify7/pull/7478))
* Fixes an issue preventing the cloning of **Collection Object Attribute (COA)** values ([#7538](https://github.com/specify/specify7/pull/7538))
* Fixes ordering issues in tree queries ([#7528](https://github.com/specify/specify7/pull/7528)) and bad structures on taxon imports ([#7765](https://github.com/specify/specify7/pull/7765))
* Fixes a regression that prevented manual typing in tree rank picklists ([#7597](https://github.com/specify/specify7/pull/7597))
* Fixes an issue that caused broken transactions during autonumbering ([#7671](https://github.com/specify/specify7/pull/7671))
* Implements a "Delete Blockers" hotfix to resolve stability issues during record deletion ([#7833](https://github.com/specify/specify7/pull/7833))
* Fixes an issue in **Firefox** where "Download All" failed for single attachments ([#6619](https://github.com/specify/specify7/pull/6619))
* Fixes an issue with multi-select functionality in embedded record sets ([#7796](https://github.com/specify/specify7/pull/7796))
* Fixes Host Taxon disambiguation cases in query results ([#7509](https://github.com/specify/specify7/pull/7509))

## [7.11.4](https://github.com/specify/specify7/compare/v7.11.3...v7.11.4) (5 February 2026)

### Fixed

 * Prevent auto-incrementing in the WorkBench from preventing other users from accessing Specify ([#7671](https://github.com/specify/specify7/pull/7671) - *Reported by CSIRO, RBGE, NHMD, IRD, and many others*)
    * Fixes an issue with auto-incrementing for the 'Treatment Number' field in 'Treatment Event' ([#7560](https://github.com/specify/specify7/issues/7560) - *Reported by SDNHM and CSIRO*)
    * Solves an issue that prevented the upload of records with auto-incrementing fields when other users are creating records in the same table ([#4894](https://github.com/specify/specify7/issues/4894) - *Reported by RBGE and others*)

## [7.11.3](https://github.com/specify/specify7/compare/v7.11.2.1..v7.11.3) (12 November 2025)

### Added

* SCC telemetry now reports the count of collection objects, collections, and users in a database

### Fixed

* Fixes an issue where pick lists defined based on a "Field From Table" would cause a crash ([#7456](https://github.com/specify/specify7/issues/7456))
* Fixes an issue where tree numbering was being done incorrectly in some trees ([#7423](https://github.com/specify/specify7/issues/7423))
* Fixes an issue where boolean values were not displaying in some cases when included in a table format or aggregation ([#7510](https://github.com/specify/specify7/issues/7510))

## [7.11.2](https://github.com/specify/specify7/compare/v7.11.1...v7.11.2) (27 September 2025)

### Added

* Support for Attachment data sets in the WorkBench ([#6257](https://github.com/specify/specify7/pull/6257))
* The 'Ends With" operator to the Query Builder ([#7076](https://github.com/specify/specify7/pull/7076))
* Support for viewing `TIFF` image thumbnails ([#7121](https://github.com/specify/specify7/pull/7121))
* A user preference for showing or hiding subview borders ([#7041](https://github.com/specify/specify7/pull/7041))
* A new [database backup utility](https://speciforum.org/t/how-to-create-a-full-database-backup-in-specify/2798) ([#7300](https://github.com/spcify/specify7/pull/7300))
* Support for time in timestamp fields (`TimestampCreated` and `TimestampModified`) ([#7317](https://github.com/specify/specify7/pull/7317))
* Feat(datamodel): Add agent fields to Loan and Gift ([#7190](https://github.com/specify/specify7/pull/7190))
* A “Linked Records” button to all data forms ([#6328](https://github.com/specify/specify7/pull/6328))
* A “Trim Zeros” option to Table Format fields ([#7080](https://github.com/specify/specify7/pull/7080))
* A support for using Batch Edit with Locality coordinate fields ([#7379](https://github.com/specify/specify7/pull/7379))

### Time Zone Support

* Adds support for `TIME_ZONE` as .env variable, replacing `America/Chicago` as the system time zone ([#6817](https://github.com/specify/specify7/pull/6817))
* Notifications can now be fetched using the server time ([#7122](https://github.com/specify/specify7/pull/7122))

### Changed

* Backend modernization and reorganization ([#6618](https://github.com/specify/specify7/pull/6618), [#6626](https://github.com/specify/specify7/pull/6626), [#6704](https://github.com/specify/specify7/pull/6704), [#6706](https://github.com/specify/specify7/pull/6706), [#6709](https://github.com/specify/specify7/pull/6709), [#6729](https://github.com/specify/specify7/pull/6729), [#6735](https://github.com/specify/specify7/pull/6735), [#6743](https://github.com/specify/specify7/pull/6743), [#6758](https://github.com/specify/specify7/pull/6758), [#6765](https://github.com/specify/specify7/pull/6765), [#6770](https://github.com/specify/specify7/pull/6770), [#6778](https://github.com/specify/specify7/pull/6778), [#6794](https://github.com/specify/specify7/pull/6794), [#6826](https://github.com/specify/specify7/pull/6826), [#6834](https://github.com/specify/specify7/pull/6834), [#7302](https://github.com/specify/specify7/pull/7302), [#7345](https://github.com/specify/specify7/pull/7345), [#6577](https://github.com/specify/specify7/pull/6577), [#7109](https://github.com/specify/specify7/pull/7109), [#7343](https://github.com/specify/specify7/pull/7343), [#7347](https://github.com/specify/specify7/pull/7347), [#7353](https://github.com/specify/specify7/pull/7353), [#7358](https://github.com/specify/specify7/pull/7358), [#7335](https://github.com/specify/specify7/pull/7335), [#7368](https://github.com/specify/specify7/pull/7368), [#7370](https://github.com/specify/specify7/pull/7370), [#7360](https://github.com/specify/specify7/pull/7360))
* Attachment thumbnails now use the original filename as alternate text ([#7374](https://github.com/specify/specify7/pull/7374))
* Release notes have been consolidated into a single document ([#7384](https://github.com/specify/specify7/pull/7384))
* Disambiguation in the WorkBench now supports more than 10 records at a time ([#7397](https://github.com/specify/specify7/pull/7397))

### Fixed

* When exporting a data set from WorkBench, the visual order of columns will now be preserved ([#7380](https://github.com/specify/specify7/pull/7380))
* Restores the Loan Return button in the Query Builder when searching for Loan Preparations ([#7314](https://github.com/specify/specify7/pull/7314))
* Fixes an issue that prevents tree ranks without nodes from being deleted ([#7284](https://github.com/specify/specify7/pull/7284))
* Fixes an issue where `isPrimary` and `isCurrent` would not be set properly when cloning a record ([#7289](https://github.com/specify/specify7/pull/7289))
* Fixes an issue where old queries could not be used with Batch Edit ([#7283](https://github.com/specify/specify7/pull/7283))
* Fixes an issue that allows a taxon node from a tree linked to a different Collection Object Type to be added to a Determination ([#7279](https://github.com/specify/specify7/pull/7279))
* Fixes an issue preventing the Catalog Number field from displaying the format selector when accessing it via a related table ([#6994](https://github.com/specify/specify7/pull/6994))
* Fixes an issue where new Taxon trees used `, ` as a separator instead of ` ` ([#7285](https://github.com/specify/specify7/pull/7285))
* Fixes an issue that did not prompt the user to save when toggling `Distinct` or `Series` in the Query Builder ([#6605](https://github.com/specify/specify7/pull/6605))
* Fixes an issue where a new record would not be created when [independent](https://speciforum.org/t/dependent-vs-independent-relationships/2635) relationship fields are cleared in Batch Edit ([#7087](https://github.com/specify/specify7/pull/7087))
* Fixes an issue causing “Deselect All” to remove even required Carry Forward fields ([#7286](https://github.com/specify/specify7/pull/7286))
* Fixes an issue with the position and appearance of the configure item and table list ([#7062](https://github.com/specify/specify7/pull/7062))
* Fixes an issue where white space was not preserved when modifying `textBefore` and `textAfter` for tree ranks ([#7332](https://github.com/specify/specify7/pull/7332))
* GeoMap no longer displays a description about GBIF and iDigBio when not relevant ([#7070](https://github.com/specify/specify7/pull/7070))
* Fixes an issue when the root node in the Tectonic Unit tree was not assigned a full name ([#6553](https://github.com/specify/specify7/issues/6553))

### Dependency Updates

* Upgrades `form-data` from version `4.0.0` to `4.0.4` ([#7297](https://github.com/specify/specify7/pull/7297))
* Upgrades `css-tools` from `4.0.1` to `4.4.3` ([#7091](https://github.com/specify/specify7/pull/7091))
* Upgrades `loader-utils` to `2.0.3` ([#7299](https://github.com/specify/specify7/pull/7299))
* Upgrades `underscore` from `1.8.3` to `1.12.1` ([#7298](https://github.com/specify/specify7/pull/7298))
* Upgrades `pyjwt` from `2.3.0` to `2.4.0` ([#7328](https://github.com/specify/specify7/pull/7328))
* Upgrades `babel-loader` from `8.2.5` to `10.0.0`
* Upgrades `jest-silent-reporter` to use `braces` ([#7378](https://github.com/specify/specify7/pull/7378))
* Upgrades Specify Web Portal dependencies ([#90](https://github.com/specify/webportal-installer/pull/90))
  * Upgrades `python2` to `python3`
  * Upgrades `ubuntu:18.04` to `ubuntu:24.04`
  * Upgrades `solr` from `7.6` to `9.6`

## [7.11.1](https://github.com/specify/specify7/compare/v7.11.0.2...v7.11.1) (8 August 2025)

### Added

* Adds new date and precision fields to the Accession form, including `DateAccessioned`, `DateAcknowledged`, `DateReceived`, `Date1`, and `Date2`, along with corresponding precision fields ([#6645](https://github.com/specify/specify7/pull/6645) - *Requested by Museu de Ciències Naturals de Barcelona, Ohio State University, Natural History Museum of Denmark, and Museum für Naturkunde Berlin*)
* Adds support for specifying a catalog number range during Bulk Carry Forward in Collection Objects ([#6710](https://github.com/specify/specify7/pull/6710) - *Requested by KU Entomology and Louisiana State Arthropod Museum*)
* Adds a warning dialog before committing changes through Batch Edit to inform users about possible disruptions to other Specify users ([#6599](https://github.com/specify/specify7/pull/6599))

### Changed

* Changes data entry and interaction dialogs to use user settings instead of the legacy XML configuration, and removes the “Copy Specify 6 settings” option ([#6587](https://github.com/specify/specify7/pull/6587))
* Changes confusing heading text in Batch Edit results to improve clarity for related record matches ([#6573](https://github.com/specify/specify7/pull/6573))
* Disallows editing coordinate fields in Batch Edit to prevent data inconsistencies. A warning dialog is shown when restricted fields are included in a query ([#6657](https://github.com/specify/specify7/pull/6657))
* Moves the “Show author in the tree” option to User Preferences for better individual control ([#6842](https://github.com/specify/specify7/pull/6842))
* Upgrades Python to 3.11 and SQLAlchemy to 1.4.54 as part of the Ubuntu 24.04 update ([#6667](https://github.com/specify/specify7/pull/6667))

### Fixed

* Fixes an issue where GeoMap displayed duplicate markers when multiple collection objects shared the same locality ([#6900](https://github.com/specify/specify7/pull/6900) - *Reported by Commonwealth Scientific and Industrial Research Organisation (CSIRO) and Natural Resources Canada*)
* Fixes an issue where loans were not automatically closed after all preparations were returned ([#6442](https://github.com/specify/specify7/pull/6442) - *Reported by The University of Kansas*)
* Fixes an issue where query results returned 1 for `Day` and `Month` fields when the original date only included a year ([#6475](https://github.com/specify/specify7/pull/6475) - *Reported by Royal Botanic Gardens Victoria*)
* Fixes an issue where new Determinations and Collectors were not automatically marked as current or primary on Collection Objects and Collecting Events ([#6581](https://github.com/specify/specify7/pull/6581) - *Reported by Ohio State University Mollusks*)
* Fixes an issue where some Django migrations, including those for business rules, were not run by the Makefile ([#6720](https://github.com/specify/specify7/pull/6720) - *Reported by University of Florida*)
* Fixes an issue where newly created records had an incorrect timestampCreated value set to midnight instead of the actual creation time ([#6734](https://github.com/specify/specify7/pull/6734) - *Reported by Royal Botanic Gardens Victoria*)
* Fixes an issue where null version fields caused crashes by requiring all version fields to default to 0 ([#6384](https://github.com/specify/specify7/pull/6384) - *Reported by Gothenburg Museum of Natural History*)
* Fixes an issue where picklists from non-hierarchical tables failed to load ([#5044](https://github.com/specify/specify7/pull/5044) - *Reported by University of Michigan*)
* Fixes an issue where attachment URLs broke by defaulting to the database name instead of the collection name in single-collection databases ([#7097](https://github.com/specify/specify7/pull/7097) - *Reported by California Academy of Sciences*)
* Fixes an issue where the catalog number field in the preparations dialog stayed red even after entering a valid number ([#6487](https://github.com/specify/specify7/pull/6487))
* Fixes an issue where users could enter a negative preparation count and incorrectly see a loan-related error message ([#6462](https://github.com/specify/specify7/pull/6462))
* Fixes an issue where numeric values exceeding the maximum limit were rounded instead of showing an error message ([#6454](https://github.com/specify/specify7/pull/6454))
* Fixes an issue where required fields in Schema Config, such as Agent Type, appeared editable but were still enforced by the database ([#6558](https://github.com/specify/specify7/pull/6558))
* Fixes an issue where the same preparation could be added multiple times to a gift, exceeding the available quantity ([#6482](https://github.com/specify/specify7/pull/6482))
* Fixes an issue where editing preparation counts in a disposal interaction caused an error ([#6479](https://github.com/specify/specify7/pull/6479))
* Fixes an issue where entering an invalid catalog number during loan or gift creation prevented users from selecting a record set ([#6466](https://github.com/specify/specify7/pull/6466))
* Fixes an issue where links to specific tables in the Data Model page did not scroll to the correct section ([#6461](https://github.com/specify/specify7/pull/6461))
* Fixes a spelling and description error in the Paleo Context table in Schema Config ([#6460](https://github.com/specify/specify7/pull/6460))
* Fixes an issue where records opened from table formatters or aggregations were editable instead of read-only ([#6483](https://github.com/specify/specify7/pull/6483))
* Fixes an issue where importing a query with geology fields into a non-geo collection caused an error ([#6455](https://github.com/specify/specify7/pull/6455))
* Fixes an issue where tree rank titles were blank when the rank name was present but the title field was null ([#6616](https://github.com/specify/specify7/pull/6616))
* Fixes an issue where Geologic Time Period records had start and end periods in the wrong order, causing inconsistencies in Chronostratigraphy data ([#6434](https://github.com/specify/specify7/pull/6434))
* Fixes an issue where some queries failed to open due to incorrect relationship handling in the form ([#4966](https://github.com/specify/specify7/pull/4966))

## [7.11.0.2](https://github.com/specify/specify7/compare/v7.11.0...v7.11.0.2) (14 July 2025)

* Fixed an issue that could cause updates to Collection Object to set the incorrect Determination as current and updates to Collecting Event to set the incorrect Collector as primary ([#7073](https://github.com/specify/specify7/pull/7073))

## [7.11.0](https://github.com/specify/specify7/compare/v7.10.2.3...v7.11.0) (8 July 2025)

### Added
* Extends **[Batch Edit](https://speciforum.org/t/batch-edit/2248/)** to support relationships
  * Supports the following:
    * to-one and to-many relationships
    * matching existing records
    * creating new records
    * cloning, deleting, and updating records
* Extends **Batch Edit** to support editing trees ([#6196](https://github.com/specify/specify7/pull/6196))
  * Taxon, Geography, Storage, Chronostrat, Lithostrat, and Tectonic Unit
* Query combo boxes will automatically determine which fields to search if not defined in the `TypeSearches` app resource ([#6369](https://github.com/specify/specify7/pull/6369))
* Adds a new `spdatasetattachment` table to the database in preparation for WorkBench attachment support in a later update ([#6269](https://github.com/specify/specify7/pull/6269))
 * Adds a Series tool to the Query Builder for Collection Objects to group records with consecutive catalog numbers and identical fields, displaying catalog number ranges ([#4952](https://github.com/specify/specify7/pull/4952))
  * Adds user preference to enable/disable relationships in Batch Edit; disables rollback when relationships are enabled by default ([#6509](https://github.com/specify/specify7/pull/6509))
 * Adds missing business rules from Specify 6, including new uniqueness rules, scoping for collectors, and enforcing single primary determiners and funding agents ([#4892](https://github.com/specify/specify7/pull/4892))
 * Adds the ability to select a "Record Set" in one-to-many fields from the search dialog ([#6352](https://github.com/specify/specify7/pull/6352))
 * Adds support for falling back on default `DataObjFormatters` when user-defined table formats and aggregations are not available for a table ([#6324](https://github.com/specify/specify7/pull/6324))

### Changed
* Major dependency updates:
   * Updates Ubuntu from 18.04 LTS to 20.04 LTS ([#6364](https://github.com/specify/specify7/pull/6364))
      * Update to 24.04 LTS planned for an upcoming release
   * Updates Django from 3.2 to 4.2 ([#6275](https://github.com/specify/specify7/pull/6275))
   * Updates Celery from 5.2.7 to 5.5.1 ([#6437](https://github.com/specify/specify7/pull/6437))
   * Updates Python from 3.8 to 3.9 ([#6444](https://github.com/specify/specify7/pull/6444))
 * Increases default form width from `1200px` to `1600px` ([#6497](https://github.com/specify/specify7/pull/6497))
 * Changes the pronoun in the crash dialog ([#6353](https://github.com/specify/specify7/pull/6353) – _Requested by UF Fish Collection_)
 * Removes the “Return Loan Records” button in the query builder ([#6340](https://github.com/specify/specify7/pull/6340))
 * The first added collector is now set as "primary" by default ([#6348](https://github.com/specify/specify7/pull/6348))

### Fixed
* Fixes an issue where automatically created Determinations were not marked as "current" ([#6581](https://github.com/specify/specify7/pull/6581) *– Reported by *)  
* Adds missing default insect XML files for the entomology discipline ([#6383](https://github.com/specify/specify7/pull/6383))
 * Fixes an issue where tree actions were still accessible in read-only mode ([#6337](https://github.com/specify/specify7/pull/6337))
 * Fixes an issue where queries generated from the tree interface could not be saved ([#6342](https://github.com/specify/specify7/pull/6342) _- Reported by Beaty Biodiversity Museum_)
 * Fixes an issue preventing the Collector "Is Primary" field from being carried forward or cloned ([#6331](https://github.com/specify/specify7/pull/6331) – *Reported by Institute of Research for Development, France*)
 * Fixes an issue in the Query Builder where only the second added line was auto-focused ([#6376](https://github.com/specify/specify7/pull/6376))
 * Merging record sets no longer discards unsaved data by reloading the form ([#6371](https://github.com/specify/specify7/pull/6371))
 * Fixes error when deleting a preparation that is currently on loan ([#6374](https://github.com/specify/specify7/pull/6374) _– Reported by FWRI_)
 * Fixes unintended ability to merge embedded Collecting Event or Paleo Context records from the form meta menu by removing the merge button ([#6372](https://github.com/specify/specify7/pull/6372))
 * Prevents the 'Age' field from being added to a table format or aggregation ([#6373](https://github.com/specify/specify7/pull/6373))
 * Fixes query title not updating immediately by reloading the page after renaming ([#6347](https://github.com/specify/specify7/pull/6347))
 * Fixes auto-created preparations not expanding when opening a Collection Object if `CO_CREATE_PREP` is enabled ([#6362](https://github.com/specify/specify7/pull/6362) – *Reported by Herbier de Guyane and Institute of Research for Development, France*)
 * Fixes tree view from jumping back to the selected node when clicking empty space ([#6367](https://github.com/specify/specify7/pull/6367) _- Reported by Royal Botanic Gardens Edinburgh_)
 * Fixes desynonymize dialog message to correctly show the preferred taxon name instead of the synonym name ([#6354](https://github.com/specify/specify7/pull/6354))
 * Fixes crash when deleting the last record in "Browse in Forms" by closing the dialog automatically ([#6355](https://github.com/specify/specify7/pull/6355))
 * Fixes an issue where the count field for Bulk Carry Forward cannot be cleared ([#6363](https://github.com/specify/specify7/pull/6363))
 * Fixes an issue where Specify Users could be edited from the Reports dialog; they are now read-only ([#6356](https://github.com/specify/specify7/pull/6356))
 * Fixes an issue where attachments could be accidentally deleted by adding a confirmation dialog before deletion ([#6386](https://github.com/specify/specify7/pull/6386) _- Reported by The University of Kansas_)
 * Fixes taxon links in the prep dialog by displaying 'Not available' when no taxon is present ([#6357](https://github.com/specify/specify7/pull/6357))
 * Prevents negative values being entered in quantity returned or resolved fields in Loan Return Preparations ([#6341](https://github.com/specify/specify7/pull/6341))
 * Fixes an issue where loan preparations could be added without a quantity ([#6358](https://github.com/specify/specify7/pull/6358))
 * Fixes an issue where collection objects without taxon determinations were excluded from queries using 'Any' filter ([#6380](https://github.com/specify/specify7/pull/6380))
 * Improves Collection Object Type validation in the WorkBench ([#6332](https://github.com/specify/specify7/pull/6332))
* Fixes an issue with string comparison operators hidden in Query Builder, adding a user preference to show them for text-based fields ([#3501](https://github.com/specify/specify7/pull/3501) _- Reported by Santa Barbara_)
 * Fixes an issue where Docker container failed to start due to missing shebang in `docker-entrypoint.sh` ([#6424](https://github.com/specify/specify7/pull/6424) _- Reported by biodiversity.cz_)
 * Fixes an issue where attachments failed to load due to incorrect `coll` parameter; now uses database name by default ([#6176](https://github.com/specify/specify7/pull/6176))
 * Fixes an issue where users could decrease a preparation’s count below the number currently loaned ([#6438](https://github.com/specify/specify7/pull/6438) _- Reported by The University of Texas_)
 * Fixes an issue preventing the attachment gallery from loading all attachments visible on screen ([#6400](https://github.com/specify/specify7/pull/6400))
 * Fixes an issue where data in read-only cells can be search and replaced in WorkBench ([#6456](https://github.com/specify/specify7/pull/6456))
 * Fixes an issue where the WorkBench upload plan save is enabled without changes ([#6458](https://github.com/specify/specify7/pull/6458))
 * Fixes an issue where remarks were not saved when creating a record set from a WorkBench dataset ([#6494](https://github.com/specify/specify7/pull/6494))
 * Fixes cases where a missing record in a query combo box could cause a 404 ([#5139](https://github.com/specify/specify7/pull/5139))
 * Fixes an issue where new pick list items are not deleted on roll back in the WorkBench and Batch Edit ([#6514](https://github.com/specify/specify7/pull/6514))
 * Fixes an issue where Batch Edit incorrectly matches CollectionObjectAttribute records when the discipline uses CollectionObject as its PaleoContextChildTable ([#6520](https://github.com/specify/specify7/pull/6520))
 * Fixes an issue parsing `isnull` field lookup filters ([#6481](https://github.com/specify/specify7/pull/6481))
 * Fixes an issue where queries with special characters (#, ?, etc.) in the name could not be downloaded ([#5070](https://github.com/specify/specify7/pull/5070) – _Reported by The University of Kansas and Ohio State University Mollusks_
 * Fixes an issue that allowed users to add a Collection Object with an existing Collection Object Group (COG) parent to as a child to another COG ([#6414](https://github.com/specify/specify7/pull/6414))  

## [7.10.2.3](https://github.com/specify/specify7/compare/v7.10.2.2...v7.10.2.3) (13 May 2025)

## Fixed

- Fixes an issue that caused an "Out of Date" error when updating a related record ([#6488](https://github.com/specify/specify7/issues/6488) – _Reported by Orma J. Smith Museum of Natural History_)
- Fixes an issue that prevented queries with an 'OR' operator from executing successfully ([#6486](https://github.com/specify/specify7/issues/6486) – _Reported by The Ohio State University Mollusks_)

## [7.10.2.2](https://github.com/specify/specify7/compare/v7.10.2.1...v7.10.2.2) (6 May 2025)

## Fixed

- Fixes cases where 'Full Name' was returned instead of 'Name' in queries, reports, labels, and data exports ([#6463](https://github.com/specify/specify7/issues/6463))
- Resolves an issue that prevents queries from running when there is a space in the rank name ([#6459](https://github.com/specify/specify7/issues/6459))
- Corrects the presence of leading zeroes in queries, reports, and labels ([#6464](https://github.com/specify/specify7/issues/6464))

## [7.10.2.1](https://github.com/specify/specify7/compare/v7.10.2...v7.10.2.1) (5 May 2025)

## Fixed

- Fixes cases where 'Full Name' was returned instead of 'Name' in queries, reports, labels, and data exports ([#6463](https://github.com/specify/specify7/issues/6463))
- Resolves an issue that prevents queries from running when there is a space in the rank name ([#6459](https://github.com/specify/specify7/issues/6459))
- Corrects the presence of leading zeroes in queries, reports, and labels ([#6464](https://github.com/specify/specify7/issues/6464))

## Fixed

- Fixes cases where 'Full Name' was returned instead of 'Name' in queries, reports, labels, and data exports ([#6463](https://github.com/specify/specify7/issues/6463))
- Resolves an issue that prevents queries from running when there is a space in the rank name ([#6459](https://github.com/specify/specify7/issues/6459))
- Corrects the presence of leading zeroes in queries, reports, and labels ([#6464](https://github.com/specify/specify7/issues/6464))

## [7.10.2](https://github.com/specify/specify7/compare/v7.10.1...v7.10.2) (15 April 2025)

## Added

- **[Batch Editing](https://speciforum.org/t/batch-edit/2248)** for simple fields ([#5417](https://github.com/specify/specify7/pull/5417) – _Requested by many, many members_)
- [**Added a 'Download' button** to record set and query results attachments](https://speciforum.org/t/bulk-download-attachments-from-a-query-result-or-record-set/2456) ([#6052](https://github.com/specify/specify7/pull/6052) – _Requested by The University of Michigan, Naturhistorisches Museum Bern, Beaty Biodiversity Museum, Agriculture and Agri-Food Canada, Muséum d'Histoire Naturelle Geneva, and Queensland Herbarium_)
- The [Form Meta menu](https://speciforum.org/t/form-meta-menu/844) is now accessible when using "View in Forms" ([#5416](https://github.com/specify/specify7/pull/5416))
- A default value can now be used for a query combo box ([#6037]([https://github.com/specify/specify7/pull/6037]) – _Requested by South African Institute for Aquatic Biodiversity and The Ohio State University Mollusk Division_)
- Adds tooltip for required fields in bulk carry forward config ([#6202](https://github.com/specify/specify7/pull/6202))
- Specify will use the default `TypeSearches` when a custom one is not defined for a table ([#6236](https://github.com/specify/specify7/pull/6236))
- Adds a new `uniqueIdentifier` field to Storage ([#6249](https://github.com/specify/specify7/pull/6249))

## Changed

- Non-default Taxon trees can be deleted if they are not used ([#6186](https://github.com/specify/specify7/pull/6186))
- Adds modern attachment placeholder icons for video, audio, text, and other attachment filetypes ([#6119](https://github.com/specify/specify7/pull/6119))

## Fixed

- Fixes an issue that caused some WorkBench data sets to match to the incorrect ranks ([#6322](https://github.com/specify/specify7/pull/6322))
- Fixes an issue where the defaults for insect collections were missing ([#6383](https://github.com/specify/specify7/pull/6383))
- Field formats in the Schema Config utility are selected automatically again ([#6255](https://github.com/specify/specify7/pull/6255))
- Primary Collection Objects (COs) in a consolidated Collection Object Group (COG) can no longer be deleted unless another CO is marked as primary ([#6181](https://github.com/specify/specify7/pull/6181))
- Fixes all cases where table aggregation separators were missing ([#6115](https://github.com/specify/specify7/pull/6115))
- Fixes all cases where taxon tree structure is invalid due to accepted names not being designated as accepted ([#5366](https://github.com/specify/specify7/pull/5366))
- Fixes all cases where coordinate text fields are empty but decimal coordinate fields contain values ([#5368](https://github.com/specify/specify7/pull/5368) – _Reported by The University of Michigan, College of Idaho, and several others_)
- Fixes an issue where the Data Entry screen does not appear in the 'Geology' discipline ([#6365](https://github.com/specify/specify7/pull/6365))
- Fixes an issue where unsaved changes would be lost when toggling the "Use Localized Field Labels" setting in the Form Meta menu

## [7.10.1](https://github.com/specify/specify7/compare/v7.10.0...v7.10.1) (10 March 2025)

## Added

- A Catalog Number format can now be linked to a specific Collection Object Type (COT)! ([#6277](https://github.com/specify/specify7/pull/6277))
- Added a `uniqueIdentifier` field to the Storage table ([#6249](https://github.com/specify/specify7/pull/6249))

## Fixed

- Allow bulk carry for COType cat num format ([#6285](https://github.com/specify/specify7/pull/6285))
- Fixed an issue where Specify would not auto-select a field format in Schema Config ([#6255](https://github.com/specify/specify7/pull/6255))

## [7.10.0](https://github.com/specify/specify7/compare/v7.9.6.2...v7.10.0) (5 March 2025)

This release of Specify 7 now falls under the [GPL-3.0 license](https://github.com/specify/specify7?tab=GPL-3.0-1-ov-file#readme).

### Added

- **Geology** has been added as a new discipline to Specify! ([#5032](https://github.com/specify/specify7/pull/5032))
- Subviews now have borders to make it easier to distinguish where a subview starts and ends ([#6031](https://github.com/specify/specify7/pull/6031))
- Added **bulk carry forward** ([#4804](https://github.com/specify/specify7/pull/4804), [#5120](https://github.com/specify/specify7/pull/5120))– _Requested by University of Minnesota Entomology, Bulgarian Academy of Sciences, KU Entomology, and many others_)
- Added support for Geography Code at any level in queries ([#5094](https://github.com/specify/specify7/pull/5094) – _Requested by Museu de Ciències Naturals de Barcelona, KU Ichthyology, and many others_)
- Added preference to add UTF-8 BOM to CSV exports (For Excel) ([#5204](https://github.com/specify/specify7/pull/5204) – _Requested by Natural History Museum of Denmark and many others_)
- Added support for **Independent Subviews** on data entry forms ([#5253](https://github.com/specify/specify7/pull/5253) – _Requested by The University of Kansas, The University of Michigan, and many others_)
  - For example, this enables adding:
    - Collection Objects to an Accession _from_ the Accession form
    - Collection Objects to a Collecting Event _from_ the Collecting Event form
    - Treatment Events to an Accession _from_ the Accession form
    - and much more
  - Independent relationships (e.g. Collecting Event to Locality) can now be displayed as a subview rather than a query combo box
- Added **Collection Object Types (COTs)**
  - The Taxon Tree can be based on the COT ([#5248](https://github.com/specify/specify7/pull/5248), [#5127](https://github.com/specify/specify7/pull/5127))
  - Added the ability to create new Taxon trees ([#5080](https://github.com/specify/specify7/pull/5080), [#5372](https://github.com/specify/specify7/pull/5372))
  - Multiple Taxon trees can be viewed in the tree viewer ([#5036](https://github.com/specify/specify7/pull/5036))
  - Added COT pick list ([#5170](https://github.com/specify/specify7/pull/5170))
  - Added a feature to choose type of Taxon tree in WB ([#5091](https://github.com/specify/specify7/pull/5091))
- Extended Paleo Context to **Geologic Context**, **Relative Age**, and **Absolute Age**
  - Added **Extended Age Query** functionality ([#5272](https://github.com/specify/specify7/pull/5272), [#5411](https://github.com/specify/specify7/pull/5411))
  - Added a dialog with the chrono chart image for geologic table ([#5262](https://github.com/specify/specify7/pull/5262))
  - Add Absolute and Relative Age Citations ([#5341](https://github.com/specify/specify7/pull/5341))
- Added a new **Tectonic Unit Tree** ([#5178](https://github.com/specify/specify7/issues/5178), [#5316](https://github.com/specify/specify7/pull/5316), [#5345](https://github.com/specify/specify7/pull/5345) – _Requested for GeoSpecify_)
- Added **Collection Object Groups (COGs)** ([#5032](https://github.com/specify/specify7/pull/5032))
  - Added COG related business rules ([#5442](https://github.com/specify/specify7/pull/5442), [#5449](https://github.com/specify/specify7/pull/5449), [#5275](https://github.com/specify/specify7/pull/5275), [#5374](https://github.com/specify/specify7/pull/5374), [#5403](https://github.com/specify/specify7/pull/5403), [#5406](https://github.com/specify/specify7/pull/5406))
  - Added 3 types of COG: `Consolidated`, `Discrete`, and `Drill Core`
    - `Consolidated` COG preparations are transacted together when used with interactions ([#5445](https://github.com/specify/specify7/pull/5445))
- Record Sets can now be merged together ([#5405](https://github.com/specify/specify7/pull/5405) – _Requested by The University of Kansas, Museum of Natural History of Geneva, The University of Texas, Museum für Naturkunde Berlin, Natural History Museum Basel, and many others_)
- Record Sets can now be selected when adding new items to a record (e.g. Collection Objects to an Accession or COG) ([#5263](https://github.com/specify/specify7/pull/5263), [#5498](https://github.com/specify/specify7/pull/5498))
- Added a tool to remove unmapped lines in WorkBench data sets ([#5265](https://github.com/specify/specify7/pull/5265) – \_Requested by Royal Botanic Gardens Edinburgh)
- Batch Attachment Uploader now supports more tables ([#5332](https://github.com/specify/specify7/pull/5332))
  - Storage (Full Name)
  - Preparation (Barcode, GUID)
  - Treatment Event (FieldNumber)
  - Exchange In (ExchangeInNumber)
  - Exchange Out (ExchangeOutNumber)
  - Reference Work (Title, GUID)
  - Locality (UniqueIdentifier, GUID)
  - Permit (PermitNumber)
  - Agent (GUID)
  - Collecting Trip (CollectingTripName)
  - Deaccession (DeaccessionNumber)

### Changed

- Catalog numbers are no longer required by Specify to be unique, although they are set to be unique by default ([#5400](https://github.com/specify/specify7/pull/5400))
- Tree nodes can now be deleted along with all their unused children, making tree cleaning much easier ([#5324](https://github.com/specify/specify7/pull/5324))
- Tree searches now return more than 20 results ([#5125](https://github.com/specify/specify7/pull/5125))
- The Audit Log is now accessible via the query menu ([#5133](https://github.com/specify/specify7/pull/5133))
- A new white space sensitivity attribute has been added for form fields ([#5086](https://github.com/specify/specify7/pull/5086))
- The Specify interface schema has been updated to include new GeoSpecify fields and pick lists ([#5257](https://github.com/specify/specify7/pull/5257))
- Added **new default app resources and form definitions** ([#5367](https://github.com/specify/specify7/pull/5367))
  - Added the ability to transfer the ownership of Record Sets and Queries.
  - When using the default form definitions and app resources:
    - Collection Relationships can now be created
    - Agents will default to "Person" instead of "Organization"
    - Agent "Members" will only appear when the Agent is a "Group"
    - Agent Identifiers for ORCID, WikiData, and other IDs is now included by default
    - Taxon "Hybrid" fields only display if the Taxon is marked as a hybrid
    - Tree Definition tables now allow the user to customize and see all ranks in a single subview
    - Tree full name direction can now be customized
    - Preparation count can no longer be set to a negative number--antimatter will no longer be cataloged.

### Fixed

- Fixed an issue that caused table/grid view results to not show more than 20 items at a time ([#5298](https://github.com/specify/specify7/issues/5298) – _Reported by CSIRO and OSU_)
- Fixed an issue preventing non-loanable Preparations from being used in other interactions
  ([#5271](https://github.com/specify/specify7/pull/5271))
- Cloning an interaction no longer clones the interaction preparations ([#4905](https://github.com/specify/specify7/pull/4905))
- Fixed an issue that removed any table aggregation separator if it matches the default (`"; "`) ([#5240](https://github.com/specify/specify7/pull/5240))
- A tool has been added to create a root node in trees if one is not already present ([#5394](https://github.com/specify/specify7/pull/5394))
- Saving an `ExportFeed` with an invalid user is no longer possible ([#5042](https://github.com/specify/specify7/pull/5042))
- Fixed cases where "Deselect All" did not disable the "Select" button ([#5270](https://github.com/specify/specify7/pull/5270))
- Fixed an issue with the Specify 7 version being missing ([#5397](https://github.com/specify/specify7/pull/5397))
- Workbench column headers now use the new table icons ([#5176](https://github.com/specify/specify7/pull/5176))

## [7.9.6.2](https://github.com/specify/specify7/compare/v7.9.6.1...v7.9.6.2) (22 July 2024)

- Fixed an issue that prevented `TimestampModified` from being captured upon saving a record since the `v7.9.6` release ([#5108](https://github.com/specify/specify7/issues/5108) – _Reported by the University of Kansas and Ohio State University_)
- Fixed an issue that caused large trees to perform slowly or crash the browser due to using too much memory ([#5115](https://github.com/specify/specify7/pull/5115) – _Reported by The Hebrew University of Jerusalem and Royal Botanic Gardens Edinburgh_)

## [7.9.6.1](https://github.com/specify/specify7/compare/v7.9.6...v7.9.6.1) (9 July 2024)

- Fixes an issue that led to tree definition item separators being trimmed ([#5076](https://github.com/specify/specify7/pull/5076))
- The form system now includes a `whiteSpaceSensitive` attribute, which allows any field to preserve whitespace upon saving

## [7.9.6](https://github.com/specify/specify7/compare/v7.9.5...v7.9.6) (1 July 2024)

### Added

- Added a **[tree rank editor](https://speciforum.org/t/editing-tree-definitions-ranks-in-specify-7/1783)** to add, edit, and remove tree ranks ([#4257](https://github.com/specify/specify7/pull/4257) – _Requested by University of Kansas, The University of Michigan, Commonwealth Scientific and Industrial Research Organisation, Natural Resources Canada, College of Idaho, New Mexico State Herbarium, and many others_)
- **[Extended record merging](https://speciforum.org/t/record-merging/1324#record-merging-1)** to several new tables ([#4606](https://github.com/specify/specify7/pull/4606) – _Requested by Calvert Marine Museum, Commonwealth Scientific and Industrial Research Organisation, Royal Botanic Garden Edinburgh, and many more_)
  - Locality
  - Paleo Context
  - Collecting Event
- Added a new tool to [**bulk update Locality and Geo Coord Details records**](https://speciforum.org/t/locality-update-tool/1784) that were georeferenced in external applications such as [CoGe](https://coge.geo-locate.org/About.htm) ([#4548](https://github.com/specify/specify7/pull/4548) – _Requested by Specify users in the DigIn TCN, formalized by Dean Pentcheff and Nelson Rios_)
- Added a new tool to **[bulk move preparations](https://speciforum.org/t/trees-in-specify-7/534/7?u=specify)** from one storage location to another ([#4682](https://github.com/specify/specify7/pull/4682) – _Requested by University of Kansas_)
- Added **[Deaccessions](https://speciforum.org/t/interactions-in-specify/961#deaccessions-16)** to the Interactions list ([#4806](https://github.com/specify/specify7/pull/4806))
- The name of the accepted node will now show when hovering over a synonymized node ([#4704](https://github.com/specify/specify7/pull/4704) – _Requested by University of Kansas_)
- Table aggregations can now be chosen explicitly in the Query Builder ([#4646](https://github.com/specify/specify7/pull/4646))
- Calculated fields for the total number of preparations and total items in Exchange Outs, Disposals, Gifts, and Deaccessions have been added ([#4824](https://github.com/specify/specify7/pull/4824) – _Requested by Royal Botanic Garden Edinburgh, Pioneer Trails Regional Museum, The University of Michigan, and Museu de Ciències Naturals de Barcelona_)
- Added support for the 'Group Number' field in Taxon queries ([#4724](https://github.com/specify/specify7/pull/4724) – _Requested by the Florida Museum of Natural History and others_)
- Added validation to the Locality form to prevent users from saving invalid latitude and longitude values ([#4939](https://github.com/specify/specify7/pull/4939))

### Changed

- 'Timestamp Modified' and 'Timestamp Created' field values can now be overridden when uploading data in the WorkBench ([#4618](https://github.com/specify/specify7/pull/4618) – _Requested by New Mexico State Herbarium_)
- Users can no longer save a Collection Object with a determination without a _current_ determination ([#4901](https://github.com/specify/specify7/pull/4901))
- GeoMap in the WorkBench now displays only the selected rows when a row is selected, or all rows when no row is selected ([#4943](https://github.com/specify/specify7/pull/4943))
- Changed 'Transactions' dialog header to 'Interactions' and refactored dialog with new icons ([#4474](https://github.com/specify/specify7/pull/4474))
- The separator used in query results is now a hyphen (-) character instead of a dot (·) character. This change prevents encoding issues when opening query results directly in Excel ([#4678](https://github.com/specify/specify7/pull/4678) – _Requested by South African Institute for Aquatic Biodiversity_)
- When granting the Specify 6 "Admin" permission, access to all collections will now be granted by default ([#4652](https://github.com/specify/specify7/pull/4652))
- Changed unavailable preparations wording to be more clear ([#4890](https://github.com/specify/specify7/pull/4890))
- Added a view button by default to `parent` query combo boxes ([#4903](https://github.com/specify/specify7/pull/4903))
- Removed the "Clone" option from certain app resources that are identified by name alone ([#4902](https://github.com/specify/specify7/pull/4902))
- A warning will now appear when deleting a category on the Statistics page ([#3732](https://github.com/specify/specify7/pull/3732))
- The 'Without Preparations' and 'Add Unassociated Item' buttons have been moved to the left of the "Add Items" dialog ([#4577](https://github.com/specify/specify7/pull/4577))

### Fixed

- Exchange Out 'Add Items' dialog is now triggered when adding Exchange Out Preps from the form ([#4805](https://github.com/specify/specify7/pull/4805))
- Fixed an issue where some subviews would not expand when new records are added ([#4899](https://github.com/specify/specify7/pull/4899))
- Fixed an issue that prevented some agent merges from completing successfully ([#4699](https://github.com/specify/specify7/pull/4699))
- Fixed an issue preventing suggested mappings from being selected in the WorkBench ([#4926](https://github.com/specify/specify7/pull/4926))
- Disabled the 'Save' and 'Delete' buttons when editing forms, table formats, and table aggregation ([#4891](https://github.com/specify/specify7/pull/4891))
- Fixed an issue that would show an error when attempting to add children to a synonymized node ([#4874](https://github.com/specify/specify7/pull/4874))
- Fixed the `condition="always"` attribute being unrecognized when defining conditional forms ([#4879](https://github.com/specify/specify7/pull/4879))
- When updating the RSS feed, notifications will now be sent to the user specified in the `ExportFeed` app resource in addition to the current user ([#4956](https://github.com/specify/specify7/pull/4956))
- The new record set and gallery icons now only appear within a record set containing records from the same table ([#4904](https://github.com/specify/specify7/pull/4904))

## [7.9.5](https://github.com/specify/specify7/compare/v7.9.4...v7.9.5) (20 May 2024)

This release has for objective to migrated Workbench to React to align it with the rest of the application to ensure consistency and modernising the codebase.
Workbench functionalities remain unchanged but this release helps improve internal development and maintenance of the workbench going forward.
[Workbench Conversion](https://github.com/specify/specify7/pull/4637)

### Added

- **Live Search feature in Workbench**

## [7.9.4](https://github.com/specify/specify7/compare/v7.9.3.1...v7.9.4) (13 May 2024)

### Added

- **Added a visual editor for some app resources** ([#2796](https://github.com/specify/specify7/pull/2796))
  - The initial release supports
    - [Form Definitions](https://speciforum.org/t/editing-forms-in-specify-7/1557)
    - [Table Formats](https://speciforum.org/t/editing-table-formats-and-aggregations-in-specify-7/1558)
    - [Table Aggregation](https://speciforum.org/t/editing-table-formats-and-aggregations-in-specify-7/1558)
  - Visual editors for additional app resources will be added in the future.
  - Enforce uniqueness requirements for name ([#4164](https://github.com/specify/specify7/pull/4164))
  - Added query combo box for Specify Users in Export Feed ([#4345](https://github.com/specify/specify7/pull/4345))
  - Added support for [conditional forms](https://speciforum.org/t/editing-forms-in-specify-7/1557#conditional-rendering-22)
  - Added a preview for web links, table formats, and table aggregations ([#4343](https://github.com/specify/specify7/pull/4343))
- Added numerous improvements to distinct queries ([#4596](https://github.com/specify/specify7/pull/4596) – _Requested by University of Kansas, University of Michigan, Commonwealth Scientific and Industrial Research Organisation_)
  - Added links to records in distinct queries where all columns returned are the same
  - Introduced the option to view groups of grouped records in distinct query results
  - Distinct queries can now be exported to CSV
- Added the ability to display only nodes with associated records in the tree viewer ([#4023](https://github.com/specify/specify7/pull/4023) – Commonwealth Scientific and Industrial Research Organisation)
- Added the ability to set default values for boolean/checkbox fields in the form definition (#4585 – _Requested by University of Michigan, Commonwealth Scientific and Industrial Research Organisation_
- Added the ability to import and export WorkBench data set upload plans ([#1363](https://github.com/specify/specify7/issues/1363) – _Requested by Commonwealth Scientific and Industrial Research Organisation and others_)
- Subforms can now be collapsed ([#3642](https://github.com/specify/specify7/pull/3642) – _Requested by Commonwealth Scientific and Industrial Research Organisation and Agriculture and Agri-Food Canada_)
- Added a new form element to show a view button next to a query combo box ([#4199](https://github.com/specify/specify7/pull/4199) – _Requested by South African Institute for Aquatic Biodiversity_)
- Fields in the Schema Config can now be sorted by their visibility status ([#3516](https://github.com/specify/specify7/pull/3516))
- Added the ability to switch to 'Basic View' and 'Hide Field Mapper' in embedded query dialogs ([#2863](https://github.com/specify/specify7/pull/2863))
- Added pagination when viewing large lists of resources (record sets, queries, etc.) to improve performance ([#3195](https://github.com/specify/specify7/pull/3195))
- Added a preference to have records in read-only mode by default requiring the user to press an edit button before changes can be made ([#3553](https://github.com/specify/specify7/pull/3553))
- Added the ability to hide the plus button in forms ([#3669](https://github.com/specify/specify7/pull/3669) – _Requested by Commonwealth Scientific and Industrial Research Organisation_)
- Added bulk resolve and bulk return when returning loans ([#4224](https://github.com/specify/specify7/pull/4224) – _Requested by Commonwealth Scientific and Industrial Research Organisation_)
- Kept the search panel open when modifying XML form ([#4260](https://github.com/specify/specify7/pull/4260))
- A warning is now displayed if there are no available preparations associated with a catalog number when making an interaction ([#4195](https://github.com/specify/specify7/pull/4195))
- Added table icons to the WorkBench data sets dialog based on base table in the upload plan ([#4475](https://github.com/specify/specify7/pull/4475))
- Added frontend business rules for Address `isPrimary` so that it is set by default when adding a new address ([#4443](https://github.com/specify/specify7/pull/4443))

### Changed

- Differentiated list of tables for interactions and data entry ([#4198](https://github.com/specify/specify7/pull/4198))
- Removed table name before app resource titles ([#4132](https://github.com/specify/specify7/pull/4132))
- Numeric inputs no longer change on scroll ([#4249](https://github.com/specify/specify7/pull/4249))
- Disabled gallery icon when there are no attachments on forms ([#4220](https://github.com/specify/specify7/pull/4220))
- Search preview dialogs no longer display subviews ([#4254](https://github.com/specify/specify7/pull/4254))
- Improved logic for selecting main tables fields when creating new records from query combo boxes ([#4293](https://github.com/specify/specify7/pull/4293))
  - Correctly detected main table fields in formatters ([#4516](https://github.com/specify/specify7/pull/4516))
- Sidebar color preference has been moved and renamed ([#4355](https://github.com/specify/specify7/pull/4355))
- Displayed disable icon add button instead of link when lowest tree rank ([#4351](https://github.com/specify/specify7/pull/4351))
- "Use Localized Field Labels" checkbox is now a button ([#4344](https://github.com/specify/specify7/pull/4344))
- Renamed record merging policy to `/record/merge` ([#4329](https://github.com/specify/specify7/pull/4329))
- Switched to muted colors for taxon tiles ([#4476](https://github.com/specify/specify7/pull/4476) – _Requested by Virginia Institute of Marine Science_)
- Miscellaneous Reports dialog improvements ([#4396](https://github.com/specify/specify7/pull/4396))
- Backend query exports now have user-friendly names ([#3590](https://github.com/specify/specify7/pull/3590))

### Fixed

- Fixed an issue where the WorkBench did not always check for custom uniqueness rules ([#4593](https://github.com/specify/specify7/pull/4593) – _Reported by Commonwealth Scientific and Industrial Research Organisation_)
- Fixed bug causing incorrect disambiguation behavior in the WorkBench ([#4777](https://github.com/specify/specify7/pull/4777))
- Made behavior consistent for Reports/Labels across forms and reports dialog, enhanced Report preferences. ([#4299](https://github.com/specify/specify7/pull/4299) – _Reported by Florida Fish and Wildlife Research Institute and Commonwealth Scientific and Industrial Research Organisation_)
- Fixed an issue that prevented new reports or labels from being created when there was a formatted table in the query ([#4427](https://github.com/specify/specify7/pull/4427) – _Reported by The Hebrew University of Jerusalem, Florida Fish and Wildlife Research Institute, Gothenburg Museum of Natural History, and Oranim College of Education_)
- Make taxonomic rank properly recompute when the parent changes ([#4462](https://github.com/specify/specify7/pull/4462) – _Reported by Agriculture and Agri-Food Canada_)
- Added a prompt for a user to define a record set name when creating one ([#4346](https://github.com/specify/specify7/pull/4346))
- Improved home page load performance ([#4240](https://github.com/specify/specify7/pull/4240))
- Makes 'Save' button style consistent in Schema Config and Mapper ([#3527](https://github.com/specify/specify7/pull/3527))
- Make preferences visually read-only for users without proper permissions ([#3551](https://github.com/specify/specify7/pull/3551))
- Fixed an issue preventing preparations from being added on the Loan form when displayed it was displayed in "form view" ([#3659](https://github.com/specify/specify7/pull/3659))
- Fixed an issue where a cell or row could be selected multiple times in the WorkBench ([#3675](https://github.com/specify/specify7/pull/3675))
- Fixed an issue where the WorkBench could not import certain spreadsheets ([#4223](https://github.com/specify/specify7/pull/4223) – _Reported by Royal Botanic Garden Edinburgh_)
- Refactored date picker and added tests ([#4276](https://github.com/specify/specify7/pull/4276))
- Fixed spelling mistake in new record set text ([#4317](https://github.com/specify/specify7/pull/4317))
- The cache is cleared when form edits are made, allowing you to see the latest version ([#4290](https://github.com/specify/specify7/pull/4290))
- Fixed issues when parsing remote preferences ([#4251](https://github.com/specify/specify7/pull/4251) – _Reported by Museu de Ciències Naturals de Barcelona_)
- Fix inconsistency with hidden tables in schema and new query lists ([#4357](https://github.com/specify/specify7/pull/4357) – _Reported by Commonwealth Scientific and Industrial Research Organisation_)
- Made `usertype` get ignored when searching for Common directory app resources to ensure global app resources are applied appropriately ([#4332](https://github.com/specify/specify7/pull/4332))
- Made minor accessibility improvements ([#4449](https://github.com/specify/specify7/pull/4449))
- Scoped all front-end requests where needed to prevent resources from returning records from other collections ([#3304](https://github.com/specify/specify7/pull/3304))
- Fixed WorkBench dialog heading so it displays "Timestamp Uploaded" instead of "Timestamp Modified" ([#4472](https://github.com/specify/specify7/pull/4472))

## [7.9.3.1](https://github.com/specify/specify7/compare/v7.9.3...v7.9.3.1) (29 January 2024)

This release fixes an issue that could cause an error when viewing an Accession or Repository Agreement form with interaction agents present.

## [7.9.3](https://github.com/specify/specify7/compare/v7.9.2...v7.9.3) (23 January 2024)

### Added

- **Batch Attachment Upload** ([#3539](https://github.com/specify/specify7/pull/3539)) _– Requested by University of Michigan, Commonwealth Scientific and Industrial Research Organisation, and many others_

  - This tool enables users to import attachments in bulk by matching the filenames of the uploaded attachments with identifiers for existing records!
  - [User Documentation](https://speciforum.org/t/batch-attachment-uploader/1374)

- **Add configurable uniqueness rules** ([#2712](https://github.com/specify/specify7/issues/2712)) – _Requested by Commonwealth Scientific and Industrial Research Organisation, University of Michigan, New Mexico State Herbarium, New Brunswick Museum, Natural History Museum Geneva_
  - The [Schema Config](https://speciforum.org/t/using-the-schema-config-in-specify-7/535) now allows configuration of Uniqueness Rules.
    - Each rule consists of two groups: 'fields' and 'scope'.
    - 'Fields' represent the values that must be unique within a specific scope.
    - For example, in the Collection Object, the `catalogNumber` field has a unique rule within the scope of the `Collection`. This ensures that each collection must have a unique catalog number.
  - [User Documentation](https://speciforum.org/t/wip-configuring-uniqueness-rules/1487)

### Changed

- Buttons on the Statistics Page are now stylistically consistent with other buttons elsewhere in the application ([#4315](https://github.com/specify/specify7/pull/4315))
- When add a child under a node in any tree, the next enforced rank in the tree will pre-populate on the form ([#4273](https://github.com/specify/specify7/pull/4273))

### Fixed

- Fixed an issue in the WorkBench where an error occurred during validation if multiple picklists had the same name ([#4272](https://github.com/specify/specify7/pull/4272)) – _Reported by University of Michigan, Museu de Ciències Naturals de Barcelona, Naturhistorisches Museum Bern, Hebrew University of Jerusalem_
- Files are now only downloaded once instead of twice ([#4404](https://github.com/specify/specify7/pull/4404)) _– Reported by Agriculture and Agri-Food Canada and others_
- Attachments are now only fetched when the attachment gallery icon is clicked ([#4284](https://github.com/specify/specify7/pull/4284))
- Fixed an issue that prevented the page title from being displayed properly ([#4291](https://github.com/specify/specify7/pull/4291)) _– Reported by University of Michigan_
- When 'line wrap' is disabled, the app resource editor now stays confined to the view width ([#4310](https://github.com/specify/specify7/pull/4310))
- Fixed an issue where rank name would not display when tree definition items are missing a title ([#4353](https://github.com/specify/specify7/pull/4353))
- Fixed an issue that may corrupt app resource record data when performing a record merge ([#4237](https://github.com/specify/specify7/pull/4237)) – _Reported by Museu de Ciències Naturals de Barcelona_

## [7.9.2](https://github.com/specify/specify7/compare/v7.9.1...v7.9.2) (18 December 2023)

### Added

- Allow data set validation in the WorkBench without requiring 'create' permission for the base table ([#4090](https://github.com/specify/specify7/pull/4090)) – _Requested by Commonwealth Scientific and Industrial Research Organisation and others_
- Added a new 'Attachment Gallery' button in Record Sets ([#3363](https://github.com/specify/specify7/pull/3363))
- Added new tree statistics that use direct rank names (and intelligently climb the tree) ([#3942](https://github.com/specify/specify7/pull/3942))
- Added `arm64` support for Docker deployments ([#4068](https://github.com/specify/specify7/pull/4068))
- Use `.env` for docker deployment ([#4111](https://github.com/specify/specify7/pull/4111)) – _Requested by Kansas State University, South African Institute for Aquatic Biodiversity, The University of Michigan, and others_
- Optimized Agent merging process when updating records in the Collection Object and Taxon tables ([#4102](https://github.com/specify/specify7/pull/4102))
- Added new icons for miscellaneous dialogs ([#4098](https://github.com/specify/specify7/pull/4098))
- Added a preference to change the color of the navigation menu background in light mode ([#4163](https://github.com/specify/specify7/pull/4163)) – _Requested by Royal Botanic Garden Edinburgh_
- Display checkbox 'show conflicting field' only when necessary ([#3935](https://github.com/specify/specify7/pull/3935))

### Changed

- Improved tree viewer count performance by implementing a recursive CTE approach ([#3613](https://github.com/specify/specify7/pull/3613)) – _Reported by South African Institute for Aquatic Biodiversity, NOU Herbarium, University of Massachusetts, California Academy of Sciences, University of Florida, Royal Botanic Gardens of Edinburgh, South African Institute for Aquatic Biodiversity, and others_
- Updated icon for 'Update RSS Feed' in User Tools ([#4085](https://github.com/specify/specify7/pull/4085))

### Fixed

- Fixed an issue where cloning or carrying forward would duplicate preparations or determinations when creating a new collection object record ([#4160](https://github.com/specify/specify7/pull/4160)) – _Reported by The University of Kansas, Museu de Ciències Naturals de Barcelona, and others_
- Fixed an issue that resulted in crashing when querying 'Created By' or 'Modified By' on an Agent record ([#3752](https://github.com/specify/specify7/pull/3752)) – _Requested by Fish and Wildlife Research Institute and others_
- Fixed an infinite loop when entering 'Browse in Forms' ([#4074](https://github.com/specify/specify7/pull/4074)) – _Reported by The University of Kansas_
- Fixed an issue where URL routing with `bycatalog` did not switch collections ([#3452](https://github.com/specify/specify7/pull/3452))
- In basic view, queries now scroll to the added query line ([#4057](https://github.com/specify/specify7/pull/4057))

## [7.9.1](https://github.com/specify/specify7/compare/v7.9.0...v7.9.1) (19 October 2023)

### Added

- Added an "Attachment Gallery" for records with more than one attachment ([#3624](https://github.com/specify/specify7/pull/3624))
- Added an all-new "[Tree Split Viewer](https://speciforum.org/t/trees-in-specify-7/534#split-tree-viewer-split_-11)", supporting both horizontal and vertical splits, syncing, and more ([#3969](https://github.com/specify/specify7/pull/3969) – _Requested by RBGE, UT Austin, and others_)
  - This helps with performing synonymy, moves and merging nodes in large trees
  - New icons for tree actions and customization have been added
- Made full name updates on tree changes more efficient ([#3175](https://github.com/specify/specify7/pull/3175))
- Added a "Clear All" button in the notifications dialog ([#3893](https://github.com/specify/specify7/pull/3893))
- Added the ability to switch to 'Basic View' and 'Hide Field Mapper' in embedded query dialogs ([#3850](https://github.com/specify/specify7/pull/3850))
- A search box has been added to the home screen ([#3835](https://github.com/specify/specify7/pull/3835))
- Added automatic tests for `useBooleanState` hook ([#4021](https://github.com/specify/specify7/pull/4021))
- Proudly added new SCC Founding Partners to the About dialog ([#4040](https://github.com/specify/specify7/pull/4040))
  - Muséum d'Histoire Naturelle Geneva (Switzerland)
  - Consejo Superior de Investigaciones Científicas (Spain)

### Changed

- Disabled transparent background in tree headings ([#3460](https://github.com/specify/specify7/pull/3460))
- Added a maximum height for attachment image previews ([#3390](https://github.com/specify/specify7/pull/3390))
- Improved Security and Accounts user interface ([#3778](https://github.com/specify/specify7/pull/3778))
- Added a ring around color pickers ([#3779](https://github.com/specify/specify7/pull/3779))
- Removed contractions in error message ([#3978](https://github.com/specify/specify7/pull/3978))
- Relative dates now refresh every second ([#3845](https://github.com/specify/specify7/pull/3845))

### Fixed

- Stopped the `Create CSV` export function from breaking when commas are included in the records. ([#3946](https://github.com/specify/specify7/pull/3946) – _Reported by AAFC_)
  - Added separators in strings to avoid confusion with export separator
- Fixed form padding and rounded corners on forms in Firefox ([#3827](https://github.com/specify/specify7/pull/3827))
- Users are no longer prompted to save after only selecting an input field ([#4025](https://github.com/specify/specify7/pull/4025))
- Text area fields in the Agent Merging can now only be expanded vertically ([#3916](https://github.com/specify/specify7/pull/3916))
- Specify now enables the `Set Collections` button when user is set as a Specify 6 admin ([#3755](https://github.com/specify/specify7/pull/3755) – _Requested by CSIRO, NMSU, and others_)
- Results table in the Query Builder will no longer show if all fields are hidden ([#3852](https://github.com/specify/specify7/pull/3852))
- `Export to CSV` button is now hidden when no fields are displayed ([#3848](https://github.com/specify/specify7/pull/3848))
- When creating an interaction, preparations will now show a count of 0 instead of "NaN" when the count is not defined ([#4006](https://github.com/specify/specify7/pull/4006))
- Add warning dialog when no prep available in disposal ([#4030](https://github.com/specify/specify7/pull/4030))
- Improved notification fetching performance by only fetching newly added notifications
  ([#3346](https://github.com/specify/specify7/pull/3346))
- Fixed an issue causing forms to shift while browsing in forms ([#3927](https://github.com/specify/specify7/pull/3927))
- Constrained the size of the side menu in the Security and Accounts panel for better compatibility with narrow/small screens ([#3914](https://github.com/specify/specify7/pull/3914))
- Data Set transferring link now opens in a new tab ([#4024](https://github.com/specify/specify7/pull/4024))

## [7.9.0](https://github.com/specify/specify7/compare/v7.8.13...v7.9.0) (25 September 2023)

Specify 7.9 is a major update, introducing the new **Statistics Page**, **Agent Merging**, **Basic Query View**, and numerous behind the scenes improvements and bug fixes. [Learn more](https://speciforum.org/t/specify-7-9-release-announcement/1308).

### Added

- [Statistics page](https://speciforum.org/t/statistics-panel-for-specify-7/828) ([#501](https://github.com/specify/specify7/issues/501), [#3760](https://github.com/specify/specify7/issues/3760), [#3662](https://github.com/specify/specify7/issues/3662), [#3687](https://github.com/specify/specify7/issues/3687), [#3722](https://github.com/specify/specify7/issues/3722), [#3670](https://github.com/specify/specify7/issues/3670) _– Requested by CSIRO, CSIC, NHMD, SDSU, The University of Michigan, TERN, KU, Muséum d'histoire naturelle Genève, Cleveland Museum, and many others_)
- [Agent merging](https://speciforum.org/t/record-merging-in-specify-7/939/9) ([#3864](https://github.com/specify/specify7/pull/3864), [#3887](https://github.com/specify/specify7/issues/3887), [#3832](https://github.com/specify/specify7/pull/3832), [#3818](https://github.com/specify/specify7/pull/3818), [#3894](https://github.com/specify/specify7/pull/3894), [#3855](https://github.com/specify/specify7/pull/3855), [#3846](https://github.com/specify/specify7/pull/3846), [#3822](https://github.com/specify/specify7/issues/3822), [#3818](https://github.com/specify/specify7/pull/3818), [#3842](https://github.com/specify/specify7/pull/3842), [#3838](https://github.com/specify/specify7/pull/3838), [#3825](https://github.com/specify/specify7/pull/3825), [#3809](https://github.com/specify/specify7/pull/3809), [#3474](https://github.com/specify/specify7/pull/3474) _– Requested by RBGE, AAFC-AAC, CSIRO, CSIC, The University of Michigan, and many others_)
- Simple query interface ([#2479](https://github.com/specify/specify7/issues/2479) _– Requested by Muséum d'histoire naturelle Genève_)
- The field mapper can now be hidden in query dialogs ([#3745](https://github.com/specify/specify7/issues/3745))
- The Specify logo now reflects the custom color chosen in User Preferences ([#2210](https://github.com/specify/specify7/issues/2210))
- Dismissible errors are now shown as 'toasts', allowing the user to dismiss warnings ([#2957](https://github.com/specify/specify7/issues/2957))
- Major improvements and refactoring of all business rules ([#2924](https://github.com/specify/specify7/issues/2924))
  - Implemented a uniqueness rule system that is respected by the frontend and backend
  - Created a new `type` for Uniqueness Rules
  - Allow users to safely dismiss business rule errors
  - Created and improved business rule automatic tests
- Added the ability for users to change the attachment preview mode between full resolution and thumbnails ([#3391](https://github.com/specify/specify7/issues/3391) _– Requested by New Mexico State University Herbarium_)
- Subviews visualized as buttons will now have a highlighted ring around the button to indicate records exist ([#2326](https://github.com/specify/specify7/issues/2326) _– Requested by Muséum d'histoire naturelle Genève_)
- Results can now be exported to CSV from the query dialog ([#3616](https://github.com/specify/specify7/issues/3616))
- Miscellaneous localization improvements on behalf of Weblate ([#4003](https://github.com/specify/specify7/pull/4003))
- The deletion blocker dialog has been overhauled, allowing uses to review a comprehensive list of records obstructing deletion ([80087a2](https://github.com/specify/specify7/commit/80087a29f4547c5c9fbd9ca37fd40309241af3fb))

### Changed

- MariaDB 10.11 is now the recommended DBMS and the `docker-compose` file has been updated accordingly ([#3743](https://github.com/specify/specify7/issues/3743))
- The button to go to the top of a query has been changed from `Edit Sp Query` to an arrow icon
- The navigation menu now is dark in both dark and light mode ([#3554](https://github.com/specify/specify7/issues/3554))
- The Specify logo has been updated with a transparent background ([#2210](https://github.com/specify/specify7/issues/2210))
- App resources can now be edited, saved, and created in full screen view ([#3768](https://github.com/specify/specify7/issues/3768))
- Query lines now are scrollable horizontally on narrow windows ([#3945](https://github.com/specify/specify7/pull/3945))
- Query item ordering buttons have been removed on narrow windows, instead, drag and drop is encouraged ([#3945](https://github.com/specify/specify7/pull/3945))
- Query items in detailed view now are wrapped on narrow windows ([#3877](https://github.com/specify/specify7/pull/3877))
- Atomic save is now used to check for integrity errors when merging records ([#3802](https://github.com/specify/specify7/issues/3802))
- The 'Browse In Forms', 'Create Record Set', and 'GeoMap' buttons will no longer display if the query returns no results ([#3796](https://github.com/specify/specify7/issues/3796))
- Improved instructions for running Django migrations ([#3626](https://github.com/specify/specify7/issues/3626))
- Subviews are no longer centered vertically by default and customization options have been added ([#2108](https://github.com/specify/specify7/issues/2108))
- Buttons are now right-aligned in toolbars instead of centered ([#3681](https://github.com/specify/specify7/issues/3681))

### Fixed

- Solved an issue with display formatters and aggregators that resulted in an incorrect count when calculating statistics ([db7f014](https://github.com/specify/specify7/commit/db7f0140c5d47cf714f76a1a8ea39f6024e79195))
- The button that creates new record sets when working in a temporary set of records now shows 'Creating new record' on hover rather than 'newRecordSet'
- Taxon records now will be marked as accepted if there is no accepted taxon given when saved ([2c2faa9e9](https://github.com/specify/specify7/commit/2c2faa9e9))
- Fixed Loan Return Preparation counts being calculated incorrectly ([#3981](https://github.com/specify/specify7/issues/3981) _– Reported by CSIRO_)
- Business rule automatic tests have been rewritten to ensure the order of operations are correct ([#3792](https://github.com/specify/specify7/pull/3792))
- The `uniqueIdentifier` field is now globally unique in the Collection Object, Collecting Event, and Locality tables.
- Proper scoping is now used for pick lists defined on a table or field from a table ([#3901](https://github.com/specify/specify7/issues/3901) _– Reported by The University of Michigan_)
- The `ordinal` field now is automatically set by a backend business rule if none is provided ([#3788](https://github.com/specify/specify7/issues/3788))
- Added uniqueness constraints for Accession Agent on Repository Agreement ([#133](https://github.com/specify/specify7/issues/133)).
- Resolved an issue where navigating between records in record sets displayed a warning indicating that the record was not saved. ([#3259](https://github.com/specify/specify7/issues/3259))
- Fixed hidden locality fields being added when sorting columns via the query results table ([#3725](https://github.com/specify/specify7/issues/3725), [#3733](https://github.com/specify/specify7/issues/3733), [#3683](https://github.com/specify/specify7/issues/3683))
- Button sizes in the WorkBench are now unified ([#3727](https://github.com/specify/specify7/pull/3727))
- Fixed a bug encountered when querying just the (formatted) table record in some cases ([#3721](https://github.com/specify/specify7/issues/3721))
- Fixed some cases when buttons are not centered ([b07c6d5](https://github.com/specify/specify7/commit/b07c6d5644ecde060c8a0a82c1c3ac8fe288f011))
- Text in dark mode buttons no longer is too bright upon hover ([eac4e7e](https://github.com/specify/specify7/commit/eac4e7e589af48efe1c7b1563dd8ccf592fcb685))

## [7.8.13](https://github.com/specify/specify7/compare/v7.8.12...v7.8.13) (5 July 2023)

### Changed

- The first field on any form is now "focused" by default when viewing a new form or subview ([#1543](https://github.com/specify/specify7/issues/1543) – _Requested by KU and others_)
- Editing Preparation Type now shows available options from the pick list form.
- The front-end limit on the number of pick list items has been removed ([#3482](https://github.com/specify/specify7/issues/3482)).

### Fixed

- WorkBench errors are now reported and navigable properly ([#3635](https://github.com/specify/specify7/issues/3635))
- Tree button states now properly reset when switching between trees ([#3578](https://github.com/specify/specify7/issues/3578))
- Pressed buttons no longer resemble disabled buttons ([#3547](https://github.com/specify/specify7/issues/3547))
- "Find Usages" button is no longer available when creating a new record ([#3549](https://github.com/specify/specify7/issues/3549))

### Added

- Alternative text has been added for the attachment preview and a new label has been added for the "Share Record" box ([#2615](https://github.com/specify/specify7/issues/2615), [#967](https://github.com/specify/specify7/issues/967), [#987](https://github.com/specify/specify7/issues/987))

## [7.8.12](https://github.com/specify/specify7/compare/v7.8.11...v7.8.12) (13 June 2023)

### Added

- Collection Object Relationships can now be uploaded in the WorkBench ([#3089](https://github.com/specify/specify7/issues/3089) _- Requested by CSIRO and others_)
- The language picker on the login screen now has a "Language" subheading above, consistent with username and password ([#3530](https://github.com/specify/specify7/issues/3530))
- The new `[intert]` attribute has been added to dialogs to help with accessibility and focusability in browsers for dialogs ([#2618](https://github.com/specify/specify7/issues/2618))
- Specify Network is now integrated into Specify 7! ([#2265](https://github.com/specify/specify7/issues/2265), [#3064](https://github.com/specify/specify7/issues/3064))
- Button colors in the interface can now be customized application-wide ([#2091](https://github.com/specify/specify7/issues/2091) _- Requested by CSIRO and others_)
- The Spanish localization has been improved thanks to Iñigo Granzow de la Cerda at CSIC! ([#3469](https://github.com/specify/specify7/pull/3469))
- "Skeleton loaders" have been added to improve the user experience when waiting for items to load in place of dialogs ([#2998](https://github.com/specify/specify7/issues/2998))
- Institutions can now be added to the navigation menu ([#2100](https://github.com/specify/specify7/issues/2100))

### Changed

- Small buttons now are darker when hovered over in light mode and lighter when hovered over in dark mode. These buttons were previously orange. ([#3543](https://github.com/specify/specify7/pull/3543))
- When using the attachment viewer, the hide form button now has a different value based on whether the form is displayed or not. ([#3479](https://github.com/specify/specify7/issues/3479))
- The paginator now uses proper icons for the navigation arrows. ([#3536](https://github.com/specify/specify7/issues/3536))
- "Express Search" is now known as "Simple Search" to be consistent with Specify 6.

### Fixed

- Console errors caused by exiting query builder have been removed ([#3523](https://github.com/specify/specify7/issues/3523))
- Auto-generated tree queries are no longer missing the second quote when using the English language ([#3126](https://github.com/specify/specify7/issues/3126))
- Export to CSV now respects the selected rows ([#2348](https://github.com/specify/specify7/issues/2348) _– Reported by CSIRO_)
- App resources can now be edited on narrow screens ([#3437](https://github.com/specify/specify7/issues/3437))
- When viewing interaction-based data forms, Interactions is now highlighted in the navigation menu ([#3459](https://github.com/specify/specify7/issues/3459))

## [7.8.11](https://github.com/specify/specify7/compare/v7.8.10...v7.8.11) (17 May 2023)

### Added

- Records are now navigable using a paginator after creating new records in the same data entry session ([#511](https://github.com/specify/specify7/issues/511) – _Requested by many users_)
- A new attachment picker has been added for choosing attachments stored on the asset server ([#2999](https://github.com/specify/specify7/issues/2999))
- German (Switzerland) has been added to our localization platform, [Weblate](https://speciforum.org/t/get-started-with-specify-7-localization/956/5) ([#3455](https://github.com/specify/specify7/pull/3455) – _Requested by NMBE_)

### Changed

- Action buttons that are opposite to the main user actions when a dialog is opened have been moved to the left side in dialogs ([#2620](https://github.com/specify/specify7/pull/3345))
- Users can no longer query the "root" node of a tree ([#3442](https://github.com/specify/specify7/issues/3442))

### Fixed

- When adding an unassociated preparation to a loan, the add dialog will now disappear ([#2164](https://github.com/specify/specify7/issues/2164))
- Draggable query lines are no longer displayed behind the dialog ([#3279](https://github.com/specify/specify7/issues/3279))
- Spaces are now enterable anywhere in the coordinates plugin on the Locality form ([#3354](https://github.com/specify/specify7/issues/3354) – _Reported by The University of Texas at Austin_)
- Collection Object Relationship plugins no longer display a false loading indicator ([#3294](https://github.com/specify/specify7/issues/3294))
- Circular mappings are now removed in the WorkBench automapper unless the table is self-referential ([#888](https://github.com/specify/specify7/issues/888) – _Requested by many users_)
- Loans can now be created after invalid identifiers are added without reopening the creation dialog ([#2280](https://github.com/specify/specify7/issues/2280))
- Modern tooltips no longer display on top of the contents in query combo boxes ([#3401](https://github.com/specify/specify7/issues/3401) – _Reported by Royal Botanic Gardens Edinburgh_)
- Creating new loans now works as expected ([#3397](https://github.com/specify/specify7/issues/3397), [#3462](https://github.com/specify/specify7/issues/3462), [#3453](https://github.com/specify/specify7/issues/3453), [#3486](https://github.com/specify/specify7/issues/3486) – _Reported by Virginia Institute of Marine Science_)

## [7.8.10](https://github.com/specify/specify7/compare/v7.8.9...HEAD) (1 May 2023)

### Added

- Add support for relative dates in full date queries (Queries using relative dates will not be visible in Specify 6 'Saved Queries'. By default, they will appear in 'Other Queries'.
- Add support for picking the Current User as name in queries that end with Specify User (Queries using Current User will not be Specify 6 'Saved Queries'. By default, they will appear in 'Other Queries'.

### Fixed

- Available resources for creating are now properly scoped
- A minor visual glitch in Auto Complete Input Box has been fixed for slower machines

## [7.8.9](https://github.com/specify/specify7/compare/v7.8.8...v7.8.9) (4 April 2023)

### Added

- Drag and dropping items in a query has been added again (after being removed in 7.7) ([#1282](https://github.com/specify/specify7/issues/1282))
- A bulk preparation count can now be specified when creating a new interaction record ([#2549](https://github.com/specify/specify7/issues/2549))
- You can now link to a specific table in the data model or user preferences category ([#2898](https://github.com/specify/specify7/issues/2898))

### Fixed

- Scroll bars now appear in all dialogs ([#3228](https://github.com/specify/specify7/issues/3228) - _Reported by several institutions_)
- An issue preventing some users from creating a record set from scratch has been resolved ([#3124](https://github.com/specify/specify7/issues/3124) – _Reported by The Ohio State University_)
- An issue preventing some user forms not displaying has been resolved ([#3165](https://github.com/specify/specify7/pull/3165))
- The paginator is now right-aligned ([#3101](https://github.com/specify/specify7/issues/3101))
- Blank fields in a table format are now trimmed instead of using a space character ([#2333](https://github.com/specify/specify7/issues/2333))
- When querying on a record set, the context is now preserved when the query is saved ([#2977](https://github.com/specify/specify7/issues/2977))
- When a query is deleted, the user is now sent back to the home page ([#2580](https://github.com/specify/specify7/issues/2580))
- When a record set is deleted, links to an item in a record set now redirect to the original record ([#2558](https://github.com/specify/specify7/issues/2558))
- Taxon tiles now resize when the browser window is resized ([#2235](https://github.com/specify/specify7/issues/2235))
- Contrast issues for items in the WorkBench have been resolved ([#3212](https://github.com/specify/specify7/issues/3212))
- Contrast and styling has been improved for checkboxes and radio buttons ([#1658](https://github.com/specify/specify7/issues/1658))
- A redundant scroll bar in the schema config has been removed ([#3167](https://github.com/specify/specify7/issues/3167))

### Changed

- When creating a new record set, only the Name field is now visible ([#2782](https://github.com/specify/specify7/issues/2782))
- More collections are now visible when selecting a collection upon login ([#2588](https://github.com/specify/specify7/issues/2588) – _Requested by the University of Michigan_)

## [7.8.8](https://github.com/specify/specify7/compare/v7.8.7.1...v7.8.8) (20 March 2023)

### Added

- A new warning for attachments that are too large to upload has been
  added ([#729](https://github.com/specify/specify7/issues/729))
- A webpack visualizer has been added for development purposes ([#3119](https://github.com/specify/specify7/pull/3119))

### Fixed

- "Export to KML" functionality has been returned ([#3088](https://github.com/specify/specify7/issues/3088) - _Reported
  by CSIRO_)
- Fixed issue that prevented some users from merging items in the
  trees ([#3133](https://github.com/specify/specify7/pull/3133) - _Reported by RBGE and AAFC_)
- Display issues preventing the "Name" field from displaying in the Security & Accounts panel has been resolved
  - ([#3140](https://github.com/specify/specify7/issues/3140) - _Reported by SAIAB_)
- Record sets can no longer have a negative index value ([#3033](https://github.com/specify/specify7/issues/3033))
- The color picker is now correctly positioned in Safari ([#2215](https://github.com/specify/specify7/issues/2215))
- The default export delimiter is once again "Comma" instead of "
  Tab" ([#3106](https://github.com/specify/specify7/issues/3106) - _Reported by FWRI_)
- Fixed some app resources not displaying due to a scoping bug ([#3014](https://github.com/specify/specify7/issues/3104)
  - _Reported by SAIAB_)
- System information is now stored in the stack
  trace ([5be8ece](https://github.com/specify/specify7/commit/5be8ece6cd5937354622b9efae162a9cd7aeb329))
- Header overflowing has been resolved in the App Resources
  viewer ([#3103](https://github.com/specify/specify7/issues/3103))

## [7.8.7.1](https://github.com/specify/specify7/compare/v7.8.7...v7.8.7.1) (3 March 2023)

### Fixed

- Resolved an issue with plugins being rendered as read-only ([#3076](https://github.com/specify/specify7/issues/3076))
- "Year" in the date picker now requires the correct format ([#3075](https://github.com/specify/specify7/issues/3075))

## [7.8.7](https://github.com/specify/specify7/compare/v7.8.6...v7.8.7) (1 March 2023)

### Added

- Attachments now have a dynamic preview when viewed that includes the ability
  to download, open in a new tab, or view the record the attachment is
  associated with. This new implementation now uses the form associated with the
  attachment
  table to allow setting defaults in the form definition (useful for `isPublic`
  or `License`
  information) ([#2787](https://github.com/specify/specify7/issues/2787)) –
  _Requested by Gothenburg and others_
- Date fields can now be directly pasted into and relative date input is now
  accepted ([#2845](https://github.com/specify/specify7/issues/2845))
  - Relative dates can be entered by double clicking on a date field and then typing
    `today - 5 days` or a similar input with plus or minus the count of days,
    weeks, months, or years
- External image URLs can now be used for buttons or separator icons on the
  forms ([#3032](https://github.com/specify/specify7/issues/2095))
- The query export delimiter can now be
  configured ([#2849](https://github.com/specify/specify7/issues/2849)) –
  _Requested By Natural History Museums of Denmark_
- Time remaining for WorkBench validation and uploading is now
  shown ([#3058](https://github.com/specify/specify7/pull/3058)) - _Requested by
  CSIRO_
- Added a `CITATION.tff` file to allow users and researchers to cite Specify
  when publishing or referencing the
  software ([#3067](https://github.com/specify/specify7/pull/3067))
- The Specify data model can now be downloaded as
  XML ([#2594](https://github.com/specify/specify7/issues/2594))
- The Specify data model can now be
  printed ([#2988](https://github.com/specify/specify7/issues/2988))

### Changed

- Dialogs now remember their position when resized
  ([#2691](https://github.com/specify/specify7/commit/1b5e1863c397387bf9ecb83cd660de0f48ee6ecb))
- Strict mode for regular expressions is no longer enforced for user-submitted
  regex ([#3042](https://github.com/specify/specify7/pull/3042)) - _Reported by
  CSIRO_
- The max year accepted in any date field is now limited to
  9999 ([#3036](https://github.com/specify/specify7/pull/3036)) – _Reported by
  Agriculture and Agri-Food Canada_
- Non-docker installation instructions have been
  improved ([#3043](https://github.com/specify/specify7/pull/3043)) – _Requested
  by University of Florida_
- A WorkBench row with all matched records will no longer be highlighted as a
  new record ([#2966](https://github.com/specify/specify7/issues/2966))

### Fixed

- Fixed the inability to create new agents from the query combobox in the
  Security & Accounts
  panel ([#2696](https://github.com/specify/specify7/issues/2696)) – _Reported
  By SAIAB, Natural History Museums of Denmark, and others_
- Collectors are now sorted by `orderNumber` instead of `CollectorID`, matching
  the Specify 6
  behavior ([#2981](https://github.com/specify/specify7/issues/2981)) –
  _Reported by Agriculture and Agri-Food Canada_
- Paleo Context and other -to-one resources are now correctly stored upon
  save ([#2785](https://github.com/specify/specify7/issues/2785)) - _Reported by
  KU, The Ohio State University, and others_
- Resolved unexpected behavior regarding tooltips introduced in the previous
  release. Tooltips now trigger and dismiss as
  expected ([#3060](https://github.com/specify/specify7/pull/3060))
- Query combo boxes are now enabled for all tables even when type search is not
  defined ([#3047](https://github.com/specify/specify7/issues/3047))
- Queries exported from one user and imported on another user's account no
  longer duplicates the import on both
  accounts ([#3020](https://github.com/specify/specify7/issues/3020))

## [7.8.6](https://github.com/specify/specify7/compare/v7.8.5...v7.8.6) (22 February 2023)

### Changed

- Top menu has been redesigned. It looks better, takes less space and offers
  more customization options - you can change menu position, or order of menu
  items. [More details](https://speciforum.org/t/seeking-feedback-new-vertical-navigation-menu/970) ([#2820](https://github.com/specify/specify7/issues/2820))
- Instead of using default browser tooltips, Specify now displays modern
  tooltips - they are easier to read thanks to larger font-size and are easier
  to trigger. Plus, they even work on touch screen devices and you can
  copy/paste text from
  them. ([#3002](https://github.com/specify/specify7/pull/3002))
- Updated back-end
  dependencies ([#1915](https://github.com/specify/specify7/pull/1915))
- Make form parsing much more forgiving to
  mistakes ([#2666](https://github.com/specify/specify7/issues/2666), [#2716](https://github.com/specify/specify7/pull/2716))
- The deletion dialog now shows a name of the resource you are about to delete
  for extra
  confirmation ([#2854](https://github.com/specify/specify7/issues/2854)) -
  _Requested by The University of Michigan_
- Improved French localization - thanks to @heathercole
- Improved Ukrainian localization - thanks to @Kefir2105
- Jump to tree node's parent after
  deletion ([#2781](https://github.com/specify/specify7/issues/2781)) - _Requested by AAFC_
- Don't allow adding duplicate Collection
  Relationships ([#2987](https://github.com/specify/specify7/issues/2987)) -
  _Requested by CSIRO_

### Added

- Add indicator in page title if there are unsaved
  changes ([#1685](https://github.com/specify/specify7/issues/1685))
- Reports dialog now shows an icon for base table report belongs
  to ([#1109](https://github.com/specify/specify7/issues/1109)) - _Requested by University of Michigan_
- Add support for restricting min length and max length of a text field on a
  form ([#2022](https://github.com/specify/specify7/issues/2022))
- Show the ID field name and table scope in schema
  viewer ([#2080](https://github.com/specify/specify7/issues/2080))
- Add easy way to show only dependent/independent relationships in schema
  viewer ([#2855](https://github.com/specify/specify7/issues/2855))
- Add an indicator if user lost internet connectivity to prevent data
  loss ([#2711](https://github.com/specify/specify7/issues/2711))
- Warn when importing a query that has hidden
  fields ([#1318](https://github.com/specify/specify7/issues/1318))
- Warn when opening a query that has fields without read
  access ([#1661](https://github.com/specify/specify7/issues/1661))

### Fixed

- Fixed inability to print pages that have scroll
  bars ([#2820](https://github.com/specify/specify7/issues/2820))
- Fix formatted dates in XLSX data sets not always being imported
  correctly ([#2027](https://github.com/specify/specify7/issues/2027)) - _Reported by CSIRO and others_
- Maintain cell height for large text fields in grid
  view ([#2765](https://github.com/specify/specify7/pull/2765)) - Fixed by
  @cdamyx
- Fixed contrast issues with buttons in Query
  Builder ([#2611](https://github.com/specify/specify7/issues/2611)) - Fixed by
  @cdamyx

### Security

- Make opening links in new tab
  safer ([#2600](https://github.com/specify/specify7/issues/2600))

## [7.8.5](https://github.com/specify/specify7/compare/v7.8.4...v7.8.5) (31 January 2022)

### Added

- Taxon Author can now be displayed in the tree
  viewer ([#1121](https://github.com/specify/specify7/issues/1121)) - _Requested
  by Geneva, New Mexico, Unitec, Agriculture and Agri-Food Canada, CSIRO, RBGE
  and many others_
- After a WorkBench upload, creation of a Record Set is now
  optional ([#1848](https://github.com/specify/specify7/issues/1848)) -
  _Requested by Auburn_
- Spanish localization has been improved - thanks
  to [@gallegonovato](https://github.com/gallegonovato) ([commits](https://github.com/specify/specify7/commits?author=gallegonovato)).
  If you would like to contribute too,
  please [see the instructions](https://speciforum.org/t/get-started-with-specify-7-localization/956)
- To be more security conscious, Specify 7 source code is now regularly scanned
  by GitHub's CodeQL tool, which is designed to find security
  vulnerabilities ([commit](https://github.com/specify/specify7/commit/9465b9e0972fcc7b03cfa1aadf50cc1a20749ee9))
- Added a "Collapse All" button to tree
  viewer ([#2050](https://github.com/specify/specify7/issues/2050)) - _Requested
  by CSIRO_

### Changed

- Data Model viewer has been redesigned to work better with printing the page
  and to support `Ctrl+F` across fields in different
  tables, along with other usability
  improvements ([#2855](https://github.com/specify/specify7/issues/2855))
- Low resolution PNG table icons have been replaced with modern SVG icons. For
  most tables the new icons look similar. Attachments icons have been modified
  to make text more
  readable. ([#2368](https://github.com/specify/specify7/issues/2368))
- Large text fields in grid view now maintain consistent
  height ([#2765](https://github.com/specify/specify7/issues/2765)) - Fixed by
  @cdamyx

### Fixed

- Permissions for dependent resources now cascade like
  expected ([#2007](https://github.com/specify/specify7/issues/2007))
- Lines in remote prefs that follow a commented out line were not parsed
  correctly. This is now
  fixed ([commit](https://github.com/specify/specify7/commit/91b80b709fe4bd8a546a7c4d756df91de17fff88))
- Fixed values that start with a number (`5A`) being incorrectly coerced into a
  number (`5`) (for visual purposes
  only) ([#2805](https://github.com/specify/specify7/issues/2805)) - _Reported
  by RBGE_
- Fixed the `(formatted)` column in query results not having a table
  icon ([#2536](https://github.com/specify/specify7/issues/2536))
- All references to table names anywhere in the interface are now using the
  table name you chose in the schema
  configuration ([#2420](https://github.com/specify/specify7/issues/2420)
  and [commit](https://github.com/specify/specify7/commit/a579909285a7c5b35dc1d32cd99f4919f654a688)) -
  _Reported by RGBE_

## [7.8.4](https://github.com/specify/specify7/compare/v7.8.3...v7.8.4) (18 January 2023)

### Added

- A new preference has been added allowing users to add children to synonymized
  parents as well as synonymizing nodes
  with children ([#751](https://github.com/specify/specify7/issues/751)
  – [Instructions](https://speciforum.org/t/enable-creating-children-for-synonymized-nodes/987/4) –
  _Requested by FWRI, CSIRO, AAFC, RBGE, Ville de Genève, and more_)
- Added a Specify crash report visualizer. The tool is mostly for
  internal use, but can be helpful for system administrators. See
  [#2829](https://github.com/specify/specify7/pull/2829) for more
  information

### Changed

- `500 error occurred` messages have been replaced by useful error
  dialogs ([#108](https://github.com/specify/specify7/issues/108), [#2668](https://github.com/specify/specify7/issues/2668)
  – _Requested by many institutions_)
  - Error responses from the backend have been improved dramatically for
    environments not using debug mode. Errors
    from MySQL, Django, and other back-end components will now be displayed
    outside of debug mode showing the
    ExceptionType, message, and StackTrace in a format that can assist on-site
    IT and collection administrators in
    discovering and solving configuration problems.
- Introduced a new Specify favicon and icons for a variety of
  devices ([#2752](https://github.com/specify/specify7/pull/2752))
- Small beauty improvements have been made, adding shadows and lighter borders
  to fields throughout
  Specify ([#2773](https://github.com/specify/specify7/pull/2773))
- The Delete button has been moved to the Data Set Metadata menu in the
  WorkBench ([#2755](https://github.com/specify/specify7/pull/2755))
- Languages that have incomplete localization can be selected after a warning
  for use in
  Specify ([#2790](https://github.com/specify/specify7/pull/2790))
- When no attachment server is present, you can no longer attempt to upload
  files ([#2585](https://github.com/specify/specify7/issues/2585) - _Reported by
  The University of Michigan_)
- Interactions table names are now
  dynamic ([#2420](https://github.com/specify/specify7/issues/2420) – _Requested
  by
  RBGE_)
- Specify now ignores synonymized nodes when checking the tree
  structure ([#2707](https://github.com/specify/specify7/issues/2707) – Reported
  by The University of Michigan)

### Fixed

- Queries exported to CSV now use the field label as a heading rather than the
  field's string
  ID ([#1575](https://github.com/specify/specify7/issues/1575) – _Reported by
  FWRI, CSIRO, RBGE, and many more_)
- Exporting a query on a record set now is scoped to the record set query
  results ([#2761](https://github.com/specify/specify7/issues/2761) – _Reported
  by CSIRO_)
- The print icon now matches other button's appearance in the GeoMap
  viewer ([#2764](https://github.com/specify/specify7/pull/2764))
- Available collections are now only fetched once rather than
  twice ([#2770](https://github.com/specify/specify7/pull/2770))
- Separator icons now display correctly on the
  forms ([#2074](https://github.com/specify/specify7/issues/2074))
- Exporting the data model to TSV now is exported
  properly ([#2815](https://github.com/specify/specify7/issues/2815))

## [7.8.3](https://github.com/specify/specify7/compare/v7.8.2...v7.8.3) (9 January 2023)

This update includes many bug fixes in addition to laying the groundwork for
Specify's UI to support Spanish, French,
Ukranian, and many more languages. If you are interested in helping support our
localization effort, please see our
guide
on \* \*[Getting Started with Specify 7 Localization](https://speciforum.org/t/get-started-with-specify-7-localization/956)
\*\*
and contact us
at [support@specifysoftware.org](mailto:support@specifysoftware.org) if you have
any questions or would
like to help translate to a language we do not yet support.

### Changed

- Global Prefs and Remote User Prefs are now differentiated in the App Resources
  viewer ([#2430](https://github.com/specify/specify7/issues/2430))
- Usernames are no longer automatically capitalized in the navigation menu
- Language codes now appear next to the language
  name ([#1903](https://github.com/specify/specify7/issues/1903))
- Empty record sets now inform the user that it cannot be opened in read-only
  mode ([#2698](https://github.com/specify/specify7/issues/2698))

### Fixed

- Exchange In, Exchange Out, and Disposal attachments now function
  properly ([#2525](https://github.com/specify/specify7/issues/2525) -
  _Requested by RBGE_)
- GeoMap full screen icon now conforms to rounded corner
  preference ([#2506](https://github.com/specify/specify7/issues/2506))
- Fixed app resource creation being blocked because of it trying to get an
  invalid field

### Updated

- Updated the copyright year to 2023

## [7.8.2](https://github.com/specify/specify7/compare/v7.8.1...v7.8.2) (29 December 2022)

Specify 7 is now integrated with
[Weblate](https://hosted.weblate.org/projects/specify-7/) - a continuous
localization service. This paves the way for supporting dozens of languages in
Specify 7. We will be adding Spanish and French localization in near future.

Additionally, specify now includes the ability to store different
collections' assets in separate folders.
([#1056](https://github.com/specify/specify7/issues/1056#issuecomment-1368093439) -
_Requested By
NHMD_)

[More information](https://speciforum.org/t/get-started-with-specify-7-localization/956)

## [7.8.1](https://github.com/specify/specify7/compare/v7.8.0...v7.8.1) (13 December 2022)

### Changed

- Attachments now uses a photo icon instead of a
  link ([#2530](https://github.com/specify/specify7/issues/2530))
- Animated shadows are now used when viewing attachments

### Fixed

- The log in button now operates correctly when accessing the database via an
  anonymous user ([#2651](https://github.com/specify/specify7/issues/2651))

## [7.8.0](https://github.com/specify/specify7/compare/v7.7.5...v7.8.0) (13 December 2022)

This update introduces a new Form “Meta Menu”, reimplements the App Resource
Editor, introduces spatial search in the Query Builder, adds numerous usability
improvements and fixes many bugs.

[Full Release Notes](https://speciforum.org/t/specify-7-8-release-notes/)

[Full List of Improvements](https://github.com/specify/specify7/milestone/27?closed=1)

[List of internal bug fixes](https://github.com/specify/specify7/milestone/28)

## [7.7.5](https://github.com/specify/specify7/compare/v7.7.4.1...v7.7.5) (17 October 2022)

### Fixed

- Fix query result table formatting to use correct
  formatter ([#2271](https://github.com/specify/specify7/pull/2271))
- Fix DatePicker not allowing to change
  precision ([#2323](https://github.com/specify/specify7/pull/2323))

## [7.7.4.1](https://github.com/specify/specify7/compare/v7.7.4...v7.7.4.1) (12 October 2022)

### Fixed

- Fix an infinite fetch loop in
  FormTable ([#2309](https://github.com/specify/specify7/issues/2309))

## [7.7.4](https://github.com/specify/specify7/compare/v7.7.3...v7.7.4) (12 October 2022)

### Added

- Collection Relationships can now be uploaded though WorkBench
  Plugin ([#2043](https://github.com/specify/specify7/pull/2043)) - _Requested
  by CSIRO_
- Allow customizing the delimiter when entering the list of catalog
  numbers when creating a new interaction
  ([#2190](https://github.com/specify/specify7/issues/2190)) - _Requested by
  CSIRO_

### Changed

- Having invalid query search parameters no longer prevents from running
  the query ([#2185](https://github.com/specify/specify7/issues/2185)) - _
  Requested by CSIRO_
- Pick List size limit is no longer enforced
  ([#1025](https://github.com/specify/specify7/issues/1025)) -
  _Requested by RGBE and others_

### Fixed

- Fix for query builder not allowing "in" filter on numeric fields
  ([#2115](https://github.com/specify/specify7/issues/2115))
- Using invalid field names in checkboxes no longer breaks the form
  ([#2194](https://github.com/specify/specify7/issues/2194))
- Fix Query Combo Box displaying "Add" for users that don't have
  permission to create related record
  ([#2216](https://github.com/specify/specify7/issues/2216))
- Fix error when adding Address of Record SubView to Borrow form
  ([#2006](https://github.com/specify/specify7/pull/2006)) -
  _Reported by CSIRO_
- Fixed autocomplete bugs on backspace key press
  ([#2203](https://github.com/specify/specify7/issues/2203)) - _Reported
  by Natural Science Collections Facility_
- Fix permission checking for ephemeral queries with collection override
  ([#2208](https://github.com/specify/specify7/issues/2208))
- Fix Specify incorrectly checking for `Permissions -> List Admins -> read`
  permission ([#2019](https://github.com/specify/specify7/issues/2019))
- Fix PickLists to relationship fields not being displayed correctly
  ([#2230](https://github.com/specify/specify7/issues/2230)) - _Reported by
  Emory Herbarium_
- Fix Specify using wrong pick list when there are multiple pick lists
  with the same name ([#2285](https://github.com/specify/specify7/issues/2285))
  - _Reported by Emory Herbarium, KU Fish and others_
- Fix for query results fetcher not detecting scroll
  bar ([#2301](https://github.com/specify/specify7/issues/2301))

## [7.7.3](https://github.com/specify/specify7/compare/v7.7.2...v7.7.3) (26 September 2022)

### Added

- You can now upload `GUIDs` for tree tables though the
  WorkBench ([#2097](https://github.com/specify/specify7/issues/2097))
- Support customizing Collection Object formatter in Collection Relationship
  Plugin ([#2157](https://github.com/specify/specify7/pull/2157)) - _Requested
  by CSIRO and others_

### Fixed

- Fix "Create Invite Link" having incorrect
  condition ([#2140](https://github.com/specify/specify7/pull/2140)) - _
  Discovered by RGBE_
- Fix list of tables pick list not working on form
  load ([#2146](https://github.com/specify/specify7/issues/2146))
- Fix an error when creating Funding Agent records
  ([#715](https://github.com/specify/specify7/issues/715)) - _Reported
  by CSIRO_
- Fix for focus loss when using Query Combo Box without a mouse
  ([#2142](https://github.com/specify/specify7/issues/2142)) - _Reported
  by RGBE_

## [7.7.2](https://github.com/specify/specify7/compare/v7.7.1...v7.7.2) (12 September 2022)

### Added

- Allow customizing SubView grid column
  widths ([#2035](https://github.com/specify/specify7/pull/2035))
- Allow customizing tree search
  algorithm ([#2001](https://github.com/specify/specify7/issues/2001))
- Added credits to institutions in the `CHANGELOG.md`
  file ([#2071](https://github.com/specify/specify7/issues/2071))

### Changed

- Rewrite Autocomplete to use HeadlessUI
  library ([#1986](https://github.com/specify/specify7/issues/1986))
- Fetch pick lists on
  demand ([#1988](https://github.com/specify/specify7/pull/1988))

### Fixed

- Fixed `taxonId` field on the forms not getting
  populated ([#2083](https://github.com/specify/specify7/issues/2083))
- Fixed `ExsiccataItem` table being hidden in the
  WorkBench ([#2077](https://github.com/specify/specify7/issues/2077)) - _
  Reported by CSIRO_
- Fix `Taxon.taxonId` field not getting
  populated ([#2087](https://github.com/specify/specify7/pull/2087))
- Don't use underscore for partial date
  fields ([#2066](https://github.com/specify/specify7/pull/2066))
- Convert "text" -> "java.lang.String" when creating report from
  query ([#2059](https://github.com/specify/specify7/pull/2059))
- Fix Sp7.7 not parsing QCB's TypeSearch
  correctly ([#2026](https://github.com/specify/specify7/pull/2026))
- Fix Schema Config failing on no description
  strings ([#2024](https://github.com/specify/specify7/pull/2024))

## [7.7.1](https://github.com/specify/specify7/compare/v7.7.0...v7.7.1) (29 August 2022)

### Added

- Allow limiting the height of SubView
  Grid ([#290](https://github.com/specify/specify7/issues/290))
- Allow making form fields
  invisible ([#1070](https://github.com/specify/specify7/issues/1070))
- Rename "Add Another" to "
  Add" ([#1922](https://github.com/specify/specify7/issues/1922)) - _Reported by
  RBGE_
- Add ability to modify some Locality
  Preferences ([#159](https://github.com/specify/specify7/issues/159)) - _
  Reported by CSIRO_
- Display Git Hash in the Specify "About"
  dialog ([#1980](https://github.com/specify/specify7/issues/1980)) - _Reported
  by RBGE_
- Make autocomplete search algorithm
  configurable ([#1921](https://github.com/specify/specify7/issues/1921)
  , [#1935](https://github.com/specify/specify7/issues/1935)) - _Reported by
  RBGE_
- In one to many displays in grid form, add border around each
  record ([#1933](https://github.com/specify/specify7/issues/1933))
- Extend localization tests to catch misplaced
  strings ([#1739](https://github.com/specify/specify7/issues/1739))

### Fixed

- Fix SubView Grid for dependent relationships displaying only first 20
  items ([#1936](https://github.com/specify/specify7/issues/1936)) - _Reported
  by RBGE_
- Fix filters for some pick lists disappear from queries in the
  UI. ([#1934](https://github.com/specify/specify7/issues/1934)) - _Reported by
  RBGE_
- Fix text fields with the `uitype="checkbox"` being always
  checked ([#1929](https://github.com/specify/specify7/issues/1929))
- Cannot export distinct query results to
  CSV ([#1956](https://github.com/specify/specify7/issues/1956)) - _Reported by
  CSIRO_
- Fix SubView's `sortField` being
  ignored ([#1872](https://github.com/specify/specify7/issues/1872)) - _Reported
  by RBGE_
- Fix Query Builder not supporting European date
  format ([#1908](https://github.com/specify/specify7/issues/1908)) - _Reported
  by RBGE_
- Fix poor WorkBench rollback performance
  back ([#1663](https://github.com/specify/specify7/issues/1663))
- Fix changes not being preserved for embedded Collecting
  Events ([#1704](https://github.com/specify/specify7/issues/1704))

Minor fixes:

- Fix inconsistent wording in boolean drop-downs in Query
  Builder ([#1931](https://github.com/specify/specify7/issues/1931)) - _Reported
  by RBGE_
- Fix WB crashing on some permission
  errors ([#1932](https://github.com/specify/specify7/issues/1932)) - _Reported
  by KU Mammals_
- Fix unable to remove record from record set on no record delete
  permission ([#1937](https://github.com/specify/specify7/issues/1937))
- Fix unable to empty a field assigned to a non-read only pick
  list ([#1924](https://github.com/specify/specify7/issues/1924)) - _Reported by
  KE Herbarium_
- Fix Query Builder marking some non-hidden fields as
  hidden ([#1894](https://github.com/specify/specify7/issues/1894)) - _Reported
  by RBGE_
- Fix table formatters displaying separators for empty
  fields ([#1873](https://github.com/specify/specify7/issues/1873)) - _Reported
  by RBGE_
- Fix "Value is not defined" error on WB record
  disambiguation ([#1878](https://github.com/specify/specify7/issues/1878))
- Fix Query Builder exposing front-end only
  fields ([#1896](https://github.com/specify/specify7/issues/1896))
- Fix opening WbPlanView when "Results" is open crashing
  WB ([#1898](https://github.com/specify/specify7/issues/1898))
- Fix unable to unset a value from a pick
  list ([#1892](https://github.com/specify/specify7/issues/1892))
- Fix forms not supporting European date
  format ([#1875](https://github.com/specify/specify7/issues/1875)) - _Reported
  by Cornell University_
- Fix forms not supporting relative date as
  default ([#1874](https://github.com/specify/specify7/issues/1874)) - _Reported
  by RBGE_
- Fix Query Builder allowing to negate an "Any"
  filter ([#1876](https://github.com/specify/specify7/issues/1876))
- Fix sorting by QB results table header not working when some fields are
  hidden ([#1880](https://github.com/specify/specify7/issues/1880)) - _Reported
  by RBGE_
- Fix WB not handling nicely pick list values over length
  limit ([#1837](https://github.com/specify/specify7/issues/1837))
- Fix QB crashing on invalid DataObjFormatter
  definitions ([#1675](https://github.com/specify/specify7/issues/1675))
- Fix Specify 7 query stringids not match Specify
  6 ([#724](https://github.com/specify/specify7/issues/724))
- Fix front-end not showing HTML error
  messages ([#1652](https://github.com/specify/specify7/issues/1652))
- Fix accessibility issue with dialog
  headings ([#1413](https://github.com/specify/specify7/issues/1413))
- Fix accessibility issue with
  autocomplete ([#1986](https://github.com/specify/specify7/pull/1986))

## [7.7.0](https://github.com/specify/specify7/compare/v7.6.1...v7.7.0) (1 July 2022)

7.7.0 is a major release with hundreds of bug fixes and new features.

### Added

- Added Security and Permissions system
- Added Single-Sign-On support
- Added Schema Editor

### Changed

- Redesigned the User Interface
- Significantly improved accessibility
- Redesigned Query Builder
- Redesigned Tree Viewer
- Redesigned Attachments Viewer

_\[System Administrators: This release includes seven new system data tables
exclusively for Specify 7.7. No existing collection data fields or tables in the
current production database schema (v2.9) are updated in this release, and
nothing in this update affects the concurrent operation of Specify 6. A future
update will add and modify science data fields for Specify 6 and 7.]_

**Introduction**

We are pleased to present this Specify 7.7 update. It represents several
months of extraordinary programming effort by SCC software engineers and
testing staff. We have updated, streamlined, standardized, re-styled,
and added components and functions in this update, while significantly
enhancing the software infrastructure of the Specify 7 web client
front-end. We made substantial progress filling in some of the missing
capabilities from Specify 6 while extending and expanding existing
components and UI elements, in addition to introducing new capabilities
beyond the Specify 6 benchmark.

Specify 7.7 takes collections data management to new levels of functionality,
design, and security. We hope you will agree that it is the best Specify
yet.

We heartily acknowledge the assistance of the members of the SCC Board,
Advisory Committees and of the many SCC Specify users who provided
suggestions and feedback for the development of Specify 7.7. We are
buoyed every day by this grand SCC collaboration. To modestly mutate an
adage, “It takes a village to make great software”. Congratulations all!

**Improving the User Experience: New Design and Capabilities**

_The Specify 7 Web Interface_ has been transformed, modernized and styled
with improved visual design, colors, component properties, consistent
dialogs and by adding a number of user settable interface preferences to
make customizations like font choices, font sizes, and color palettes
meet user aesthetics. Underneath the user interface, Specify 7.7’s
software infrastructure has been re-engineered for accessibility,
extensibility, and code maintenance. Compliance with accessibility
standards improves the software interface and enables the use of screen
readers. Here is our [_Specify 7 Accessibility
Statement_](https://docs.google.com/document/d/1KXoNTUFQ1_MmyaJ_VRNTYXeyJc_lhcVCKiiVOOQ4x2o/edit)
.
Specify’s tree displays have a new look with accessibility enhancements
and usability improvements like sticky column headers that don’t scroll
off the screen, rank information in autofill search box drop down lists
and new action buttons to move, merge, and synonymize taxa. Technical
documentation for the Specify Forms system and customization options is
at:
[_https://github.com/specify/specify7/wiki/Form-System_](https://speciforum.org/t/editing-forms-in-specify/1557)
.

_User Preferences_ are now accessible through the User Tools menu, click
on user name to bring up the User Tools dialog. The Preferences page is
documented here:
[_https://speciforum.org/t/user-preferences-page/538_](https://speciforum.org/t/user-preferences-page/538)
.

_The Query Builder_ has been wholly re-engineered by adding a field
mapper, better filter value validation, embedded pick list support,
sticky column headers and record previews.

_Record Set_ handling has been enhanced with the ability to add and
delete records, and to query on Record Sets to create subsets.

_Linking In and Out of Specify_ has been extended. The Specify
Network now shows local collection objects on the map on the specify
network page and click on them to go back to the specify form. A little
noticed feature allows Collection Objects to be referenced by a URL and
retrieved for a remote user. If you would like to show a remote
researcher data for a collection object, simply send a URL in this
format
\[https://your-server.institution.edu/specify/bycatalog/institution-codon/catalog-number/\]
to provide read-only access to your Specify 7 web page for the object.

_Schema Configurator._ We built a user interface Schema Configuration
tool into Specify 7.7 to view field properties, change field captions,
Insert field/table descriptions, make fields required, and hide fields
from query builder, assign table formatter and aggregators, assign field
formatter and web links and assign field pick list and create new
picklists, among other customization options.

_Localization._ We improved UI localization (language) support in this
release. We would be happy to work with bilingual volunteers who want to
contribute further languages to Specify’s polyglot capacity.

**Improving Security**

_Accounts and Security._ Specify 7.7 includes a long-needed, role-based
access system that allows great flexibility for institutions to identify
Specify user roles to set access permissions on accounts in a way that
reflects collection policies. The new access and security system will be
introduced in a separate document and we will be providing additional
detailed information on it in coming weeks and months. We also
implemented two new mechanisms for external authentication of user
accounts, enabling single sign on for collections that prefer campus
authentication services. Technical documentation is at:
[](https://github.com/specify/specify7/blob/151a2f31ec8b2bca9a10656e9487cc15e0443240/specifyweb/settings/specify_settings.py#L84)[_https://github.com/specify/specify7/blob/151a2f31ec8b2bca9a10656e9487cc15e0443240/specifyweb/settings/specify_settings.py\#L84_](https://github.com/specify/specify7/blob/151a2f31ec8b2bca9a10656e9487cc15e0443240/specifyweb/settings/specify_settings.py#L84)

Specify 7.7 includes many other improvements and changes. Below is a
listing of most of the user visible enhancements, and external facing
bug fixes.

<span id="anchor"></span>

<span id="anchor-1"></span>**Itemized Improvements**

[**_Full list of addressed GitHub
issues_**](https://github.com/specify/specify7/milestone/21?closed=1)

**Interface Design, Accessibility, New Components**

- The Specify 7 web interface has been re-styled and standardized
  across the application. The web interface now uses the font, font
  size, font weight, size, and colors specified in a new user
  Preferences page.
  [_856_](https://github.com/specify/specify7/issues/856),
  [_1062_](https://github.com/specify/specify7/issues/1062),
  [_814_](https://github.com/specify/specify7/issues/814)
- The web interface has been re-designed to be largely compliant with
  the web accessibility standard - WCAG 2.1 (AA). Accessibility design
  enables webapps to work for persons with disabilities, adds screen
  reader support, and enables Specify to be used in collections
  institutions mandated to use accessible software. [_More
  details_](https://docs.google.com/document/d/1KXoNTUFQ1_MmyaJ_VRNTYXeyJc_lhcVCKiiVOOQ4x2o/edit?usp=sharing)
  .
- Specify 7 now respects interface preferences set in the browser and
  at the system level for date formats, interface theme (e.g. dark
  mode), and language.
- A new User Tools window and menu, accessed by clicking on the
  logged-in user name, provides quick access to several end-user
  functions including interface preference settings.
- A new interface Schema Configurator allows an institution to change
  captions on fields, add additional fields to data forms to
  accommodate unique information, or constrain values of fields to
  improve quality of keystroke data entry.
  [_503_](https://github.com/specify/specify7/issues/503)
- A new database schema inspector enables users to review
  relationships between Specify data tables, field types, max field
  length, and if needed, and provides the ability to export the data
  model for external reference. The inspector is accessible by
  clicking on “Database Schema” in the user tools menu.
- Tree-viewer has been updated with a refined design, improved search
  capability and important accessibility-related improvements.
- Data forms now have the capability to clone the current record
  including all data, to create a new record, or to create a new blank
  record (“Add”) with no carry forward data (Minnesota
  Dragonfly). [_556_](https://github.com/specify/specify7/issues/556),
  [_1731_](https://github.com/specify/specify7/issues/1731)
- Data forms are now more stretchy and flexible when resizing.
- Dialog windows have consistent layout, icons, and headings
  throughout the application.
  [_864_](https://github.com/specify/specify7/issues/864)
- The current page is indicated with a highlight in the top level
  navigation bar.
  [_961_](https://github.com/specify/specify7/issues/961)
- Long titles for data forms no longer grotesquely widen dialog
  windows (SANBI).
  [_703_](https://github.com/specify/specify7/issues/703)
- Inactive Add, Edit, and Search buttons at the bottom of data forms
  are now gray when disabled.
  [_993_](https://github.com/specify/specify7/issues/993)
- Activation of a form’s Save button is evaluated with each keystroke
  to ensure saving is needed and valid.
  [_1690_](https://github.com/specify/specify7/issues/1690)
- Fields are now validated in real time.
  [_581_](https://github.com/specify/specify7/issues/581)
- Calendar date fields are now formatted based on the browser settings
  unless otherwise specified.
  [_830_](https://github.com/specify/specify7/issues/830)
- The visibility and order of collection names when logging in, can be
  configured in user preferences.
  [_741_](https://github.com/specify/specify7/issues/741)
- Forms now hide data from users who do not have read access
  permission. [_16_](https://github.com/specify/specify7/issues/16)
- A new paginator has been added, replacing the slider for
  form-embedded subforms.
  [_1039_](https://github.com/specify/specify7/issues/1039)
- XML in app resource files and form definitions are validated when
  editing and uploading.
  [_499_](https://github.com/specify/specify7/issues/499)

**Query Builder**

- The redesigned Query Builder now has a "Mapper" for selecting fields
  and specifying filtering conditions. It works similarly to the Field
  Mapper for specifying Specify database fields to map to Dataset
  columns in the WorkBench (Kansas).
  [_1142_](https://github.com/specify/specify7/issues/1142)
- Pick list fields in the Query Builder now function as pick lists
  there, allowing the choice of one or more (using the “in” operator)
  values from the drop down list.
  [_793_](https://github.com/specify/specify7/issues/793),
  [_604_](https://github.com/specify/specify7/issues/604)
- Saved queries can now be sorted by date and name. One can use the
  same ordering in Specify 6 and 7.
  [_615_](https://github.com/specify/specify7/issues/615),
  [_502_](https://github.com/specify/specify7/issues/502)
- The Query Builder now defaults the filter criterion to “Any” for any
  row in a query that does not have an explicit filter value
  specified.
- Query results can now be viewed in data forms with the “Browse in
  Forms” button. All results are browsed by default, selecting some
  rows (checkbox) will browse only those records.
- The Query Builder now has the capability to include “OR” queries
  with multiple values specified within a query row for a single query
  field.
- Added the ability to return Loan Preparations from Query Builder.
  [_1676_](https://github.com/specify/specify7/issues/1676)

**Record Set**

- Existing database records (using the “+” symbol) can now be added to
  a Record Set using Search or the Query Builder.
  [_840_](https://github.com/specify/specify7/issues/840),
  [_544_](https://github.com/specify/specify7/issues/544),
  [_546_](https://github.com/specify/specify7/issues/546)
- Records can be removed (using the “-” symbol) from a Record Set,
  while retaining them in the database.
  [_840_](https://github.com/specify/specify7/issues/840),
  [_839_](https://github.com/specify/specify7/issues/839)
- Added the ability to navigate to the first, last, next, previous, or
  specified “nth” item in a Record Set.
  [_840_](https://github.com/specify/specify7/issues/840)
- One can now query a Record Set and optionally create a new
  (subsetted) Record Set from it.
  [_744_](https://github.com/specify/specify7/issues/744)
- Record Sets can now be created from results of queries on
  tree-structured data.
  [_561_](https://github.com/specify/specify7/issues/561)

**WorkBench**

- WorkBench performance and record capacity have been improved. The WorkBench
  can efficiently upload Data Sets of millions of cells into a Specify
  database using a standard desktop workstation.
- Users can now customize pick list filtering behavior.
  [_849_](https://github.com/specify/specify7/issues/849)

**Other Forms and Workflow Improvements**

- Added the capability to import and export queries between users, in
  addition to using URLs for sharing queries among accounts.
  [_1220_](https://github.com/specify/specify7/issues/1220)
- Agent for loanPreparationReturn is automatically assigned to be the
  logged-in Specify Agent (Edinburgh).
  [_1151_](https://github.com/specify/specify7/issues/1151)
- Added ability to add a Taxon field that displays a higher level
  taxon distinct from Taxon full name in Taxon form (Geneva).
  [_659_](https://github.com/specify/specify7/issues/659)
- Added capability to add and edit metadata including file name for
  attachments (SANBI).
  [_739_](https://github.com/specify/specify7/issues/739),
  [_610_](https://github.com/specify/specify7/issues/610)
- One can now format numeric fields to “x” decimal points in form
  definitions.
  [_1207_](https://github.com/specify/specify7/issues/1207)
  [_330_](https://github.com/specify/specify7/issues/330)
- Form definition can now specify the default sort order for items in
  forms and in grid views, e.g. Collection Object ordering in
  Collecting Event form (CSIRO).
  [_1213_](https://github.com/specify/specify7/issues/1213)
  [_1158_](https://github.com/specify/specify7/issues/1158)
- Users can dynamically sort records in a subform grid by clicking on
  a column header (Ohio State).
  [_1159_](https://github.com/specify/specify7/issues/1159)
- “+ Add” button added to bottom of Query Combo Box (QCBX) options
  listing for adding new values.
  [_1546_](https://github.com/specify/specify7/issues/1546)
- Specify complains if a user-specified query string is too long to
  save in a query definition.
  [_1326_](https://github.com/specify/specify7/issues/1326)
- The tree rank combo box now defaults to the next enforced rank when
  creating a new tree record.
  [_345_](https://github.com/specify/specify7/issues/345)
- In the grid view definition, you can set colSpan for cells. That
  colSpan now is respected when the grid is rendered. [_801
  _](https://github.com/specify/specify7/issues/801)
- Pick lists can now be created, edited, and deleted.
  [_158_](https://github.com/specify/specify7/issues/158)
- Specify 7 now supports default values for pick lists.
  [_743_](https://github.com/specify/specify7/issues/743)
- Required fields formatted as pick lists now have a blue background,
  pick lists in optional fields have a white background.
  [_991_](https://github.com/specify/specify7/issues/991)
- Information entered into a query combo box is carried over when
  creating a new record.
  [_582_](https://github.com/specify/specify7/issues/582)
- Loan defaults can now be set in the form definition.
  [_806_](https://github.com/specify/specify7/issues/806)
- Can change format of partial dates.
  [_521_](https://github.com/specify/specify7/issues/521)
- Yes/no fields can now be set in forms to read-only.
  [_475_](https://github.com/specify/specify7/issues/475)

**Security**

- Implemented a comprehensive Role-Based Access System that provides a
  mechanism for defining roles for each collection, with settable
  permissions to grant privileges to all data tables and components by
  role or by additional policies applied to a user account. Privileged
  users known as “Institution Administrators” (IA) and “Collection
  Administrators” (CA) are defined with super powers for user account
  creation and access permission management.
- Implemented support for single sign-on using external authentication
  with SAML2, and for identity providers that have OpenID endpoints.
  For system administrators this means improved database security and
  easier password management. For end users it provides the
  convenience of having fewer passwords to remember.
  [_513_](https://github.com/specify/specify7/issues/513),
  [_353_](https://github.com/specify/specify7/issues/353)
- The minimum password length was extended to eight characters for
  local accounts. [_909
  _](https://github.com/specify/specify7/issues/909)
- Added a “no restrictions" mode to the WorkBench mapper to handle
  rare cases where uploads require updates to the contents of a system
  table, e.g. when uploading a new Taxon tree.
  [_1226_](https://github.com/specify/specify7/issues/1226)
- Institution Administrators (IA) can set default user account
  preferences in App Resources.
  [_1337_](https://github.com/specify/specify7/issues/1337)
- User accounts must now be assigned to a Specify Agent record.
  [_406_](https://github.com/specify/specify7/issues/406)

**External-facing Bugs Fixed**

- Collecting Event Authorizations now function properly.
  [_1198_](https://github.com/specify/specify7/issues/1198)
- Now, items can only be added to a Record Set once.
  [_1657_](https://github.com/specify/specify7/issues/1657)
- The Specify 6 attachment remote preferences are now respected.
  [_1167_](https://github.com/specify/specify7/issues/1167)
- Trees data displays now have the search box available at all times.
  [_1052_](https://github.com/specify/specify7/issues/1052)
- Query combo boxes (QCBX) now display “Add” if no records are found.
  [_1008_](https://github.com/specify/specify7/issues/1008)
- Inactive form buttons are now disabled.
  [_993_](https://github.com/specify/specify7/issues/993)
- The current user can no longer delete their own account (Specicide).
  [_914_](https://github.com/specify/specify7/issues/914)
- Pick lists now show the title of listed entries rather than their
  internal value.
  [_831_](https://github.com/specify/specify7/issues/831)
- The “in” operator in queries no longer requires padded catalog
  numbers (e.g. “00001”) when using a numeric format catalog number.
  [_560_](https://github.com/specify/specify7/issues/560)
- Users can no longer be associated with multiple Specify Agent
  records. [_518_](https://github.com/specify/specify7/issues/518)
- Admin users can no longer assign their own Agent to another user.
  [_448_](https://github.com/specify/specify7/issues/448)
- 'Division' field name and pick list items now appear correctly.
  [_735_](https://github.com/specify/specify7/issues/735)
- The "Distinct" filter in queries now functions properly.
  [_331_](https://github.com/specify/specify7/issues/331)
- Can create users with user types other than manager.
  [_441_](https://github.com/specify/specify7/issues/441)
- [_\[Numerous additional internal-facing bugs and design issues
  corrected.\]_](https://github.com/specify/specify7/milestone/22?closed=1)


## [7.6.1](https://github.com/specify/specify7/compare/v7.6.0...v7.6.1) (1 November 2021)

### Fixed

- Fixes typo in
  README. [#956](https://github.com/specify/specify7/issues/956)
- Fixes menu overflow on some screens.
- Fixes regression in regex
  uiformatter. [#1010](https://github.com/specify/specify7/issues/1010)
- Fixes tree level
  titles. [#740](https://github.com/specify/specify7/issues/740)
- Fixes _From Record Set_ dialog having wrong button
  label. [#1026](https://github.com/specify/specify7/issues/1026)
- Fixes Workbench upload/validation handling of over length
  values. [#1041](https://github.com/specify/specify7/issues/1041)
- Fixes Workbench mapping of _OtherIdentifier_
  table. [#1029](https://github.com/specify/specify7/issues/1029)

### Security

- Updates version of Python Requests
  library. [#1005](https://github.com/specify/specify7/issues/1005)
- Updates README to require Ubuntu 20.04.

## [7.6.0](https://github.com/specify/specify7/compare/v7.5.0...v7.6.0) (16 September 2021)

7.6.0 is a major release with a new Workbench and improved API documentation.

This Specify 7.6.0 update is being released simultaneously with
Specify 6.8.01. Both platforms require a database schema update for
existing Specify 6 and 7 installations. The new Specify database
schema is v2.9 updated from current production v2.7 (v2.8 skipped).

Here is the GitHub list of user-facing software issues (except for the
WorkBench) fixed or enhanced in this release: [Issues Fixed in the
Specify 7.6.0 Release](https://github.com/specify/specify7/issues?q=is%3Aissue+milestone%3A7.6.0+label%3Afor-release-notes).

See: [Specify Schema Update (v2.9): Additions, Changes, Virtual
Fields](https://www.specifysoftware.org/wp-content/uploads/2021/09/Specify-Schema-Update-v2.9-15-Sep-2021.pdf)
for a list of the data tables and fields added and changed in the
Specify v2.9 schema update, as well as new virtual, calculated fields
outside of the schema.

The highlight of this Specify 7 release is a new WorkBench
module. Much SCC software engineering during 2020 through mid-2021 was
focused on developing it. The WorkBench is an effective tool for
capturing new records from specimen digitization or for migrating old
records from legacy systems. We re-designed the WorkBench to be able
to import and upload more kinds of data into a Specify collection
database--with increased flexibility for mapping between external data
columns and Specify database fields; comprehensive error checking,
validating and editing of Data sets, and with efficient uploading of
data into the database. The new WorkBench has intuitive features for
‘everyday uploading’ and advanced settings for more complex mapping
and uploading workflows. Data sets created with Specify 6 or previous
versions of Specify 7 will not be compatible with the new WorkBench
and will be inaccessible in the new version.

This document: [Specify 7.6.0 Release Notes: New
WorkBench](https://docs.google.com/document/u/0/d/1P5rPb1ij4uMoQuUDFfzCyWTt1musX3Pj2QllOTLHPp8)
includes a structured walk-through of the operation of the new Specify
7 WorkBench on a public Specify7 test server.

Another major push in the development of Specify 7.6.0 was the
elaboration and documentation of Specify 7 server APIs. This was in
response to increasing community interest in API integrations and for
a global, digital object based, biodiversity data architecture.

Current Specify API documentation can be viewed on the demonstration
server at:

http://api.test.specifycloud.org/documentation/api/tables/
and http://api.test.specifycloud.org/documentation/api/operations/

Each installation of Specify 7.6.0 will have this API documentation
interface turned on by default and be accessible at the server URL
with the `/documentation/…` string postpended.

Last but not least with the concurrent 7.6.0 and 6.8.01 Specify
releases we are excited to announce the creation of the Specify
Network. With these updates, both Specify 6 and 7 are now integrated
with it. The Specify Network’s initial API-based integrations find and
return information held in aggregators and name authorities about
specimens in your collection.

For an introduction to the new [Specify
Network](https://www.specifysoftware.org/specify-network/) and its
current services see the Specify Network page on the Specify
Collections Consortium site.

[Full list of new features and bug fixes](./release-notes/7.6.0.md)

## [7.5.0](https://github.com/specify/specify7/compare/v7.4.0...v7.5.0) (1 September 2020)

[Bug fixes and new features](https://github.com/specify/specify7/compare/v7.4.0...v7.5.0)

## [7.4.0](https://github.com/specify/specify7/compare/v7.3.1...v7.4.0) (18 April 2020)

> Software Releases: Specify 6.8.00, Specify 7.4.00, Specify Web Server 2.0

The Specify Collections Consortium is pleased to announce updates for Specify 6,
Specify 7, and the Specify Web Portal. The new releases include database schema
enhancements, new capabilities, and a large number of fixed bugs. Database
administrators note with these updates: (1) the Specify 6 updater modifies the
Specify database schema, and (2) the updates create new dependencies among the
three packages (Specify 6, 7, and Web Portal) that are not backward compatible
with previous releases. Specify 6.8 and Specify 7.4 work with the new database
schema update (ver. 2.7), the Specify 6 installer adds tables to the database,
and adds or changes fields in others. (See the Specify 6 release notes for more
information.)

We are committed to keeping the SCC’s development and support activities moving
forward during this extraordinary, global hiatus, and hope to return to our
Consortium offices later in the year. In the meantime, make contact if we can
help. E-mail is the best way to reach us for most things:
support@specifysoftware.org. We would be happy to set up a conversation, over
the phone or launch a Zoom or Skype session, on Specify matters large or small.

### Summary of New Capabilities

A significant new module in Specify 6 and 7 provides support for recording all
changes made to a database, including record additions, edits, and deletions.
“Audit Logging” is a background process that records every change to data along
with metadata on who made it and when.

The status of Loan transactions can be tracked more efficiently using new data
fields that summarize the disposition of loaned items (cataloged or
uncatalogued) on the Loan form.

We added a second link connecting the Storage Tree and the Preparation table in
order to provide the possibility for designating a second or alternate storage
location for a Preparation.

In an earlier Specify 6 release, we added two new tables: Collection Object
Properties and Preparation Properties, to handle attribute or trait data for
Collection Objects and Preparations, respectively. These new data tables allow a
researcher to choose the attribute being described or measured at the time of
data entry, e.g. from a drop-down pick list, and then record the corresponding
value in a second, associated field. This extensible design makes the number of
attribute types that can be recorded essentially limitless. Attributes are
variables that can be defined as logical (presence/absence, yes/no, etc.),
categorical, or quantitative. Values are represented in the database as logical,
text, integer, or floating point data. Members are invited to contact the SCC
Lab for additional information on how to configure these tables for trait data.

We implemented two Cyrillic language translations of Specify, Russian and
Ukrainian. The localizations are available for Specify 6.8. Contact us for setup
information if you are interested in using them.

With the Specify 6.8 and 7.4 updates, we confirm compatibility and support for
MariaDB, a popular open-source, relational database platform and alternative to
MySQL.

Specify 6.8 is Apple notarized by Apple to run on macOS 10.14 (Mojave), and
10.15 (Catalina).

The Specify Web Portal can now ingest, search, and display Collection Object
records from multiple Specify collections. We also changed the way the Specify 6
and 7 platforms export data to the Web Portal, and improved search behavior in
the Portal when using quoted phrases.

Additionally, URLs in Specify weblink data fields published to the Web Portal
can now be made live; public web users can click them to retrieve linked remote
resources.

With Specify 7.4, in addition to adding support for Audit Logging, we fixed a
number of issues (below). We are updating Specify 7 modules to Python 3 and
Django 2.2 in the next release.

### Sources

Specify 6.8.00: https://www.specifysoftware.org/join/download/
Specify 7.4.00: https://github.com/specify/specify7/releases/tag/v7.4.0
Specify Web Portal
2.0: https://github.com/specify/webportal-installer/releases/tag/v2.0

### Bugs Fixed

Specify 6.8.00 addresses over 135 engineering issues, about 50 user-facing. The
list is at: https://github.com/specify/specify6/milestone/5
Specify 7.4.00 listing of fixed
bugs: https://github.com/specify/specify7/milestone/16
Specify Web Portal 2.0 fixed
bugs: https://github.com/specify/webportal-installer/issues?q=is%3Aopen+is%3Aissue+label%3A%22Confirmed+Fixed%22

## [7.3.1](https://github.com/specify/specify7/compare/v7.3.0...v7.3.1) (10 June 2019)

### Fixed

- Resolved an issue that was preventing the use of images in
  reports. ([#437](https://github.com/specify/specify7/issues/437),
  [#492](https://github.com/specify/specify7/issues/492))
- Table formatters for CatalogNumber now correctly override specification
  defined in schema localization.
  ([#488](https://github.com/specify/specify7/issues/488)
  , [#430](https://github.com/specify/specify7/issues/430)
  , [#292](https://github.com/specify/specify7/issues/292))
- 'Contains' and 'Like' operators now active for the CatalogNumber field in
  the Query
  Builder. ([#487](https://github.com/specify/specify7/issues/487))
- Weblinks to external resources like GenBank now link out without regard to
  capitalization of the Specify
  field names
  involved. ([#486](https://github.com/specify/specify7/issues/486))
- Specify data fields formatted to type 'anychar' are now handled correctly
  by field
  formatters. ([#485](https://github.com/specify/specify7/issues/485))
- Passwords for Specify 7 users now work correctly with Unicode
  characters. (But Specify 6 passwords
  with non-ASCII characters will prevent Specify 6
  logins.) ([#484](https://github.com/specify/specify7/issues/484))
- Specify 7 reports will now work when a linked Specify Attachment Server is
  inaccessible. ([#482](https://github.com/specify/specify7/issues/482))
- When dates are entered partially, Specify no longer assigns current date
  information to the missing parts.
  ([#471](https://github.com/specify/specify7/issues/471)
  , [#481](https://github.com/specify/specify7/issues/481))
- An address is no longer required when using a 'Shipped To'
  Agent. ([#474](https://github.com/specify/specify7/issues/474))
- Specify WorkBench now reports the correct number of records uploaded,
  previously counts were off by
  one. ([#466](https://github.com/specify/specify7/issues/466))
- During WorkBench record uploads, Specify 7 checks to see if incoming data
  values are already present in
  related tables in the database. For example incoming Locality information
  in a Collection Object record
  upload, is checked against existing records in the Locality table. If a
  matching record is found, previously

  Specify offered the option to 'Skip' (do not upload the entire WorkBench
  row) or 'Use First' to link the
  uploaded information to the first existing (Locality) record it matched.

  Another option 'Add New' is now
  available if a match is found with an existing related data table, to
  create a new record for that data in the
  related table. ([#465](https://github.com/specify/specify7/issues/465))

- During WorkBench uploads, when the 'Use First' option is selected, when
  data in a particular uploaded
  field matches multiple existing records, Specify will now correctly link
  the incoming record to the first
  related record it finds for that particular
  field. ([#464](https://github.com/specify/specify7/issues/464))
- Customized field labels that contain character strings that meet the
  requirements for 'regular expressions'
  (a specialized syntax and sequence of characters that define a string
  search pattern), are now treated as just
  strings and do not break Specify 7's data
  forms. ([#463](https://github.com/specify/specify7/issues/463))
- Unicode characters now display correctly in customized data
  forms. ([#461](https://github.com/specify/specify7/issues/461))
- Saving new Agent records with Agent specialty information now works
  correctly. ([#460](https://github.com/specify/specify7/issues/460)
  , [#151](https://github.com/specify/specify7/issues/151))
- Lat/Long values can now be
  deleted. ([#452](https://github.com/specify/specify7/issues/452))
- Reports run using RecordSets as inputs, now use just the records in the
  RecordSet. ([#449](https://github.com/specify/specify7/issues/449))
- Queries on Taxon now run properly when they contain a Rank's
  GroupNumber. ([#445](https://github.com/specify/specify7/issues/445))
- When selecting a record in a query combo box drop down list (magnifying
  glass icon), the record selected
  is now the one linked to the
  record. ([#440](https://github.com/specify/specify7/issues/440)
  , [#329](https://github.com/specify/specify7/issues/329))
- TaxonFullName is now displayable for Current Determination in Loan Item
  subforms. ([#385](https://github.com/specify/specify7/issues/385))
- An authentication process incompatibilty between Specify 7, SQL Alchemy,
  and MySQL 8.x is resolved.

  Specify 6 does not yet support MySQL 8. ([#476](https://github.com/specify/specify7/issues/476))

## [7.3.0](https://github.com/specify/specify7/compare/v7.2.1...v7.3.0) (12 October 2017)

The Specify Project is pleased to announce updates to the Specify 6 & Specify 7
collection management platforms. Several months in the making, these releases
address numerous issues and new capabilities.
The [Specify 6 download page](https://www.specifysoftware.org/join/download/)
has release information, the Release Notes file contains details on Specify 6
enhancements. Specify 7 uses the same database schema as Specify 6, for schema
changes affecting both platforms see “Database Schema Changes” in the Specify
6.6 Release
Notes. [A list of issues fixed in Specify 7](https://github.com/specify/specify7/issues?q=is%3Aissue+is%3Aopen+label%3Afor-release-notes)
. Specify 7.3 source code is obtainable from
the [Specify Project GitHub site](https://github.com/specify/specify7). The
Specify Project is enthused to deliver these new releases that resulted from
collaborations with the Global Genome Biodiversity Network and the University of
Texas.

Institutions using Specify 6 and Specify 7 simultaneously will need to update
both platforms to continue providing database access.

If we can help you evaluate Specify for your collection, please contact us. We
would be happy to advise on that or other Specify issues.

### Overview of new features

!(Mapping capabilities are
added)[https://www.specifysoftware.org/wp-content/uploads/2017/06/paleomap_screenshot_cropped.png]

The Specify Software Project is enthused to announce three new capabilities in
Specify 7.3 (and Specify 6.6.06), which was released 12 October 2017.

**Global Genome Biodiversity Network** — Because biological collections and
biorepositories are more comprehensively managing tissue and extract information
for molecular research, we enhanced Specify to better store, publish, and
integrate tissue and extract data by adding support for the [Global Genome
Biodiversity Network’s (GGBN)](http://www.ggbn.org/)) data schema and exchange
standard for ‘Material
Samples’. GGBN is an international project designed to support the discovery of
tissue and DNA extract samples for biological research. Specify 7.3 (and Specify
6.6.06) now accommodate the data fields proscribed in GGBN standard vocabularies
including information regarding quality and quantity of DNA in an extract stored
in a museum collection. We have added new data tables to Specify and
supplemented existing tables with additional GGBN vocabulary fields to
facilitate specimen curation and collection transactions of extract and tissue
samples used for DNA sequencing. In addition, for “next generation” sequencing
Specify has several new linkout fields in appropriate tables and forms that
point to resolvable NIH SRA ID numbers for web linking museum specimens (in this
case tissues and extracts) to NIH SRA database records. Specify 7 uses the same
database schema as Specify 6, for the most important data field additions
affecting both platforms see “Database Schema Changes” in the Specify 6.6
Release Notes. [This diagram shows the changes we made to Specify’s database
table relationships for molecular sample data.](https://www.specifysoftware.org/wp-content/uploads/2017/11/Specify-Schema-Update-v2.4-Context.pdf)

**Collection Data Exchange Standards and Publishing** — Due to the increasing
number
of extensions to the Darwin Core specimen data exchange standard, of which the
GGBN extension is one of the most recent, with Specify 7.3 we enhanced the
platform’s data publishing capabilities to allow for collections data export to
any standards-based schema or extension. Specify 7’s export support includes a
field mapper to link Specify’s database structure and your particular use of
Specify’s database fields to the fields required by the community standard (e.g.
Darwin Core or Audubon Core) for data publishing. This generic, external schema
mapping capability in Specify 7 provides the ultimate in flexibility and
extension in that it enables Specify collections to integrate their data with
any community aggregator or collaborative project database that requires data in
Darwin Core or other standard format. These versatile new capabilities and the
GGBN schema extensions described above were developed in collaboration with the
Global Genome Biodiversity Network. We are grateful for their financial support
underwriting the development of these integration capabilities.

**Paleo Context Plugin** — A third new feature in Specify 7.3 is a geospatial
visualization tool specifically for paleontological collections developed by
Tomislav Urban of the Texas Advanced Computing Center (TACC) in collaboration
with the Nonvertebrate Paleontology Laboratory at the University of Texas at
Austin (UT). The Paleomap plug-in in Specify operates with web mapping services
at UT that use modern day latitude/longitude values to place paleontological
specimens into the geographic context of the time period of deposition. As
pictured in the screenshot above, the app shows the point of collection on the
earth’s surface displaying semi-transparent, modern continental boundaries
overlaid on top of land masses as they were situated at the time of deposition.
Tomislav and Ann Molineux, Director of Museum Operations at the University of
Texas at Austin, envision that by putting the placement of a fossil into
paleogeographic context, Paleomap will enable paleontological researchers to
better understand the spatial biogeography of deep time. The Paleomap plug-in is
already enabled in forms for paleontological collections new to Specify with
this release; existing paleo collections upgraded to Specify 6.6.06 or 7.3 can
easily modify their existing data forms to bring Paleomap into the Specify
interface. We are grateful to TACC and to the UT Museums for their development
of Paleomap for Specify.

## [7.2.1](https://github.com/specify/specify7/compare/v7.2.0...v7.2.1) (26 April 2017)

[Bug fixes and new features](https://github.com/specify/specify7/compare/v7.2.0...v7.2.1)

## [7.2.0](https://github.com/specify/specify7/compare/v7.1.0...v7.2.0) (19 September 2016)

[Bug fixes and new features](https://github.com/specify/specify7/compare/v7.1.0...v7.2.0)

## [7.1.0](https://github.com/specify/specify7/compare/v7.0.4...v7.1.0) (6 April 2016)

[Bug fixes and new features](https://github.com/specify/specify7/compare/v7.0.4...v7.1.0)

## [7.0.4](https://github.com/specify/specify7/compare/v7.0.3...v7.0.4) (1 October 2015)

[Bug fixes and new features](https://github.com/specify/specify7/compare/v7.0.3...v7.0.4)

## [7.0.3](https://github.com/specify/specify7/compare/v7.0.2...v7.0.3) (10 July 2015)

[Bug fixes and new features](https://github.com/specify/specify7/compare/v7.0.2...v7.0.3)

## [7.0.2](https://github.com/specify/specify7/compare/v7.0.1...v7.0.2) (27 May 2015)

[Bug fixes and new features](https://github.com/specify/specify7/compare/v7.0.1...v7.0.2)

## [7.0.1](https://github.com/specify/specify7/compare/v7.0.0...v7.0.1) (20 April 2015)

[Bug fixes and new features](https://github.com/specify/specify7/compare/v7.0.0...v7.0.1)

## [7.0.0](https://github.com/specify/specify7/commits/v7.0.0) (22 December 2014)

[Bug fixes and new features](https://github.com/specify/specify7/commits/v7.0.0)
