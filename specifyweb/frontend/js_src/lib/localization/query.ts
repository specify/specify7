/**
 * Localization strings from the query builder
 *
 * @module
 */

import { createDictionary } from './utils';

// Refer to "Guidelines for Programmers" in ./README.md before editing this file

export const queryText = createDictionary({
  queryRefreshConflict: {
    'en-us':
      'The query changed on the server while you were editing it. Choose which value to keep for each conflicting field. Other changes will be combined.',
  },
  queryRefreshOutdated: {
    'en-us':
      'This conflict is out of date. Close this dialog and refresh the query again.',
  },
  queryRefreshFailed: {
    'en-us':
      'The query definition could not be refreshed: {error:string}. Your current query and local edits are unchanged.',
  },
  queryRefreshFailedTitle: { 'en-us': 'Query Refresh Failed' },
  retryQueryRefresh: { 'en-us': 'Retry Refresh' },
  localQueryChanges: { 'en-us': 'Your Changes' },
  serverQueryChanges: { 'en-us': 'Server Changes' },
  chooseQueryChanges: { 'en-us': 'Choose a Value' },
  yourQueries: {
    'en-us': 'Your Queries',
  },
  folders: {
    'en-us': 'Folders',
  },
  expandFolder: { 'en-us': 'Expand "{folderName:string}"' },
  collapseFolder: { 'en-us': 'Collapse "{folderName:string}"' },
  resizeQueryNavigation: { 'en-us': 'Resize Query Navigation' },
  shareFolder: { 'en-us': 'Share Folder' },
  transferFolderOwnership: { 'en-us': 'Transfer Folder Ownership' },
  transferFolderOwnershipShort: { 'en-us': 'Transfer' },
  folderOwnershipTransferSummary: {
    'en-us':
      'The folder moves to the new owner’s top level. They’ll also own its subfolders and queries. Existing folder sharing is preserved.',
  },
  newFolderOwner: { 'en-us': 'New Owner' },
  noEligibleFolderOwners: {
    'en-us': 'There are no other users with access to this collection.',
  },
  selectFolderOwner: { 'en-us': 'Select a User' },
  folderOwnershipTransferFailed: {
    'en-us': 'Could not transfer ownership. Close this dialog and try again.',
  },
  folderOwner: { 'en-us': 'Owner: {ownerName:string}' },
  manageFolderSharing: { 'en-us': 'Manage Folder Sharing' },
  revokeFolderSharingDescription: {
    'en-us':
      'Revoke folder sharing for all recipients? Queries and existing personal copies will not be deleted.',
  },
  queryIsShared: { 'en-us': 'Shared Query' },
  folderSharingDescription: {
    'en-us':
      'Sharing applies to this folder and its subfolders, including queries added later. Archived queries stay private.',
  },
  privateQueryFolder: { 'en-us': 'Private (only you)' },
  folderSharingAudience: { 'en-us': 'Who can access these queries?' },
  noFolderSharingAudiences: {
    'en-us':
      'You don’t have permission to share this folder with a new audience.',
  },
  folderSharingWarning: {
    'en-us':
      'Some queries are already shared. Their existing sharing will be overwritten by folder sharing.',
  },
  folderSharingConflict: {
    'en-us':
      'Folder sharing could not be saved. Review the current settings before trying again.',
  },
  folderSharingManaged: {
    'en-us':
      'Sharing is managed by a shared folder. Remove folder sharing before changing individual sharing.',
  },
  folderSharingInherited: {
    'en-us': 'This folder is already shared through a folder above it.',
  },
  folderSharingContainsSharedFolder: {
    'en-us':
      'This folder can’t be shared while one of its subfolders is shared.',
  },
  shareWithEveryone: { 'en-us': 'Share with everyone in this institution' },
  shareWithAdmins: { 'en-us': 'Share with institution administrators' },
  shareWithScope: { 'en-us': 'Share with all users in "{scopeName:string}"' },
  sharingBadgeAdmins: { 'en-us': 'Admins' },
  sharedWithEveryone: { 'en-us': 'Shared with everyone' },
  sharedWithAdmins: { 'en-us': 'Shared with administrators' },
  sharedWithScope: { 'en-us': 'Shared with "{scopeName:string}"' },
  favorites: {
    'en-us': 'Favorites',
  },
  favoriteQuery: {
    'en-us': 'Add "{queryName}" to favorites',
  },
  removeFavoriteQuery: {
    'en-us': 'Remove "{queryName}" from favorites',
  },
  favoritedQuery: {
    'en-us': '"{queryName}" is in your favorites',
  },
  archive: {
    'en-us': 'Archive',
  },
  archiveQuery: {
    'en-us': 'Archive "{queryName}"',
  },
  restoreQuery: {
    'en-us': 'Restore "{queryName}" to Your Queries',
  },
  addFolder: {
    'en-us': 'Add Folder',
  },
  newFolder: {
    'en-us': 'New Folder',
  },
  editFolder: { 'en-us': 'Edit Folder' },
  folderIcon: { 'en-us': 'Folder Icon' },
  systemIcons: { 'en-us': 'System Icons' },
  critters: { 'en-us': 'Critters' },
  selectFolderIcon: { 'en-us': 'Select Icon: {iconName:string}' },
  folderIconColor: { 'en-us': 'Icon Color' },
  selectFolderIconColor: {
    'en-us': 'Select Icon Color: {colorName:string}',
  },
  defaultFolderIcon: { 'en-us': 'Default Folder' },
  folderMoveSharingWarning: {
    'en-us':
      'Moving this folder will change access to its queries. Individual shares may be replaced by folder sharing. Continue?',
  },
  folderMoveConflict: {
    'en-us':
      'Folder sharing changed. Review the current access before retrying the move.',
  },
  folderReloadFailed: {
    'en-us':
      'The folder list could not be refreshed: {error:string}. Your edits are preserved. Retry the refresh or cancel.',
  },
  retryFolderReload: { 'en-us': 'Retry refresh' },
  folderMoveSharingDetails: {
    'en-us':
      'Current folder access: {previous:string}. New folder access: {next:string}.',
  },
  folderNotShared: { 'en-us': 'Not shared through a folder' },
  queryMoveAudienceWarning: {
    'en-us': 'Moving this query will change who can access it. Continue?',
  },
  queryMoveConflict: {
    'en-us':
      'Sharing changed since this dialog opened. Review the current sharing before moving the query.',
  },
  queryMoveDestinationAudience: {
    'en-us': 'Destination audience: {audience:string}.',
  },
  queryMovePrivateAudience: { 'en-us': 'Private (only you)' },
  queryMoveIndividualAudience: { 'en-us': 'Existing individual recipients' },
  queryMoveUnchangedAudience: { 'en-us': 'Unchanged' },
  folderName: {
    'en-us': 'Folder Name',
  },
  parentFolder: {
    'en-us': 'Parent Folder',
  },
  topLevelFolder: {
    'en-us': 'Top Level',
  },
  noFolder: { 'en-us': 'No Folder' },
  savedQueryFolderError: {
    'en-us':
      'The query was saved, but it could not be moved. Choose a folder or select No Folder and save again.',
  },
  removeQueryFromFolder: { 'en-us': 'Remove From Folder' },
  noFolders: {
    'en-us': 'No folders yet',
  },
  moveQueryToFolder: {
    'en-us': 'Move "{queryName}" to a folder',
  },
  chooseFolder: {
    'en-us': 'Choose a Folder',
  },
  queryCurrentLocation: {
    'en-us': 'Current location: {location:string}',
  },
  moveQuery: {
    'en-us': 'Move',
  },
  sharedQueries: {
    'en-us': 'Shared Queries',
  },
  queriesIShare: {
    'en-us': 'Queries I Share',
  },
  cloneSharedQuery: {
    'en-us': 'Clone Shared Query',
  },
  confirmCloneSharedQuery: {
    'en-us': 'Clone "{queryName}" to your personal queries?',
  },
  shareQuery: {
    'en-us': 'Share This Query',
  },
  revokeQuerySharing: {
    'en-us': 'Revoke Sharing',
  },
  queryOperationsPermissionResource: { 'en-us': 'Run and Export Queries' },
  querySharingPermissionGroup: { 'en-us': 'Query Sharing' },
  individualQuerySharingPermissionResource: {
    'en-us': 'Individual Queries',
  },
  queryFolderPermissionResource: { 'en-us': 'Folders in a Collection' },
  queryFolderAudiencePermissionResource: {
    'en-us': 'Folders Across Collections',
  },
  shareOwnQueriesPermission: {
    'en-us': 'Share with People in This Collection',
  },
  shareFoldersWithCollectionPermission: {
    'en-us': 'Share with Collection',
  },
  shareFoldersWithDisciplinePermission: {
    'en-us': 'Share with Discipline',
  },
  shareFoldersWithDivisionPermission: {
    'en-us': 'Share with Division',
  },
  shareFoldersWithInstitutionPermission: {
    'en-us': 'Share with Institution',
  },
  queryPeopleWithAccess: { 'en-us': 'People with access' },
  addQueryRecipient: { 'en-us': 'Add a person' },
  selectQueryRecipient: { 'en-us': 'Select a user' },
  querySharingMethod: { 'en-us': 'Share Through a Folder or With People' },
  querySharingFolderTab: { 'en-us': 'Folder' },
  querySharingPeopleTab: { 'en-us': 'People' },
  removeQueryRecipient: { 'en-us': 'Remove access for {name:string}' },
  saveQuerySharing: { 'en-us': 'Save Sharing' },
  manageQueryFolderAndSharing: {
    'en-us': 'Manage Sharing · {queryName:string}',
  },
  querySharingDescription: {
    'en-us':
      'Recipients can run this query with their existing data permissions. Only you can edit the original.',
  },
  selectionCount: {
    'en-us': '{selected:string} of {total:string} result rows selected',
    'de-ch': '{selected:string} von {total:string} Ergebniszeilen ausgewählt',
    'es-es':
      '{selected:string} de {total:string} filas de resultados seleccionadas',
    'fr-fr':
      '{selected:string} des {total:string} lignes de résultats sélectionnées',
    'hr-hr': 'Odabrano je {selected:string} od {total:string} redaka rezultata',
    nb: '{selected:string} av {total:string} resultatrader valgt',
    'pt-br':
      '{selected:string} de {total:string} linhas de resultado selecionadas',
    'ru-ru': '{selected:string} из {total:string} строк результатов выбрано',
    'uk-ua': 'Вибрано рядків результатів: {selected:string} з {total:string}',
  },
  selectionUnavailable: {
    'en-us':
      'Record selection is not available for grouped or count-only results.',
    'de-ch':
      'Die Datensatzauswahl ist für gruppierte Ergebnisse oder Ergebnisse, die nur die Anzahl der Datensätze anzeigen, nicht verfügbar.',
    'es-es':
      'La selección de registros no está disponible para resultados agrupados o de solo recuento.',
    'fr-fr':
      "La sélection des enregistrements n'est pas disponible pour les résultats groupés ou les résultats comptabilisés.",
    'hr-hr':
      'Odabir zapisa nije dostupan za grupirane ili samo prebrojane rezultate.',
    nb: 'Valg av poster er ikke tilgjengelig for grupperte resultater eller resultater basert på kun telling.',
    'pt-br':
      'A seleção de registros não está disponível para resultados agrupados ou que contenham apenas contagens.',
    'ru-ru':
      'Выбор записей недоступен для сгруппированных результатов или результатов, содержащих только подсчет.',
    'uk-ua':
      'Вибір записів недоступний для згрупованих або лише підрахованих результатів.',
  },
  selectionLimit: {
    'en-us':
      'At most {limit:number} individual selections or exclusions are supported. Refine the query to select a larger subset.',
    'de-ch':
      'Es werden maximal {limit:number} einzelne Auswahlen oder Ausschlüsse unterstützt. Verfeinern Sie die Abfrage, um eine größere Teilmenge auszuwählen.',
    'es-es':
      'Se admiten como máximo {limit:number} selecciones o exclusiones individuales. Refine la consulta para seleccionar un subconjunto mayor.',
    'fr-fr':
      'Au maximum {limit:number} sélections ou exclusions individuelles sont prises en charge. Affinez la requête pour sélectionner un sous-ensemble plus large.',
    'hr-hr':
      'Podržan je najviše {limit:number} pojedinačnih odabira ili izuzeća. Pročistite upit kako biste odabrali veći podskup.',
    nb: 'Maksimalt {limit:number} individuelle valg eller ekskluderinger støttes. Avgrens spørringen for å velge et større delsett.',
    'pt-br':
      'No máximo {limit:number} seleções ou exclusões individuais são suportadas. Refine a consulta para selecionar um subconjunto maior.',
    'ru-ru':
      'Поддерживается максимум {limit:number} выбор отдельных элементов или исключений. Уточните запрос, чтобы выбрать большее подмножество.',
    'uk-ua':
      'Підтримується максимум {limit:number} окремих варіантів вибору або виключень. Уточніть запит, щоб вибрати більшу підмножину.',
  },
  mapSelectionLimit: {
    'en-us': 'Select at most {limit:number} result rows to display on the map.',
    'de-ch':
      'Wählen Sie maximal {limit:number} Ergebniszeilen aus, die auf der Karte angezeigt werden sollen.',
    'es-es':
      'Seleccione como máximo {limit:number} filas de resultados para mostrar en el mapa.',
    'fr-fr':
      'Sélectionnez au maximum {limit:number} lignes de résultats à afficher sur la carte.',
    'hr-hr':
      'Odaberite najviše {limit:number} redaka rezultata za prikaz na karti.',
    nb: 'Velg maksimalt {limit:number} resultatrader som skal vises på kartet.',
    'pt-br':
      'Selecione no máximo {limit:number} linhas de resultados para exibir no mapa.',
    'ru-ru':
      'Выберите не более {limit:number} строк результатов для отображения на карте.',
    'uk-ua':
      'Виберіть щонайбільше {limit:number} рядків результатів для відображення на карті.',
  },
  query: {
    'en-us': 'Query',
    'ru-ru': 'Запрос',
    'es-es': 'Consulta',
    'fr-fr': 'Requête',
    'uk-ua': 'Запит',
    'de-ch': 'Abfrage',
    'pt-br': 'Consulta',
    'hr-hr': 'Upit',
    nb: 'Utvidet søk',
  },
  queries: {
    'en-us': 'Queries',
    'ru-ru': 'Запросы',
    'es-es': 'Consultas',
    'fr-fr': 'Requêtes',
    'uk-ua': 'Запити',
    'de-ch': 'Abfragen',
    'pt-br': 'Consultas',
    'hr-hr': 'Upiti',
    nb: 'Utvidede søk',
  },
  queryBuilder: {
    'en-us': 'Query Builder',
    'ru-ru': 'Конструктор запросов',
    'es-es': 'Generador de consultas',
    'fr-fr': 'Générateur de requêtes',
    'uk-ua': 'Конструктор запитів',
    'de-ch': 'Query Builder',
    'pt-br': 'Construtor de consultas',
    'hr-hr': 'Alat za izradu upita',
    nb: 'Bygg utvidet søk',
  },
  queryField: {
    'en-us': 'Field',
    'de-ch': 'Feld',
    'es-es': 'Campo',
    'fr-fr': 'Champ',
    'hr-hr': 'Polje',
    nb: 'Felt',
    'pt-br': 'Campo',
    'ru-ru': 'Поле',
    'uk-ua': 'Поле',
  },
  queryOptions: {
    'en-us': 'Options',
    'de-ch': 'Optionen',
    'es-es': 'Opciones',
    'fr-fr': 'Options',
    'hr-hr': 'Opcije',
    nb: 'Alternativer',
    'pt-br': 'Opções',
    'ru-ru': 'Параметры',
    'uk-ua': 'Опції',
  },
  newQueryName: {
    'en-us': 'New Query',
    'es-es': 'Nueva consulta',
    'uk-ua': 'Новий запит',
    'de-ch': 'Neue Anfrage',
    'fr-fr': 'Nouvelle requête',
    'ru-ru': 'Новый запрос',
    'pt-br': 'Nova consulta',
    'hr-hr': 'Novi upit',
    nb: 'Nytt utvidet søk',
  },
  searchFields: {
    comment: `
      Used in a Query Combo Box's hover-over message to show which fields are
      being searched on
    `,
    'en-us': 'Searched fields',
    'ru-ru': 'Поисковые поля',
    'es-es': 'Campos buscados',
    'fr-fr': 'Champs recherchés',
    'uk-ua': 'Пошукові поля',
    'de-ch': 'Durchsuchte Felder',
    'pt-br': 'Campos pesquisados',
    'hr-hr': 'Pretražena polja',
    nb: 'Felter det er søkt i',
  },
  any: {
    'en-us': 'Any',
    'ru-ru': 'Любой',
    'es-es': 'Cualquier',
    'fr-fr': "N'importe lequel",
    'uk-ua': 'Будь-який',
    'de-ch': 'Beliebig',
    'pt-br': 'Qualquer',
    'hr-hr': 'Bilo koji',
    nb: 'Hva som helst',
  },
  startValue: {
    'en-us': 'Start Value',
    'ru-ru': 'Начальное значение',
    'es-es': 'Valor inicial',
    'fr-fr': 'Valeur initiale',
    'uk-ua': 'Початкове значення',
    'de-ch': 'Startwert',
    'pt-br': 'Valor inicial',
    'hr-hr': 'Početna vrijednost',
    nb: 'Startverdi',
  },
  endValue: {
    'en-us': 'End Value',
    'ru-ru': 'Конечная стоимость',
    'es-es': 'Valor final',
    'fr-fr': 'Valeur finale',
    'uk-ua': 'Кінцеве значення',
    'de-ch': 'Endwert',
    'pt-br': 'Valor final',
    'hr-hr': 'Krajnja vrijednost',
    nb: 'Sluttverdi',
  },
  saveQuery: {
    'en-us': 'Save Query',
    'ru-ru': 'Сохранить запрос',
    'es-es': 'Guardar consulta',
    'fr-fr': 'Enregistrer la requête',
    'uk-ua': 'Зберегти запит',
    'de-ch': 'Anfrage speichern',
    'pt-br': 'Salvar consulta',
    'hr-hr': 'Spremi upit',
    nb: 'Lagre søk',
  },
  saveClonedQuery: {
    'en-us': 'Save query as...',
    'ru-ru': 'Сохранить запрос как...',
    'es-es': 'Guardar consulta como...',
    'fr-fr': 'Enregistrer la requête sous...',
    'uk-ua': 'Зберегти запит як...',
    'de-ch': 'Abfrage speichern unter...',
    'pt-br': 'Salvar consulta como...',
    'hr-hr': 'Spremi upit kao...',
    nb: 'Lagre søk som...',
  },
  saveClonedQueryDescription: {
    'en-us':
      'The query will be saved with a new name leaving the current query unchanged.',
    'ru-ru':
      'Запрос будет сохранен под новым именем, при этом текущий запрос останется без изменений.',
    'es-es':
      'La consulta se guardará con un nombre nuevo, dejando la consulta actual sin cambios.',
    'fr-fr':
      'La requête sera enregistrée sous un nouveau nom, la requête actuelle restant inchangée.',
    'uk-ua':
      'Запит буде збережено з новою назвою, а поточний запит залишиться незмінним.',
    'de-ch':
      'Die Abfrage wird unter einem neuen Namen gespeichert, die aktuelle Abfrage bleibt dabei unverändert.',
    'pt-br':
      'A consulta será salva com um novo nome, mantendo-se a consulta atual inalterada.',
    'hr-hr':
      'Upit će biti spremljen pod novim nazivom, a trenutni upit će ostati nepromijenjen.',
    nb: 'Søket vil bli lagret med et nytt navn, og det originale søket forblir uendret.',
  },
  queryDeleteIncomplete: {
    'en-us': 'Query definition contains incomplete fields',
    'ru-ru': 'Определение запроса содержит неполные поля.',
    'es-es': 'La definición de la consulta contiene campos incompletos.',
    'fr-fr': 'La définition de la requête contient des champs incomplets',
    'uk-ua': 'Визначення запиту містить неповні поля',
    'de-ch': 'Die Abfragedefinition enthält unvollständige Felder',
    'pt-br': 'A definição da consulta contém campos incompletos.',
    'hr-hr': 'Definicija upita sadrži nepotpuna polja',
    nb: 'Søke-definisjonen inneholder ufullstendige felt',
  },
  queryDeleteIncompleteDescription: {
    'en-us':
      'There are uncompleted fields in the query definition. Do you want to remove them?',
    'ru-ru':
      'В определении запроса есть незаполненные поля. Вы хотите их удалить?',
    'es-es':
      'Hay campos incompletos en la definición de la consulta. ¿Desea eliminarlos?',
    'fr-fr':
      'La définition de la requête contient des champs incomplets. Voulez-vous les supprimer ?',
    'uk-ua': 'У визначенні запиту є незаповнені поля. Видалити їх?',
    'de-ch':
      'Die Abfragedefinition enthält unvollständige Felder. Möchten Sie diese entfernen?',
    'pt-br':
      'Existem campos incompletos na definição da consulta. Deseja removê-los?',
    'hr-hr':
      'U definiciji upita postoje neispunjena polja. Želite li ih ukloniti?',
    nb: 'Det er ufullførte felt i søkedefinisjonen. Vil du fjerne dem?',
  },
  queryUnloadProtect: {
    'en-us': 'The new or modified query definition has not been saved',
    'ru-ru': 'Новое или измененное определение запроса не было сохранено.',
    'es-es': 'La definición de consulta nueva o modificada no se ha guardado.',
    'fr-fr': "La requête nouvelle ou modifiée n'a pas été enregistrée",
    'uk-ua': 'Нове або змінене визначення запиту не збережено',
    'de-ch':
      'Die neue oder geänderte Abfragedefinition wurde nicht gespeichert.',
    'pt-br': 'A definição de consulta nova ou modificada não foi salva.',
    'hr-hr': 'Nova ili izmijenjena definicija upita nije spremljena',
    nb: 'Den nye eller endrede søkedefinisjonen er ikke lagret',
  },
  recordSetToQuery: {
    comment: 'Example: Creating a Record Set from Query',
    'en-us': 'Creating a {recordSetTable:string} from Query',
    'ru-ru': 'Создание {recordSetTable:string} из запроса',
    'es-es': 'Creación de un {recordSetTable:string} a partir de una consulta',
    'fr-fr': "Création d'un {recordSetTable:string} à partir d'une requête",
    'uk-ua': 'Створення {recordSetTable:string} із запиту',
    'de-ch': 'Erstellen eines {recordSetTable:string} aus der Abfrage',
    'pt-br': 'Criando um {recordSetTable:string} a partir de uma consulta',
    'hr-hr': 'Izrada {recordSetTable:string} iz upita',
    nb: 'Oppretter en {recordSetTable:string} fra Utvidet søk',
  },
  recordSetToQueryDescription: {
    'en-us': 'Generating {recordSetTable:string}...',
    'ru-ru': 'Генерация {recordSetTable:string}...',
    'es-es': 'Generando {recordSetTable:string}...',
    'fr-fr': 'Génération de {recordSetTable:string}...',
    'uk-ua': 'Генерування {recordSetTable:string}...',
    'de-ch': 'Generiere {recordSetTable:string}...',
    'pt-br': 'Gerando {recordSetTable:string}...',
    'hr-hr': 'Generiranje {recordSetTable:string}...',
    nb: 'Genererer {recordSetTable:string}...',
  },
  recordSetCreated: {
    'en-us': '{recordSetTable:string} Created',
    'ru-ru': '{recordSetTable:string} Создано',
    'es-es': '{recordSetTable:string} Creado',
    'fr-fr': '{recordSetTable:string} Créé',
    'uk-ua': '{recordSetTable:string} Створено',
    'de-ch': '{recordSetTable:string} Erstellt',
    'pt-br': '{recordSetTable:string} Criado',
    'hr-hr': '{recordSetTable:string} Kreirano',
    nb: '{recordSetTable:string} Opprettet',
  },
  missingCoordinatesForKml: {
    'en-us': 'Unable to export to KML',
    'ru-ru': 'Не удалось экспортировать в KML.',
    'es-es': 'No se puede exportar a KML.',
    'fr-fr': "Impossible d'exporter au format KML",
    'uk-ua': 'Не вдалося експортувати в KML',
    'de-ch': 'Export nach KML nicht möglich',
    'pt-br': 'Não foi possível exportar para KML.',
    'hr-hr': 'Nije moguće izvesti u KML',
    nb: 'Kan ikke eksportere til KML',
  },
  missingCoordinatesForKmlDescription: {
    'en-us': 'Please add latitude and longitude fields to the query.',
    'ru-ru': 'Пожалуйста, добавьте в запрос поля широты и долготы.',
    'es-es': 'Por favor, añada los campos de latitud y longitud a la consulta.',
    'fr-fr':
      'Veuillez ajouter les champs de latitude et de longitude à la requête.',
    'uk-ua': 'Будь ласка, додайте до запиту поля широти та довготи.',
    'de-ch': 'Bitte fügen Sie der Abfrage Breiten- und Längengradfelder hinzu.',
    'pt-br':
      'Por favor, adicione os campos de latitude e longitude à consulta.',
    'hr-hr': 'Molimo dodajte polja za zemljopisnu širinu i dužinu u upit.',
    nb: 'Legg til felt for breddegrad og lengdegrad i søket.',
  },
  queryExportStarted: {
    'en-us': 'Export File Being Created',
    'ru-ru': 'Создается файл экспорта',
    'es-es': 'Se está creando el archivo de exportación.',
    'fr-fr': "Création du fichier d'exportation en cours",
    'uk-ua': 'Створення файлу експорту',
    'de-ch': 'Exportdatei wird erstellt',
    'pt-br': 'Arquivo de exportação sendo criado',
    'hr-hr': 'Izrada izvozne datoteke',
    nb: 'Eksportfil opprettes',
  },
  queryExportStartedDescription: {
    'en-us':
      'A notification will appear when the export file is complete and ready for download.',
    'es-es':
      'Aparecerá una notificación cuando el archivo de exportación esté completo y listo para su descarga.',
    'uk-ua':
      'З’явиться сповіщення, коли експорт файлу буде завершено та він буде готовий до завантаження.',
    'de-ch':
      'Eine Benachrichtigung wird angezeigt, sobald die Exportdatei fertiggestellt und zum Download bereit ist.',
    'fr-fr':
      "Une notification s'affichera lorsque le fichier d'exportation sera terminé et prêt à être téléchargé.",
    'ru-ru':
      'Уведомление появится, когда экспорт файла будет завершен и файл будет готов к загрузке.',
    'pt-br':
      'Uma notificação aparecerá quando o arquivo de exportação estiver completo e pronto para download.',
    'hr-hr':
      'Obavijest će se pojaviti kada je izvozna datoteka dovršena i spremna za preuzimanje.',
    nb: 'Det vises et varsel når eksportfilen er fullført og klar for nedlasting.',
  },
  invalidPicklistValue: {
    comment: 'Used when selected pick list value is not one of allowed values',
    'en-us': '{value:string} (current, invalid value)',
    'ru-ru': '{value:string} (текущее, недопустимое значение)',
    'es-es': '{value:string} (actual, valor no válido)',
    'fr-fr': '{value:string} (valeur actuelle, invalide)',
    'uk-ua': '{value:string} (поточне, недійсне значення)',
    'de-ch': '{value:string} (aktueller, ungültiger Wert)',
    'pt-br': '{value:string} (valor atual inválido)',
    'hr-hr': '{value:string} (trenutna, nevažeća vrijednost)',
    nb: '{value:string} (gjeldende, ugyldig verdi)',
  },
  queryRecordSetAction: {
    'en-us': 'Run a query on "{recordSetName:string}"',
  },
  queryRecordSetTitle: {
    comment: 'Used in query builder header when querying on record set',
    'en-us':
      'Query: "{queryName:string}" on {recordSetTable:string}: "{recordSetName:string}"',
    'ru-ru':
      'Запрос: "{queryName:string}" на {recordSetTable:string}: "{recordSetName:string}"',
    'es-es':
      'Consulta: "{queryName:string}" en {recordSetTable:string}: "{recordSetName:string}"',
    'fr-fr':
      'Requête : "{queryName:string}" sur {recordSetTable:string} : "{recordSetName:string}"',
    'uk-ua':
      'Запит: "{queryName:string}" на {recordSetTable:string}: "{recordSetName:string}"',
    'de-ch':
      'Anfrage: "{queryName:string}" auf {recordSetTable:string}: "{recordSetName:string}"',
    'pt-br':
      'Consulta: "{queryName:string}" em {recordSetTable:string}: "{recordSetName:string}"',
    'hr-hr':
      'Upit: "{queryName:string}" na {recordSetTable:string}: "{recordSetName:string}"',
    nb: 'Søk: "{queryName:string}" på {recordSetTable:string}: "{recordSetName:string}"',
  },
  treeQueryName: {
    comment: 'Used in query builder header when querying on tree node usages',
    'en-us': '{tableName:string} using "{nodeFullName:string}"',
    'ru-ru': '{tableName:string} с использованием "{nodeFullName:string}"',
    'es-es': '{tableName:string} usando "{nodeFullName:string}"',
    'fr-fr': '{tableName:string} utilisant "{nodeFullName:string}"',
    'uk-ua': '{tableName:string} використовує "{nodeFullName:string}"',
    'de-ch': '{tableName:string} verwendet "{nodeFullName:string}"',
    'pt-br': '{tableName:string} usando "{nodeFullName:string}"',
    'hr-hr': '{tableName:string} koristi "{nodeFullName:string}"',
    nb: '{tableName:string} bruker «{nodeFullName:string}»',
  },
  newButtonDescription: {
    'en-us': 'Add New Field',
    'ru-ru': 'Добавить новое поле',
    'es-es': 'Agregar nuevo campo',
    'fr-fr': 'Ajouter un nouveau champ',
    'uk-ua': 'Додати нове поле',
    'de-ch': 'Neues Feld hinzufügen',
    'pt-br': 'Adicionar novo campo',
    'hr-hr': 'Dodaj novo polje',
    nb: 'Legg til nytt felt',
  },
  countOnly: {
    comment: 'Verb',
    'en-us': 'Count',
    'ru-ru': 'Считать',
    'es-es': 'Contar',
    'fr-fr': 'Compter',
    'uk-ua': 'Кількість',
    'de-ch': 'Zählen',
    'pt-br': 'Contar',
    'hr-hr': 'Računati',
    nb: 'Antall',
  },
  distinct: {
    'en-us': 'Distinct',
    'ru-ru': 'Отчетливый',
    'es-es': 'Distinto',
    'fr-fr': 'Distinct (uniquement les valeurs uniques présentes en base)',
    'uk-ua': 'Виразний',
    'de-ch': 'Unterscheidbar',
    'pt-br': 'Distinto',
    'hr-hr': 'Različito',
    nb: 'Distinkt',
  },
  series: {
    'en-us': 'Series',
    'de-ch': 'Serie',
    'es-es': 'Serie',
    'fr-fr':
      'Série (regroupe les résultats dont les valeurs recherchées sont identifiques)',
    'pt-br': 'Série',
    'ru-ru': 'Ряд',
    'uk-ua': 'Серія',
    'hr-hr': 'Niz',
    nb: 'Serier',
  },
  searchSynonyms: {
    'en-us': 'Search Synonyms',
    'de-ch': 'Synonyme suchen',
    'es-es': 'Buscar sinónimos',
    'fr-fr': 'Rechercher les synonymes',
    'hr-hr': 'Pretraži sinonime',
    'pt-br': 'Pesquisar sinônimos',
    'ru-ru': 'Поиск синонимов',
    'uk-ua': 'Пошук синонімів',
    nb: 'Søk etter synonymer',
  },
  createCsv: {
    'en-us': 'Create CSV',
    'ru-ru': 'Создать CSV-файл',
    'es-es': 'Crear CSV',
    'fr-fr': 'Créer un fichier CSV',
    'uk-ua': 'Створити CSV-файл',
    'de-ch': 'CSV erstellen',
    'pt-br': 'Criar arquivo CSV',
    'hr-hr': 'Izradi CSV',
    nb: 'Opprett CSV',
  },
  createKml: {
    'en-us': 'Create KML',
    'ru-ru': 'Создать KML',
    'es-es': 'Crear KML',
    'fr-fr': 'Créer un fichier KML',
    'uk-ua': 'Створити KML',
    'de-ch': 'KML erstellen',
    'pt-br': 'Criar KML',
    'hr-hr': 'Izradi KML',
    nb: 'Opprett KML',
  },
  exportToWebPortal: {
    'en-us': 'Export to Web Portal',
    'de-ch': 'Zum Webportal exportieren',
    'hr-hr': 'Izvoz na web portal',
    'pt-br': 'Exportar para o portal da Web',
    'ru-ru': 'Экспорт на веб-портал',
    'es-es': 'Exportar al portal web',
    'fr-fr': 'Exporter vers le portail Web',
    nb: 'Eksporter til nettportal',
    'uk-ua': 'Експорт на веб-портал',
  },
  webPortalExportDuplicateRecordIds: {
    'en-us': 'Query contains duplicate record IDs',
    'de-ch': 'Die Abfrage enthält doppelte Datensatz-IDs',
    'hr-hr': 'Upit sadrži duplicirane ID-ove zapisa',
    'pt-br': 'A consulta contém IDs de registro duplicados.',
    'ru-ru': 'Запрос содержит повторяющиеся идентификаторы записей.',
    'es-es': 'La consulta contiene identificadores de registro duplicados.',
    'fr-fr': "La requête contient des identifiants d'enregistrement en double",
    nb: "Søket inneholder dupliserte databasepost-ID'er",
    'uk-ua': 'Запит містить дублікати ідентифікаторів записів',
  },
  webPortalExportDuplicateRecordIdsDescription: {
    'en-us':
      'Please modify the query so that it returns unique records for each returned row.',
    'de-ch':
      'Bitte ändern Sie die Abfrage so, dass sie für jede zurückgegebene Zeile eindeutige Datensätze liefert.',
    'hr-hr':
      'Molimo vas da izmijenite upit tako da vraća jedinstvene zapise za svaki vraćeni redak.',
    'pt-br':
      'Por favor, modifique a consulta para que ela retorne registros únicos para cada linha retornada.',
    'ru-ru':
      'Пожалуйста, измените запрос таким образом, чтобы он возвращал уникальные записи для каждой строки.',
    'es-es':
      'Modifique la consulta para que devuelva registros únicos para cada fila devuelta.',
    'fr-fr':
      "Veuillez modifier la requête afin qu'elle renvoie des enregistrements uniques pour chaque ligne retournée.",
    nb: 'Vennligst endre søket slik at det returnerer unike poster for hver returnerte rad.',
    'uk-ua':
      'Будь ласка, змініть запит так, щоб він повертав унікальні записи для кожного повернутого рядка.',
  },
  webPortalExportDuplicateHint: {
    'en-us':
      '(Hint: You may need to add a condition for current determination or use an aggregator for preparations or collectors.)',
    'de-ch':
      '(Hinweis: Möglicherweise müssen Sie eine Bedingung für die aktuelle Ermittlung hinzufügen oder einen Aggregator für Präparationen oder Sammler verwenden.)',
    'hr-hr':
      '(Savjet: Možda ćete trebati dodati uvjet za određivanje struje ili koristiti agregator za pripreme ili kolekcionare.)',
    'pt-br':
      '(Dica: Pode ser necessário adicionar uma condição para a determinação da corrente ou usar um agregador para preparações ou coletores.)',
    'ru-ru':
      '(Подсказка: Возможно, вам потребуется добавить условие для определения текущего состояния или использовать агрегатор для подготовки образцов или сбора данных.)',
    'es-es':
      '(Sugerencia: Es posible que deba agregar una condición para la determinación actual o utilizar un agregador para preparaciones o recolectores).',
    'fr-fr':
      '(Conseil : vous devrez peut-être ajouter une condition pour la détermination actuelle ou utiliser un agrégateur pour les préparations ou les collecteurs.)',
    nb: '(Hint: Du må kanskje legge til en betingelse for nåværende bestemmelse eller bruke en aggregator for preparater eller samlere.)',
    'uk-ua':
      '(Підказка: Можливо, вам знадобиться додати умову для визначення струму або використати агрегатор для препаратів чи колекціонерів.)',
  },
  createRecordSet: {
    'en-us': 'Create {recordSetTable:string}',
    'ru-ru': 'Создать {recordSetTable:string}',
    'es-es': 'Crear {recordSetTable:string}',
    'fr-fr': 'Créer {recordSetTable:string}',
    'uk-ua': 'Створити {recordSetTable:string}',
    'de-ch': '{recordSetTable:string} erstellen',
    'pt-br': 'Criar {recordSetTable:string}',
    'hr-hr': 'Stvori {recordSetTable:string}',
    nb: 'Opprett {recordSetTable:string}',
  },
  saveAs: {
    'en-us': 'Save As',
    'es-es': 'Guardar como',
    'uk-ua': 'Зберегти як',
    'de-ch': 'Speichern unter',
    'fr-fr': 'Enregistrer sous',
    'ru-ru': 'Сохранить как',
    'pt-br': 'Salvar como',
    'hr-hr': 'Spremi kao',
    nb: 'Lagre som',
  },
  anyRank: {
    'en-us': '(any rank)',
    'ru-ru': '(любого ранга)',
    'es-es': '(cualquier rango)',
    'fr-fr': '(tous rangs)',
    'uk-ua': '(будь-який ранг)',
    'de-ch': '(beliebiger Rang)',
    'pt-br': '(qualquer patente)',
    'hr-hr': '(bilo koji rang)',
    nb: '(hvilken som helst plassering)',
  },
  anyTree: {
    'en-us': '(any tree)',
    'de-ch': '(beliebiger Baum)',
    'es-es': '(cualquier árbol)',
    'fr-fr': "(n'importe quel arbre)",
    'pt-br': '(qualquer árvore)',
    'ru-ru': '(любое дерево)',
    'uk-ua': '(будь-яке дерево)',
    'hr-hr': '(bilo koje drvo)',
    nb: '(hvilket som helst tre)',
  },
  moveUp: {
    comment: 'As in move it up',
    'en-us': 'Move Up',
    'ru-ru': 'Поднимитесь выше',
    'es-es': 'Subir',
    'fr-fr': 'Monter',
    'uk-ua': 'Перемістити вгору',
    'de-ch': 'Aufsteigen',
    'pt-br': 'Subir de nível',
    'hr-hr': 'Pomakni gore',
    nb: 'Flytt opp',
  },
  moveDown: {
    comment: 'As in move it down',
    'en-us': 'Move Down',
    'ru-ru': 'Спуститесь вниз',
    'es-es': 'Baja',
    'fr-fr': 'Descendre',
    'uk-ua': 'Перемістити вниз',
    'de-ch': 'Nach unten bewegen',
    'pt-br': 'Desça',
    'hr-hr': 'Pomakni prema dolje',
    nb: 'Flytt ned',
  },
  sort: {
    'en-us': 'Sort',
    'ru-ru': 'Сортировка',
    'es-es': 'Clasificar',
    'fr-fr': 'Trier',
    'uk-ua': 'Сортувати',
    'de-ch': 'Sortieren',
    'pt-br': 'Organizar',
    'hr-hr': 'Vrsta',
    nb: 'Sorter',
  },
  ascendingSort: {
    'en-us': 'Ascending Sort',
    'ru-ru': 'По возрастанию',
    'es-es': 'Orden ascendente',
    'fr-fr': 'Tri croissant',
    'uk-ua': 'Сортування за зростанням',
    'de-ch': 'Aufsteigende Sortierung',
    'pt-br': 'Classificação Ascendente',
    'hr-hr': 'Uzlazno sortiranje',
    nb: 'Stigende sortering',
  },
  descendingSort: {
    'en-us': 'Descending Sort',
    'ru-ru': 'Убывающая сортировка',
    'es-es': 'Orden descendente',
    'fr-fr': 'Tri décroissant',
    'uk-ua': 'Сортування за спаданням',
    'de-ch': 'Absteigende Sortierung',
    'pt-br': 'Classificação decrescente',
    'hr-hr': 'Silazno sortiranje',
    nb: 'Synkende sortering',
  },
  negate: {
    comment: 'as in negate query condition',
    'en-us': 'Negate',
    'ru-ru': 'Отрицать',
    'es-es': 'Negar',
    'fr-fr': 'Nier',
    'uk-ua': 'Заперечити',
    'de-ch': 'Negieren',
    'pt-br': 'Negar',
    'hr-hr': 'Negirati',
    nb: 'Motsatt',
  },
  showButtonDescription: {
    'en-us': 'Show in results',
    'es-es': 'Mostrar en los resultados',
    'uk-ua': 'Показувати в результатах',
    'de-ch': 'In den Ergebnissen anzeigen',
    'fr-fr': 'Afficher dans les résultats',
    'ru-ru': 'Показать в результатах',
    'pt-br': 'Mostrar nos resultados',
    'hr-hr': 'Prikaži u rezultatima',
    nb: 'Vis i resultatene',
  },
  aggregatedInline: {
    'en-us': '(aggregated)',
    'ru-ru': '(в совокупности)',
    'es-es': '(agregado)',
    'fr-fr': '(agrégé)',
    'uk-ua': '(узагальнено)',
    'de-ch': '(aggregiert)',
    'pt-br': '(agregado)',
    'hr-hr': '(agregirano)',
    nb: '(aggregert)',
  },
  formattedInline: {
    'en-us': '(formatted)',
    'ru-ru': '(отформатировано)',
    'es-es': '(formateado)',
    'fr-fr': '(formaté)',
    'uk-ua': '(відформатовано)',
    'de-ch': '(formatiert)',
    'pt-br': '(formatado)',
    'hr-hr': '(formatirano)',
    nb: '(formatert)',
  },
  like: {
    'en-us': 'Like',
    'ru-ru': 'Нравиться',
    'es-es': 'Como',
    'fr-fr': 'Comme',
    'uk-ua': 'Подобається',
    'de-ch': 'Wie',
    'pt-br': 'Como',
    'hr-hr': 'Kao',
    nb: 'Ligner',
  },
  likeDescription: {
    comment: 'Explains the use of special symbols for the "like" query filter',
    'en-us':
      'Use "%" to match any number of characters.\n\nUse "_" to match a single character',
    'ru-ru':
      'Используйте символ "%" для сопоставления любого количества символов.\n\n\n\n\n\nИспользуйте символ "_" для сопоставления одного символа.',
    'es-es':
      'Usa "%" para que coincida con cualquier número de caracteres.\n\n\n\n\n\nUsa "_" para que coincida con un solo carácter.',
    'fr-fr':
      'Utiliser "%" pour remplacer n\'importe quel nombre de caractères.\n\nUtiliser "_" pour remplacer un seul caractère',
    'uk-ua':
      'Використовуйте "%" для пошуку будь-якої кількості символів. Використовуйте "_" для пошуку одного символу.',
    'de-ch':
      'Verwenden Sie „%“, um eine beliebige Anzahl von Zeichen zu finden.\n\nVerwenden Sie „_“, um ein einzelnes Zeichen zu finden.',
    'pt-br':
      'Use "%" para corresponder a qualquer número de caracteres.\n\nUse "_" para corresponder a um único caractere.',
    'hr-hr':
      'Koristite "%" za pronalaženje bilo kojeg broja znakova. Koristite "_" za pronalaženje jednog znaka.',
    nb: 'Bruk «%» for å finne et hvilket som helst antall tegn.\n\nBruk «_» for å finne ett enkelt tegn.',
  },
  equal: {
    'en-us': 'Equal',
    'ru-ru': 'Равный',
    'es-es': 'Igual',
    'fr-fr': 'Égal',
    'uk-ua': 'Рівний',
    'de-ch': 'Gleich',
    'pt-br': 'Igual',
    'hr-hr': 'Jednak',
    nb: 'Lik',
  },
  greaterThan: {
    'en-us': 'Greater than',
    'ru-ru': 'Больше, чем',
    'es-es': 'Más que',
    'fr-fr': 'Supérieur à',
    'uk-ua': 'Більше ніж',
    'de-ch': 'Größer als',
    'pt-br': 'Maior que',
    'hr-hr': 'Veće od',
    nb: 'Større enn',
  },
  lessThan: {
    'en-us': 'Less than',
    'ru-ru': 'Меньше, чем',
    'es-es': 'Menos que',
    'fr-fr': 'Inférieur à',
    'uk-ua': 'Менше ніж',
    'de-ch': 'Weniger als',
    'pt-br': 'Menor que',
    'hr-hr': 'Manje od',
    nb: 'Mindre enn',
  },
  greaterOrEqualTo: {
    'en-us': 'Greater or Equal to',
    'ru-ru': 'Больше или равно',
    'es-es': 'Mayor o igual que',
    'fr-fr': 'Supérieur ou égal à',
    'uk-ua': 'Більше або дорівнює',
    'de-ch': 'Größer oder gleich',
    'pt-br': 'Maior ou igual a',
    'hr-hr': 'Veće ili jednako',
    nb: 'Større enn eller lik',
  },
  lessOrEqualTo: {
    'en-us': 'Less or Equal to',
    'ru-ru': 'Меньше или равно',
    'es-es': 'Menor o igual a',
    'fr-fr': 'Inférieur ou égal à',
    'uk-ua': 'Менше або дорівнює',
    'de-ch': 'Kleiner oder gleich',
    'pt-br': 'Menor ou igual a',
    'hr-hr': 'Manje ili jednako',
    nb: 'Mindre enn eller lik',
  },
  true: {
    'en-us': 'True',
    'ru-ru': 'Истинный',
    'es-es': 'Verdadero',
    'fr-fr': 'Vrai',
    'uk-ua': 'Правда',
    'de-ch': 'WAHR',
    'pt-br': 'Verdadeiro',
    'hr-hr': 'Pravi',
    nb: 'Sant',
  },
  false: {
    'en-us': 'False',
    'ru-ru': 'ЛОЖЬ',
    'es-es': 'FALSO',
    'fr-fr': 'Faux',
    'uk-ua': 'Хибно',
    'de-ch': 'FALSCH',
    'pt-br': 'Falso',
    'hr-hr': 'Lažno',
    nb: 'Usant',
  },
  trueOrNull: {
    'en-us': 'True or Empty',
    'ru-ru': 'Истина или Пусто',
    'es-es': 'Verdadero o vacío',
    'fr-fr': 'Vrai ou vide',
    'uk-ua': 'Правда або порожньо',
    'de-ch': 'Wahr oder leer',
    'pt-br': 'Verdadeiro ou Vazio',
    'hr-hr': 'Točno ili prazno',
    nb: 'Sant eller tom',
  },
  falseOrNull: {
    'en-us': 'False or Empty',
    'ru-ru': 'Ложь или Пустота',
    'es-es': 'Falso o vacío',
    'fr-fr': 'Faux ou vide',
    'uk-ua': 'Хибне або порожнє',
    'de-ch': 'Falsch oder leer',
    'pt-br': 'Falso ou Vazio',
    'hr-hr': 'Lažno ili prazno',
    nb: 'Usant eller tom',
  },
  between: {
    'en-us': 'Between',
    'ru-ru': 'Между',
    'es-es': 'Entre',
    'fr-fr': 'Entre',
    'uk-ua': 'Між',
    'de-ch': 'Zwischen',
    'pt-br': 'Entre',
    'hr-hr': 'Između',
    nb: 'Mellom',
  },
  in: {
    'en-us': 'In',
    'ru-ru': 'В',
    'es-es': 'En',
    'fr-fr': 'Dans',
    'uk-ua': 'У',
    'de-ch': 'In',
    'pt-br': 'Em',
    'hr-hr': 'U',
    nb: 'I',
  },
  inDescription: {
    'en-us': 'A comma-separated list of values',
    'ru-ru': 'Список значений, разделенных запятыми.',
    'es-es': 'Una lista de valores separados por comas.',
    'fr-fr': 'Une liste de valeurs séparées par des virgules',
    'uk-ua': 'Список значень, розділених комами',
    'de-ch': 'Eine durch Kommas getrennte Liste von Werten',
    'pt-br': 'Uma lista de valores separados por vírgulas',
    'hr-hr': 'Popis vrijednosti odvojenih zarezima',
    nb: 'En kommaseparert liste med verdier',
  },
  contains: {
    'en-us': 'Contains',
    'ru-ru': 'Содержит',
    'es-es': 'Contiene',
    'fr-fr': 'Contient',
    'uk-ua': 'Містить',
    'de-ch': 'Enthält',
    'pt-br': 'Contém',
    'hr-hr': 'Sadrži',
    nb: 'Inneholder',
  },
  empty: {
    'en-us': 'Empty',
    'ru-ru': 'Пустой',
    'es-es': 'Vacío',
    'fr-fr': 'Vide',
    'uk-ua': 'Порожній',
    'de-ch': 'Leer',
    'pt-br': 'Vazio',
    'hr-hr': 'Prazan',
    nb: 'Tom',
  },
  and: {
    'en-us': 'and',
    'ru-ru': 'и',
    'es-es': 'y',
    'fr-fr': 'et',
    'uk-ua': 'і',
    'de-ch': 'Und',
    'pt-br': 'e',
    'hr-hr': 'i',
    nb: 'og',
  },
  startsWith: {
    'en-us': 'Starts With',
    'ru-ru': 'Начинается с',
    'es-es': 'Comienza con',
    'fr-fr': 'Commence par',
    'uk-ua': 'Починається з',
    'de-ch': 'Beginnt mit',
    'pt-br': 'Começa com',
    'hr-hr': 'Počinje s',
    nb: 'Starter med',
  },
  endsWith: {
    'en-us': 'Ends With',
    'de-ch': 'Endet mit',
    'es-es': 'Termina con',
    'fr-fr': 'Se termine par',
    'pt-br': 'Termina com',
    'ru-ru': 'Заканчивается',
    'uk-ua': 'Закінчується на',
    'hr-hr': 'Završava s',
    nb: 'Slutter med',
  },
  or: {
    'en-us': 'or',
    'ru-ru': 'или',
    'es-es': 'o',
    'fr-fr': 'ou',
    'uk-ua': 'або',
    'de-ch': 'oder',
    'pt-br': 'ou',
    'hr-hr': 'ili',
    nb: 'eller',
  },
  yes: {
    'en-us': 'Yes',
    'ru-ru': 'Да',
    'es-es': 'Sí',
    'fr-fr': 'Oui',
    'uk-ua': 'Так',
    'de-ch': 'Ja',
    'pt-br': 'Sim',
    'hr-hr': 'Da',
    nb: 'Ja',
  },
  queryResults: {
    'en-us': 'Query Results',
    'ru-ru': 'Результаты запроса',
    'es-es': 'Resultados de la consulta',
    'fr-fr': 'Résultats de la requête',
    'uk-ua': 'Результати запиту',
    'de-ch': 'Suchergebnisse',
    'pt-br': 'Resultados da consulta',
    'hr-hr': 'Rezultati upita',
    nb: 'Søkeresultater',
  },
  browseInForms: {
    'en-us': 'Browse in Forms',
    'ru-ru': 'Просмотр в формах',
    'es-es': 'Explorar en Formularios',
    'fr-fr': 'Parcourir dans les formulaires',
    'uk-ua': 'Переглянути у Формах',
    'de-ch': 'Formulare durchsuchen',
    'pt-br': 'Navegar em formulários',
    'hr-hr': 'Pregledaj u Obrascima',
    nb: 'Bla gjennom i skjemaer',
  },
  configureQueryTables: {
    'en-us': 'Configure visible query tables',
    'ru-ru': 'Настройка видимых таблиц запросов',
    'es-es': 'Configurar tablas de consulta visibles',
    'fr-fr': 'Configurer les tables de requêtes visibles',
    'uk-ua': 'Налаштування видимих таблиць запитів',
    'de-ch': 'Sichtbare Abfragetabellen konfigurieren',
    'pt-br': 'Configurar tabelas de consulta visíveis',
    'hr-hr': 'Konfiguriranje vidljivih tablica upita',
    nb: 'Konfigurer synlige søketabeller',
  },
  exportQueryForDwca: {
    'en-us': 'Export query for DwCA definition',
    'ru-ru': 'Экспорт запроса для определения DwCA',
    'es-es': 'Exportar consulta para la definición de DwCA',
    'fr-fr': 'Exporter la requête pour créer une archive DwC',
    'uk-ua': 'Експорт запиту для визначення DwCA',
    'de-ch': 'Exportabfrage für DwCA-Definition',
    'pt-br': 'Consulta de exportação para definição de DwCA',
    'hr-hr': 'Izvoz upita za definiciju DwCA-a',
    nb: 'Eksportforespørsel for DwCA-definisjon',
  },
  exportQueryAsReport: {
    'en-us': 'Define report based on query',
    'ru-ru': 'Сформулируйте отчет на основе запроса.',
    'es-es': 'Definir informe en función de la consulta',
    'fr-fr': 'Créer un rapport à partir de la requête',
    'uk-ua': 'Визначити звіт на основі запиту',
    'de-ch': 'Bericht basierend auf einer Abfrage definieren',
    'pt-br': 'Defina o relatório com base na consulta.',
    'hr-hr': 'Definiraj izvješće na temelju upita',
    nb: 'Definer rapport basert på søk',
  },
  exportQueryAsLabel: {
    'en-us': 'Define label based on query',
    'ru-ru': 'Определите метку на основе запроса.',
    'es-es': 'Definir etiqueta en función de la consulta',
    'fr-fr': 'Créer une étiquette à partir de la requête',
    'uk-ua': 'Визначити мітку на основі запиту',
    'de-ch': 'Definiere Label basierend auf der Abfrage',
    'pt-br': 'Defina o rótulo com base na consulta.',
    'hr-hr': 'Definiraj oznaku na temelju upita',
    nb: 'Definer etikett basert på søk',
  },
  treeMerge: {
    comment: 'Audit Log Action Type',
    'en-us': 'Tree Merge',
    'ru-ru': 'Слияние деревьев',
    'es-es': 'Fusión de árboles',
    'fr-fr': "Fusion d'arbres",
    'uk-ua': "Об'єднання дерев",
    'de-ch': 'Baumzusammenführung',
    'pt-br': 'Fusão de árvores',
    'hr-hr': 'Spajanje stabla',
    nb: 'Tresammenslåing',
  },
  treeMove: {
    comment: 'Audit Log Action Type',
    'en-us': 'Tree Move',
    'ru-ru': 'Перемещение дерева',
    'es-es': 'Traslado de árboles',
    'fr-fr': "Déplacement d'arbre",
    'uk-ua': 'Переміщення дерева',
    'de-ch': 'Baumversetzung',
    'pt-br': 'Movimentação da árvore',
    'hr-hr': 'Pomicanje stabla',
    nb: 'Treflytting',
  },
  treeSynonymize: {
    comment: 'Audit Log Action Type',
    'en-us': 'Tree Synonymize',
    'ru-ru': 'Дерево Синонимизировать',
    'es-es': 'Árbol Sinonimizar',
    'fr-fr': 'Synonymiser',
    'uk-ua': 'Синонімізація дерева',
    'de-ch': 'Baum Synonymisieren',
    'pt-br': 'Sinônimos de árvore',
    'hr-hr': 'Sinonimiziraj stablo',
    nb: 'Tresynonymisering',
  },
  treeDesynonymize: {
    comment: 'Audit Log Action Type',
    'en-us': 'Tree Desynonymize',
    'ru-ru': 'Дерево Десинонимизировать',
    'es-es': 'Árbol Dessinonimar',
    'fr-fr': 'Désynonymisation',
    'uk-ua': 'Десинонімізація дерева',
    'de-ch': 'Baum Desynonymisieren',
    'pt-br': 'Dessinonizar árvore',
    'hr-hr': 'Desinonimiziraj stablo',
    nb: 'Tre-desynonymisering',
  },
  treeBulkMove: {
    comment: 'Audit Log Action Type',
    'en-us': 'Tree Bulk Move',
    'de-ch': 'Baumtransport',
    'es-es': 'Traslado masivo de árboles',
    'fr-fr': "Déménagement en masse au sein de l'arbre",
    'ru-ru': 'Перевозка деревьев оптом',
    'uk-ua': 'Переміщення дерев навалом',
    'pt-br': 'Mudança em massa de árvores',
    'hr-hr': 'Premještanje skupnog drveća',
    nb: 'Bulk-flytting av tre',
  },
  tooLongErrorMessage: {
    'en-us':
      'Field value is too long. Max allowed length is {maxLength:number|formatted}',
    'ru-ru':
      'Значение поля слишком длинное. Максимально допустимая длина — {maxLength:number|formatted}',
    'es-es':
      'El valor del campo es demasiado largo. La longitud máxima permitida es {maxLength:number|formatted}.',
    'fr-fr':
      'La valeur du champ est trop longue. La longueur maximale autorisée est {maxLength:number|formatted}',
    'uk-ua':
      'Значення поля занадто довге. Максимально допустима довжина — {maxLength:number|formatted}',
    'de-ch':
      'Der Feldwert ist zu lang. Die maximal zulässige Länge beträgt {maxLength:number|formatted}.',
    'pt-br':
      'O valor do campo é muito longo. O comprimento máximo permitido é {maxLength:number|formatted}',
    'hr-hr':
      'Vrijednost polja je preduga. Maksimalna dopuštena duljina je {maxLength:number|formatted}',
    nb: 'Feltverdien er for lang. Maksimalt tillatt lengde er {maxLength:number|formatted}',
  },
  future: {
    'en-us': 'in the future',
    'de-ch': 'in der Zukunft',
    'es-es': 'en el futuro',
    'fr-fr': "à l'avenir",
    'ru-ru': 'в будущем',
    'uk-ua': 'у майбутньому',
    'pt-br': 'no futuro',
    'hr-hr': 'u budućnosti',
    nb: 'i fremtiden',
  },
  past: {
    'en-us': 'in the past',
    'de-ch': 'in der Vergangenheit',
    'es-es': 'en el pasado',
    'fr-fr': 'dans le passé',
    'ru-ru': 'в прошлом',
    'uk-ua': 'у минулому',
    'pt-br': 'no passado',
    'hr-hr': 'u prošlosti',
    nb: 'i fortiden',
  },
  days: {
    'en-us': 'Days',
    'es-es': 'Días',
    'fr-fr': 'Jours',
    'ru-ru': 'Дни',
    'uk-ua': 'Дні',
    'de-ch': 'Tage',
    'pt-br': 'Dias',
    'hr-hr': 'Dani',
    nb: 'Dager',
  },
  weeks: {
    'en-us': 'Weeks',
    'de-ch': 'Wochen',
    'es-es': 'Semanas',
    'fr-fr': 'Semaines',
    'ru-ru': 'Недели',
    'uk-ua': 'Тижні',
    'pt-br': 'Semanas',
    'hr-hr': 'Tjedni',
    nb: 'Uker',
  },
  months: {
    'en-us': 'Months',
    'de-ch': 'Monate',
    'es-es': 'Meses',
    'fr-fr': 'Mois',
    'ru-ru': 'Месяцы',
    'uk-ua': 'Місяці',
    'pt-br': 'Meses',
    'hr-hr': 'Mjeseci',
    nb: 'Måneder',
  },
  years: {
    'en-us': 'Years',
    'de-ch': 'Jahre',
    'es-es': 'Años',
    'fr-fr': 'Années',
    'ru-ru': 'Годы',
    'uk-ua': 'Роки',
    'pt-br': 'Anos',
    'hr-hr': 'Godine',
    nb: 'År',
  },
  year: {
    'en-us': 'Year',
    'de-ch': 'Jahr',
    'es-es': 'Año',
    'fr-fr': 'Année',
    'ru-ru': 'Год',
    'uk-ua': 'Рік',
    'pt-br': 'Ano',
    'hr-hr': 'Godina',
    nb: 'År',
  },
  relativeDate: {
    comment: `
      Used in query builder lines, will be shown as a number followed by a
      period of time (ie: day, month or week) then a direction (past or future)
    `,
    'en-us':
      '<count>{size:number}</count> <length>{type:string}</length> <direction>{direction:string}</direction>',
    'de-ch':
      '<count>{size:number}</count> <length>{type:string}</length> <direction>{direction:string}</direction>',
    'es-es':
      '<count>{size:number}</count> <length>{type:string}</length> <direction>{direction:string}</direction>',
    'fr-fr':
      '<count>{size:number}</count> <length>{type:string}</length> <direction>{direction:string}</direction>',
    'ru-ru':
      '<count>{size:number}</count> <length>{type:string}</length> <direction>{direction:string}</direction>',
    'uk-ua':
      '<count>{size:number}</count> <length>{type:string}</length> <direction>{direction:string}</direction>',
    'pt-br':
      '<count>{size:number}</count> <length>{type:string}</length> <direction>{direction:string}</direction>',
    'hr-hr':
      '<count>{size:number}</count> <length>{type:string}</length> <direction>{direction:string}</direction>',
    nb: '<count>{size:number}</count> <length>{type:string}</length> <direction>{direction:string}</direction>',
  },
  importHiddenFields: {
    'en-us': 'The following fields are hidden in the query you imported:',
    'es-es': 'Los siguientes campos están ocultos en la consulta que importó:',
    'fr-fr':
      'Les champs suivants sont masqués dans la requête que vous avez importée :',
    'ru-ru': 'В импортированном вами запросе скрыты следующие поля:',
    'uk-ua': 'У імпортованому запиті приховані такі поля:',
    'de-ch':
      'Die folgenden Felder sind in der importierten Abfrage ausgeblendet:',
    'pt-br': 'Os seguintes campos estão ocultos na consulta que você importou:',
    'hr-hr': 'Sljedeća polja su skrivena u upitu koji ste uvezli:',
    nb: 'Følgende felt er skjult i søket du importerte:',
  },
  importNoReadPermission: {
    'en-us':
      'The query you imported contains tables you do not have read access to:',
    'es-es':
      'La consulta que importaste contiene tablas a las que no tienes acceso de lectura:',
    'fr-fr':
      "La requête que vous avez importée contient des tables auxquelles vous n'avez pas d'accès en lecture :",
    'ru-ru':
      'В импортированном вами запросе содержатся таблицы, к которым у вас нет доступа на чтение:',
    'uk-ua':
      'Імпортований вами запит містить таблиці, до яких у вас немає прав на читання:',
    'de-ch':
      'Die importierte Abfrage enthält Tabellen, für die Sie keine Leseberechtigung haben:',
    'pt-br':
      'A consulta que você importou contém tabelas às quais você não tem acesso de leitura:',
    'hr-hr':
      'Upit koji ste uvezli sadrži tablice za koje nemate pristup za čitanje:',
    nb: 'Søket du importerte inneholder tabeller du ikke har lesetilgang til:',
  },
  noReadPermission: {
    'en-us': 'No read permission',
    'es-es': 'Sin permiso de lectura',
    'fr-fr': 'Autorisation de lecture refusée',
    'ru-ru': 'Разрешение на чтение отсутствует.',
    'uk-ua': 'Без дозволу на читання',
    'de-ch': 'Keine Leseberechtigung',
    'pt-br': 'Sem permissão de leitura',
    'hr-hr': 'Nema dopuštenja za čitanje',
    nb: 'Ingen lesetillatelse',
  },
  switchToRelative: {
    'en-us': 'Switch to relative',
    'de-ch': 'Wechseln Sie zu relativ',
    'es-es': 'Cambiar a relativo',
    'fr-fr': 'Passer au relatif',
    'ru-ru': 'Переключиться на относительное',
    'uk-ua': 'Перейти до відносного',
    'pt-br': 'Mudar para relativo',
    'hr-hr': 'Prebaci na relativno',
    nb: 'Bytt til relativ',
  },
  switchToAbsolute: {
    'en-us': 'Switch to absolute',
    'de-ch': 'Auf absolut umschalten',
    'es-es': 'Cambiar a absoluto',
    'fr-fr': "Passez à l'absolu",
    'ru-ru': 'Переключиться на абсолютный',
    'uk-ua': 'Перейти до абсолютного',
    'pt-br': 'Mudar para absoluto',
    'hr-hr': 'Prebaci na apsolutno',
    nb: 'Bytt til absolutt',
  },
  scrollToEditor: {
    'en-us': 'Scroll to editor',
    'de-ch': 'Zum Editor scrollen',
    'es-es': 'Desplácese hasta el editor',
    'uk-ua': 'Прокрутіть до редактора',
    'fr-fr': "Défilez vers l'éditeur",
    'ru-ru': 'Прокрутите вниз до редактора',
    'pt-br': 'Vá até o editor',
    'hr-hr': 'Pomakni se do uređivača',
    nb: 'Bla til editor',
  },
  viewRecords: {
    'en-us': 'View records',
    'de-ch': 'Datensätze anzeigen',
    'es-es': 'Ver registros',
    'fr-fr': 'Consulter les enregistrements',
    'ru-ru': 'Просмотреть записи',
    'uk-ua': 'Переглянути записи',
    'pt-br': 'Ver registros',
    'hr-hr': 'Prikaži zapise',
    nb: 'Vis poster',
  },
  chooseFormatter: {
    'en-us': 'Choose formatter',
    'de-ch': 'Formatierer auswählen',
    'es-es': 'Seleccione el formateador',
    'fr-fr': 'Choisir le formateur',
    'ru-ru': 'Выберите форматтер',
    'uk-ua': 'Виберіть форматувальник',
    'pt-br': 'Escolha o formatador',
    'hr-hr': 'Odaberite formater',
    nb: 'Velg formatering',
  },
  range: {
    'en-us': 'Range',
    'de-ch': 'Reichweite',
    'es-es': 'Rango',
    'fr-fr': 'Gamme',
    'pt-br': 'Faixa',
    'ru-ru': 'Диапазон',
    'uk-ua': 'Діапазон',
    'hr-hr': 'Raspon',
    nb: 'Spekter',
  },
  strict: {
    'en-us': 'Strict',
    'de-ch': 'Strikt',
    'es-es': 'Estricto',
    'fr-fr': 'Strict',
    'pt-br': 'Estrito',
    'ru-ru': 'Строгий',
    'uk-ua': 'Суворий',
    'hr-hr': 'Strogo',
    nb: 'Streng',
  },
  nonStrict: {
    'en-us': 'Non strict',
    'de-ch': 'Nicht streng',
    'es-es': 'No estricto',
    'fr-fr': 'Non strict',
    'pt-br': 'Não estrito',
    'ru-ru': 'Нестрогий',
    'uk-ua': 'Не суворий',
    'hr-hr': 'Nije strogo',
    nb: 'Ikke streng',
  },
  primaryCatalogNumberInheritance: {
    'en-us': '{collectionObjectTableName: string}',
    'de-ch': '{collectionObjectTableName: string}',
    'es-es': '{collectionObjectTableName: string}',
    'fr-fr': '{collectionObjectTableName:chaîne}',
    'pt-br': '{collectionObjectTableName: string}',
    'ru-ru': '{collectionObjectTableName: string}',
    'uk-ua': '{collectionObjectTableName: рядок}',
    'hr-hr': '{collectionObjectTableName: string}',
    nb: '{samlingObjektTabellNavn: streng}',
  },
  parentCatalogNumberInheritance: {
    'en-us': '{componentTableName: string}',
    'de-ch': '{componentTableName: string}',
    'es-es': '{componentTableName: string}',
    'fr-fr': '{componentTableName:chaîne}',
    'pt-br': '{componentTableName: string}',
    'ru-ru': '{componentTableName: string}',
    'uk-ua': '{componentTableName: рядок}',
    'hr-hr': '{nazivkomponentneTableice: niz}',
    nb: '{komponentTabellnavn: streng}',
  },
  uniqueCatalogNumberAcrossComponentAndCoTitle: {
    'en-us':
      '{componentTableName: string} & {collectionObjectTableName: string}',
    'de-ch':
      '{componentTableName: string} & {collectionObjectTableName: string}',
    'es-es':
      '{componentTableName: string} y {collectionObjectTableName: string}',
    'fr-fr':
      '{componentTableName:chaîne} et {collectionObjectTableName:chaîne}',
    'pt-br':
      '{componentTableName: string} & {collectionObjectTableName: string}',
    'ru-ru':
      '{componentTableName: string} & {collectionObjectTableName: string}',
    'uk-ua':
      '{componentTableName: string} & {collectionObjectTableName: string}',
    'hr-hr':
      '{componentTableName: string} & {collectionObjectTableName: string}',
    nb: '{komponenttabellnavn: streng} og {samlingObjekttabellnavn: streng}',
  },
  formatInputAs: {
    comment: `
      Used to indicate a text field will be formatted with a specific format. If
      a format can be identified/named in more than one way, names can be
      displayed in a comma-separated format

      Example: Format As: Ichthyology Example: Format As: Rock, Mineral
    `,
    'en-us': 'Format As: {commaSeparatedFormats:string}',
    'de-ch': 'Format als: {commaSeparatedFormats:string}',
    'es-es': 'Formatear como: {commaSeparatedFormats:string}',
    'fr-fr': 'Formater comme : {commaSeparatedFormats:string}',
    'pt-br': 'Formatar como: {commaSeparatedFormats:string}',
    'ru-ru': 'Формат: {commaSeparatedFormats:string}',
    'uk-ua': 'Форматувати як: {commaSeparatedFormats:string}',
    'hr-hr': 'Format kao: {commaSeparatedFormats:string}',
    nb: 'Formater som: {commaSeparatedFormats:string}',
  },
  unsavedChangesInQuery: {
    'en-us': 'Query has unsaved changes',
    'de-ch': 'Die Abfrage enthält ungespeicherte Änderungen',
    'es-es': 'La consulta tiene cambios sin guardar.',
    'fr-fr': 'La requête contient des modifications non enregistrées',
    'pt-br': 'A consulta contém alterações não salvas.',
    'ru-ru': 'В запросе содержатся несохраненные изменения.',
    'uk-ua': 'Запит містить незбережені зміни',
    'hr-hr': 'Upit ima nespremljene promjene',
    nb: 'Søket har ulagrede endringer',
  },
  unsavedChangesInQueryDescription: {
    'en-us': 'Please save the query before running Batch Edit',
    'de-ch':
      'Bitte speichern Sie die Abfrage, bevor Sie die Stapelbearbeitung ausführen.',
    'es-es': 'Guarde la consulta antes de ejecutar la edición por lotes.',
    'fr-fr':
      "Veuillez enregistrer la requête avant d'exécuter l'édition par lots",
    'pt-br': 'Salve a consulta antes de executar a edição em lote.',
    'ru-ru':
      'Пожалуйста, сохраните запрос перед запуском пакетного редактирования.',
    'uk-ua': 'Будь ласка, збережіть запит перед запуском пакетного редагування',
    'hr-hr': 'Spremite upit prije pokretanja skupnog uređivanja',
    nb: 'Lagre søket før du kjører batchredigering',
  },
  saveQueryCopy: { 'en-us': 'Save a Copy' },
  saveQueryCopyForBatchEdit: {
    'en-us':
      'You can save a personal copy of this query to keep your changes and use it for Batch Edit.',
  },
  discardTemporarySort: {
    'en-us': 'Use Original Sort',
  },
  discardTemporarySortDescription: {
    'en-us':
      'Discard the temporary sorting and rerun the query before starting Batch Edit.',
    'de-ch':
      'Verwerfen Sie die vorübergehende Sortierung und führen Sie die Abfrage erneut aus, bevor Sie die Stapelbearbeitung starten.',
    'es-es':
      'Descarta el orden temporal y vuelve a ejecutar la consulta antes de iniciar la edición por lotes.',
    'fr-fr':
      'Annulez le tri temporaire et relancez la requête avant de lancer la modification par lots.',
    'hr-hr':
      'Odbacite privremeno sortiranje i ponovno pokrenite upit prije skupnog uređivanja.',
    nb: 'Forkast den midlertidige sorteringen og kjør søket på nytt før du starter batchredigering.',
    'pt-br':
      'Descarte a ordenação temporária e execute a consulta novamente antes de iniciar a edição em lote.',
    'ru-ru':
      'Отмените временную сортировку и снова выполните запрос перед запуском пакетного редактирования.',
    'uk-ua':
      'Скасуйте тимчасове сортування й повторно виконайте запит перед початком пакетного редагування.',
  },
  noPreparationsToReturn: {
    'en-us': 'There are no unresolved items to return',
    'ru-ru': 'Нет нерешенных вопросов, требующих возврата.',
    'es-es': 'No hay asuntos pendientes de devolución.',
    'fr-fr': "Il n'y a aucun élément non résolu à retourner",
    'uk-ua': 'Немає невирішених товарів для повернення',
    'de-ch':
      'Es gibt keine ungelösten Elemente, die zurückgegeben werden müssen',
    'pt-br': 'Não há itens pendentes para devolver.',
    'hr-hr': 'Nema neriješenih artikala za povrat',
    nb: 'Det finnes ingen uavklarte elementer å returnere',
  },
  itemsReturned: {
    'en-us': 'Items have been returned',
    'ru-ru': 'Товары были возвращены.',
    'es-es': 'Los artículos han sido devueltos.',
    'fr-fr': 'Les articles ont été retournés',
    'uk-ua': 'Товари повернуто',
    'de-ch': 'Artikel wurden zurückgegeben',
    'pt-br': 'Os itens foram devolvidos.',
    'hr-hr': 'Stavke su vraćene',
    nb: 'Elementene har blitt returnert',
  },
} as const);
