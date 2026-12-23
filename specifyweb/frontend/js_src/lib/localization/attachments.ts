/**
 * Localization strings used for displaying Attachments
 *
 * @module
 */

import { createDictionary } from './utils';

// Refer to "Guidelines for Programmers" in ./README.md before editing this file

export const attachmentsText = createDictionary({
  attachments: {
    'en-us': 'Attachments',
    'ru-ru': 'Вложения',
    'es-es': 'Archivos adjuntos',
    'fr-fr': 'Pièces jointes',
    'uk-ua': 'Вкладення',
    'de-ch': 'Anhänge',
    'pt-br': 'Anexos',
    'hr-hr': 'Prilozi',
    nb: 'Vedlegg',
  },
  scale: {
    'en-us': 'Scale',
    'ru-ru': 'Шкала',
    'es-es': 'Escala',
    'fr-fr': 'Échelle',
    'uk-ua': 'Масштаб',
    'de-ch': 'Massstab',
    'pt-br': 'Escala',
    'hr-hr': 'Skala',
    nb: 'Skala',
  },
  attachmentServerUnavailable: {
    'en-us': 'Attachment server unavailable',
    'ru-ru': 'Сервер вложений недоступен',
    'es-es': 'Servidor de archivos adjuntos no disponible',
    'fr-fr': 'Serveur de pièces jointes indisponible',
    'uk-ua': 'Сервер вкладень недоступний',
    'de-ch': 'Attachment-Server nicht verfügbar',
    'pt-br': 'Servidor de anexos indisponível',
    'hr-hr': 'Poslužitelj priloga nije dostupan',
    nb: 'Vedleggsserveren utilgjengelig',
  },
  addExternalResource: {
    'en-us': 'Link Media',
    'ru-ru': 'Привязать медиафайл',
    'es-es': 'Vincular contenido multimedia',
    'fr-fr': 'Lier un média',
    'uk-ua': 'Прив’язати медіафайл',
    'de-ch': 'Medien verknüpfen',
    'pt-br': 'Vincular mídia',
    'hr-hr': 'Poveži medij',
    nb: 'Koble til mediefil',
  },
  editMediaUrl: {
    'en-us': 'Edit Media URL',
    'ru-ru': 'Изменить URL-адрес медиафайла',
    'es-es': 'Editar URL del contenido multimedia',
    'fr-fr': 'Modifier l’URL du média',
    'uk-ua': 'Змінити URL-адресу медіафайлу',
    'de-ch': 'Medien-URL bearbeiten',
    'pt-br': 'Editar URL da mídia',
    'hr-hr': 'Uredi URL medija',
    nb: 'Rediger nettadresse til mediefil',
  },
  linkedMedia: {
    'en-us': 'Linked Media',
    'ru-ru': 'Связанный медиафайл',
    'es-es': 'Contenido multimedia vinculado',
    'fr-fr': 'Média lié',
    'uk-ua': 'Пов’язаний медіафайл',
    'de-ch': 'Verknüpfte Medien',
    'pt-br': 'Mídia vinculada',
    'hr-hr': 'Povezani medij',
    nb: 'Tilknyttet mediefil',
  },
  externalResourceUrl: {
    'en-us': 'Media URL',
    'ru-ru': 'URL-адрес медиафайла',
    'es-es': 'URL del contenido multimedia',
    'fr-fr': 'URL du média',
    'uk-ua': 'URL-адреса медіафайлу',
    'de-ch': 'Medien-URL',
    'pt-br': 'URL da mídia',
    'hr-hr': 'URL medija',
    nb: 'Nettadresse til mediefil',
  },
  mediaUrlDescription: {
    'en-us':
      'Enter a URL to link to externally hosted media, such as an image, audio recording, video, or 3D model.',
    'ru-ru':
      'Укажите ссылку на изображение, аудиозапись, видео или 3D-модель на другом сайте.',
    'es-es':
      'Introduce el enlace a una imagen, grabación de audio, vídeo o modelo 3D de otro sitio.',
    'fr-fr':
      'Indiquez le lien vers une image, un enregistrement audio, une vidéo ou un modèle 3D hébergé sur un autre site.',
    'uk-ua':
      'Вкажіть посилання на зображення, аудіозапис, відео або 3D-модель на іншому сайті.',
    'de-ch':
      'Verlinken Sie ein extern gespeichertes Bild, eine Tonaufnahme, ein Video oder ein 3D-Modell.',
    'pt-br':
      'Insira o link de uma imagem, gravação de áudio, vídeo ou modelo 3D hospedado em outro site.',
    'hr-hr':
      'Unesite poveznicu na sliku, zvučnu snimku, videozapis ili 3D model s drugog web-mjesta.',
    nb: 'Lenk til et bilde, et lydopptak, en video eller en 3D-modell på et annet nettsted.',
  },
  invalidExternalResourceUrl: {
    'en-us': 'Enter a valid HTTP or HTTPS media URL.',
    'ru-ru': 'Укажите действительный HTTP- или HTTPS-адрес медиафайла.',
    'es-es':
      'Introduce una URL HTTP o HTTPS válida para el contenido multimedia.',
    'fr-fr': 'Saisissez une URL HTTP ou HTTPS valide pour le média.',
    'uk-ua': 'Введіть дійсну HTTP- або HTTPS-адресу медіафайлу.',
    'de-ch': 'Geben Sie eine gültige Medien-URL mit HTTP oder HTTPS ein.',
    'pt-br': 'Insira uma URL HTTP ou HTTPS válida para a mídia.',
    'hr-hr': 'Unesite valjani HTTP ili HTTPS URL medija.',
    nb: 'Skriv inn en gyldig HTTP- eller HTTPS-adresse til mediefilen.',
  },
  externalResourceUrlTooLong: {
    'en-us': 'Media URL must be 1,024 characters or fewer.',
    'ru-ru': 'URL-адрес медиафайла не может содержать более 1024 символов.',
    'es-es':
      'La URL del contenido multimedia debe tener 1024 caracteres como máximo.',
    'fr-fr': 'L’URL du média ne doit pas dépasser 1 024 caractères.',
    'uk-ua': 'URL-адреса медіафайлу має містити не більше 1024 символів.',
    'de-ch': 'Die Medien-URL darf höchstens 1024 Zeichen enthalten.',
    'pt-br': 'A URL da mídia deve ter no máximo 1.024 caracteres.',
    'hr-hr': 'URL medija može imati najviše 1024 znaka.',
    nb: 'Nettadressen til mediefilen kan ha høyst 1024 tegn.',
  },
  attachmentSourceConflict: {
    'en-us': 'An attachment cannot have both a media URL and a managed file.',
    'ru-ru':
      'Вложение не может одновременно содержать ссылку на медиафайл и файл на сервере вложений.',
    'es-es':
      'Un adjunto no puede tener a la vez una URL de contenido multimedia y un archivo gestionado.',
    'fr-fr':
      'Une pièce jointe ne peut pas contenir à la fois une URL de média et un fichier géré par Specify.',
    'uk-ua':
      'Вкладення не може одночасно містити посилання на медіафайл і файл на сервері вкладень.',
    'de-ch':
      'Ein Anhang kann nicht gleichzeitig eine Medien-URL und eine verwaltete Datei enthalten.',
    'pt-br':
      'Um anexo não pode ter uma URL de mídia e um arquivo gerenciado ao mesmo tempo.',
    'hr-hr':
      'Prilog ne može istodobno sadržavati URL medija i datoteku na poslužitelju priloga.',
    nb: 'Et vedlegg kan ikke ha både en nettadresse til en mediefil og en fil på vedleggsserveren.',
  },
  clearExternalUrlBeforeUpload: {
    'en-us': 'Clear the media URL before uploading a file.',
    'ru-ru': 'Перед загрузкой файла удалите ссылку на медиафайл.',
    'es-es': 'Borra la URL del contenido multimedia antes de subir un archivo.',
    'fr-fr': 'Effacez l’URL du média avant d’importer un fichier.',
    'uk-ua': 'Перед завантаженням файлу видаліть посилання на медіафайл.',
    'de-ch': 'Entfernen Sie die Medien-URL, bevor Sie eine Datei hochladen.',
    'pt-br': 'Apague a URL da mídia antes de enviar um arquivo.',
    'hr-hr': 'Izbrišite URL medija prije prijenosa datoteke.',
    nb: 'Fjern nettadressen til mediefilen før du laster opp en fil.',
  },
  openExternalResource: {
    'en-us': 'Open Media',
    'ru-ru': 'Открыть медиафайл',
    'es-es': 'Abrir contenido multimedia',
    'fr-fr': 'Ouvrir le média',
    'uk-ua': 'Відкрити медіафайл',
    'de-ch': 'Medien öffnen',
    'pt-br': 'Abrir mídia',
    'hr-hr': 'Otvori medij',
    nb: 'Åpne mediefil',
  },
  attachmentServerUnavailableDescription: {
    'en-us': 'Setup your attachment server',
    'es-es': 'Configura tu servidor de archivos adjuntos',
    'fr-fr': 'Configurez votre serveur de pièces jointes',
    'ru-ru': 'Настройте сервер вложений.',
    'uk-ua': 'Налаштуйте сервер вкладень',
    'de-ch': 'Richten Sie Ihren Attachment-Server ein',
    'pt-br': 'Configure seu servidor de anexos.',
    'hr-hr': 'Postavite svoj poslužitelj priloga',
    nb: 'Sett opp vedleggsserveren din',
  },
  orderBy: {
    'en-us': 'Order By',
    'ru-ru': 'Сортировать по',
    'es-es': 'Ordenar por',
    'fr-fr': 'Trier par',
    'uk-ua': 'Сортувати за',
    'de-ch': 'Sortiere nach',
    'pt-br': 'Ordem por',
    'hr-hr': 'Poredaj po',
    nb: 'Sorter etter',
  },
  uploadingInline: {
    'en-us': 'Uploading…',
    'ru-ru': 'Загрузка…',
    'es-es': 'Subiendo…',
    'fr-fr': 'Chargement en cours…',
    'uk-ua': 'Завантаження…',
    'de-ch': 'Am Hochladen…',
    'pt-br': 'Carregando…',
    'hr-hr': 'Prijenos…',
    nb: 'Laster opp…',
  },
  noAttachments: {
    'en-us': 'There are no attachments',
    'ru-ru': 'Вложения отсутствуют.',
    'es-es': 'No hay archivos adjuntos',
    'fr-fr': "Il n'y a pas de pièces jointes",
    'uk-ua': 'Немає вкладень',
    'de-ch': 'Es gibt keine Anhänge',
    'pt-br': 'Não há anexos.',
    'hr-hr': 'Nema privitaka',
    nb: 'Det finnes ingen vedlegg',
  },
  unableToFindRelatedRecord: {
    'en-us': 'Unable to find related record',
    'es-es': 'No se pudo encontrar un registro relacionado.',
    'fr-fr': "Impossible de trouver l'enregistrement correspondant",
    'ru-ru': 'Не удалось найти связанную запись.',
    'uk-ua': "Не вдалося знайти пов'язаний запис",
    'de-ch': 'Verknüpfter Datensatz kann nicht gefunden werden',
    'pt-br': 'Não foi possível encontrar o registro relacionado.',
    'hr-hr': 'Nije moguće pronaći povezani zapis',
    nb: 'Finner ikke posten',
  },
  unableToFindRelatedRecordDescription: {
    'en-us': 'Unable to find a record that this attachment is related to.',
    'es-es':
      'No se ha podido encontrar ningún registro relacionado con este archivo adjunto.',
    'fr-fr':
      'Impossible de trouver un enregistrement auquel cette pièce jointe se rapporte.',
    'ru-ru': 'Не удалось найти запись, к которой относится это вложение.',
    'uk-ua': 'Не вдалося знайти запис, до якого пов’язаний цей вкладений файл.',
    'de-ch':
      'Es konnte kein Datensatz gefunden werden, auf den sich dieser Anhang bezieht.',
    'pt-br':
      'Não foi possível encontrar nenhum registro ao qual este anexo esteja relacionado.',
    'hr-hr': 'Nije moguće pronaći zapis na koji se odnosi ovaj privitak.',
    nb: 'Finner ikke en posten som dette vedlegget er relatert til.',
  },
  showForm: {
    'en-us': 'Show Form',
    'es-es': 'Mostrar formulario',
    'fr-fr': 'Afficher le formulaire',
    'ru-ru': 'Показать форму',
    'uk-ua': 'Показати форму',
    'de-ch': 'Formular anzeigen',
    'pt-br': 'Mostrar formulário',
    'hr-hr': 'Prikaži obrazac',
    nb: 'Vis skjema',
  },
  multipleFilesSelected: {
    'en-us': 'Multiple files selected',
    'de-ch': 'Mehrere Dateien ausgewählt',
    'es-es': 'Se han seleccionado varios archivos.',
    'fr-fr': 'Plusieurs fichiers sélectionnés',
    'ru-ru': 'Выбрано несколько файлов',
    'uk-ua': 'Вибрано кілька файлів',
    'pt-br': 'Vários arquivos selecionados',
    'hr-hr': 'Odabrano je više datoteka',
    nb: 'Flere filer valgt',
  },
  fileSize: {
    'en-us': 'File Size',
    'de-ch': 'Dateigröße',
    'es-es': 'Tamaño del archivo',
    'fr-fr': 'Taille du fichier',
    'ru-ru': 'Размер файла',
    'uk-ua': 'Розмір файлу',
    'pt-br': 'Tamanho do arquivo',
    'hr-hr': 'Veličina datoteke',
    nb: 'Filstørrelse',
  },
  deleted: {
    'en-us': 'Deleted',
    'de-ch': 'Gelöscht',
    'es-es': 'Eliminado',
    'fr-fr': 'Supprimé',
    'ru-ru': 'Удалено',
    'uk-ua': 'Видалено',
    'pt-br': 'Excluído',
    'hr-hr': 'Izbrisano',
    nb: 'Slettet',
  },
  noFile: {
    'en-us': 'No File',
    'de-ch': 'Keine Datei',
    'es-es': 'No hay archivo',
    'fr-fr': 'Aucun fichier',
    'uk-ua': 'Немає файлу',
    'ru-ru': 'Нет файла',
    'pt-br': 'Nenhum arquivo',
    'hr-hr': 'Nema datoteke',
    nb: 'Ingen fil',
  },
  pleaseReselectAllFiles: {
    'en-us': 'Please reselect all files before uploading.',
    'de-ch': 'Bitte wählen Sie alle Dateien vor dem Hochladen erneut aus.',
    'es-es':
      'Por favor, vuelva a seleccionar todos los archivos antes de subirlos.',
    'fr-fr':
      'Veuillez resélectionner tous les fichiers avant de les télécharger.',
    'ru-ru': 'Пожалуйста, выберите все файлы заново перед загрузкой.',
    'uk-ua': 'Будь ласка, виберіть усі файли ще раз перед завантаженням.',
    'pt-br':
      'Por favor, selecione todos os arquivos novamente antes de fazer o upload.',
    'hr-hr': 'Molimo vas da ponovno odaberete sve datoteke prije prijenosa.',
    nb: 'Vennligst velg alle filene på nytt før opplasting.',
  },
  incorrectFormatter: {
    'en-us': 'Incorrectly Formatted',
    'de-ch': 'Falsch formatiert',
    'es-es': 'Formato incorrecto',
    'fr-fr': 'Format incorrect',
    'ru-ru': 'Неправильно отформатировано',
    'uk-ua': 'Неправильно відформатовано',
    'pt-br': 'Formatação incorreta',
    'hr-hr': 'Neispravno formatirano',
    nb: 'Feil formatert',
  },
  alreadyUploaded: {
    'en-us': 'Already Uploaded',
    'de-ch': 'Bereits hochgeladen',
    'es-es': 'Ya subido',
    'fr-fr': 'Déjà téléchargé',
    'ru-ru': 'Уже загружено',
    'uk-ua': 'Вже завантажено',
    'pt-br': 'Já foi carregado',
    'hr-hr': 'Već preneseno',
    nb: 'Allerede lastet opp',
  },
  skipped: {
    'en-us': 'Skipped',
    'de-ch': 'Übersprungen',
    'es-es': 'Saltado',
    'fr-fr': 'Omis',
    'ru-ru': 'Пропущено',
    'uk-ua': 'Пропущено',
    'pt-br': 'Ignorado',
    'hr-hr': 'Preskočeno',
    nb: 'Hoppet over',
  },
  cancelled: {
    'en-us': 'Cancelled',
    'de-ch': 'Abgesagt',
    'es-es': 'Cancelado',
    'fr-fr': 'Annulé',
    'ru-ru': 'Отменено',
    'uk-ua': 'Скасовано',
    'pt-br': 'Cancelado',
    'hr-hr': 'Otkazano',
    nb: 'Kanselert',
  },
  frontEndInterruption: {
    'en-us': '{action:string} was in progress when interruption occurred',
    'de-ch': '{action:string} war im Gange, als es zu einer Unterbrechung kam.',
    'es-es': '{action:string} estaba en curso cuando ocurrió la interrupción.',
    'fr-fr':
      "{action:string} était en cours lorsqu'une interruption s'est produite",
    'ru-ru': '{action:string} выполнялся, когда произошло прерывание.',
    'uk-ua': '{action:string} відбувався, коли сталося переривання',
    'pt-br':
      '{action:string} estava em andamento quando ocorreu a interrupção.',
    'hr-hr': '{action:string} je bio u tijeku kada je došlo do prekida',
    nb: '{action:string} var i gang da avbruddet oppsto',
  },
  matchError: {
    'en-us': 'Match Error',
    'de-ch': 'Übereinstimmungsfehler',
    'es-es': 'Error de coincidencia',
    'fr-fr': 'Erreur de correspondance',
    'ru-ru': 'Ошибка совпадения',
    'uk-ua': 'Помилка збігу',
    'pt-br': 'Erro de correspondência',
    'hr-hr': 'Pogreška podudaranja',
    nb: 'Samsvarsfeil',
  },
  errorReadingFile: {
    'en-us': 'Error reading file',
    'es-es': 'Error al leer el archivo',
    'fr-fr': 'Erreur de lecture du fichier',
    'ru-ru': 'Ошибка при чтении файла',
    'de-ch': 'Fehler beim Lesen der Datei',
    'uk-ua': 'Помилка читання файлу',
    'pt-br': 'Erro ao ler o arquivo',
    'hr-hr': 'Greška pri čitanju datoteke',
    nb: 'Feil ved lesing av fil',
  },
  unhandledFatalResourceError: {
    'en-us': 'Unhandled fatal resource error:',
    'de-ch': 'Unbehandelter schwerwiegender Ressourcenfehler:',
    'es-es': 'Error fatal de recursos no controlado:',
    'fr-fr': 'Erreur fatale de ressource non gérée :',
    'ru-ru': 'Необработанная фатальная ошибка доступа к ресурсам:',
    'uk-ua': 'Необроблена фатальна помилка ресурсу:',
    'pt-br': 'Erro fatal de recurso não tratado:',
    'hr-hr': 'Neobrađena fatalna pogreška resursa:',
    nb: 'Uhåndtert fatal ressursfeil:',
  },
  attachmentImportDatasets: {
    'en-us': 'Attachment Import Data Sets',
    'de-ch': 'Anhänge-Importdatensätze',
    'es-es': 'Conjuntos de datos de importación de archivos adjuntos',
    'fr-fr': 'Jeux de données pour l’importation de pièces jointes',
    'ru-ru': 'Наборы данных для импорта вложений',
    'uk-ua': 'Набори даних імпорту вкладень',
    'pt-br': 'Conjuntos de dados de importação de anexos',
    'hr-hr': 'Skupovi podataka za uvoz priloga',
    nb: 'Datasett for import av vedlegg',
  },
  newAttachmentDataset: {
    'en-us': 'New Attachment Data Set {date: string}',
    'de-ch': 'Neuer Anhangsdatensatz {date: string}',
    'es-es': 'Nuevo conjunto de datos adjuntos {fecha: cadena}',
    'fr-fr': 'Nouveau jeu de données de pièces jointes {date:string}',
    'ru-ru': 'Новый набор данных вложения {дата: строка}',
    'uk-ua': 'Новий набір даних вкладень {date: string}',
    'pt-br': 'Novo conjunto de dados de anexos {date: string}',
    'hr-hr': 'Novi skup podataka za priloge {date: string}',
    nb: 'Nytt vedleggsdatasett {date: string}',
  },
  newAttachmentDatasetBase: {
    'en-us': 'New Attachment Data Set',
    'de-ch': 'Neuer Anhangsdatensatz',
    'es-es': 'Nuevo conjunto de datos adjuntos',
    'uk-ua': 'Новий набір даних вкладень',
    'fr-fr': 'Nouvel ensemble de données de pièces jointes',
    'ru-ru': 'Новый набор данных вложений',
    'pt-br': 'Novo conjunto de dados de anexos',
    'hr-hr': 'Novi skup podataka za priloge',
    nb: 'Nytt vedleggsdatasett',
  },
  uploadInterrupted: {
    'en-us': 'Upload Interrupted',
    'de-ch': 'Upload unterbrochen',
    'es-es': 'Carga interrumpida',
    'fr-fr': 'Téléchargement interrompu',
    'ru-ru': 'Загрузка прервана',
    'uk-ua': 'Завантаження перервано',
    'pt-br': 'Upload interrompido',
    'hr-hr': 'Prijenos prekinut',
    nb: 'Opplasting avbrutt',
  },
  uploadInterruptedDescription: {
    'en-us':
      'The upload was in progress when an interruption occurred. Some files may have been uploaded.',
    'de-ch':
      'Der Upload war im Gange, als es zu einer Unterbrechung kam. Möglicherweise wurden einige Dateien bereits hochgeladen.',
    'es-es':
      'La carga estaba en curso cuando se produjo una interrupción. Es posible que algunos archivos se hayan cargado.',
    'fr-fr':
      "Le chargement était en cours lorsqu'une interruption s'est produite. Certains fichiers ont peut-être été chargés.",
    'ru-ru':
      'Загрузка находилась в процессе, когда произошел сбой. Возможно, некоторые файлы уже были загружены.',
    'uk-ua':
      'Завантаження тривало, коли сталася перешкода. Можливо, деякі файли вже завантажено.',
    'pt-br':
      'O carregamento estava em andamento quando ocorreu uma interrupção. Alguns arquivos podem ter sido carregados.',
    'hr-hr':
      'Prijenos je bio u tijeku kada je došlo do prekida. Neke datoteke su možda prenesene.',
    nb: 'Opplastingen var i gang da det oppsto et avbrudd. Noen filer kan ha blitt lastet opp.',
  },
  rollbackInterrupted: {
    'en-us': 'Rollback Interrupted',
    'de-ch': 'Rollback unterbrochen',
    'es-es': 'Reversión interrumpida',
    'fr-fr': 'Restauration interrompue',
    'ru-ru': 'Откат прерван',
    'uk-ua': 'Відкат перервано',
    'pt-br': 'Reversão interrompida',
    'hr-hr': 'Povratak prekinut',
    nb: 'Tilbakestilling avbrutt',
  },
  rollbackInterruptedDescription: {
    'en-us':
      'The rollback was in progress when an interruption occurred. Some files may have been deleted',
    'de-ch':
      'Der Rollback war im Gange, als es zu einer Unterbrechung kam. Einige Dateien wurden möglicherweise gelöscht.',
    'fr-fr':
      "La restauration était en cours lorsqu'une interruption s'est produite. Certains fichiers ont pu être supprimés",
    'ru-ru':
      'В момент прерывания процесса отката выполнялся откат. Возможно, некоторые файлы были удалены.',
    'uk-ua':
      'Відкат тривав, коли сталася перешкода. Деякі файли могли бути видалені.',
    'es-es':
      'La reversión estaba en curso cuando se produjo una interrupción. Es posible que se hayan eliminado algunos archivos.',
    'pt-br':
      'O processo de reversão estava em andamento quando ocorreu uma interrupção. Alguns arquivos podem ter sido excluídos.',
    'hr-hr':
      'Vraćanje je bilo u tijeku kada je došlo do prekida. Neke datoteke su možda izbrisane.',
    nb: 'Tilbakestillingen pågikk da et avbrudd oppsto. Noen filer kan ha blitt slettet',
  },
  attachmentId: {
    'en-us': 'Attachment ID',
    'de-ch': 'Anhangs-ID',
    'es-es': 'ID del archivo adjunto',
    'fr-fr': 'ID de la pièce jointe',
    'ru-ru': 'Идентификатор вложения',
    'uk-ua': 'Ідентифікатор вкладення',
    'pt-br': 'ID do anexo',
    'hr-hr': 'ID privitka',
    nb: 'Vedleggs-ID',
  },
  choosePath: {
    'en-us': 'Choose Path',
    'de-ch': 'Wähle den Weg',
    'es-es': 'Elige un camino',
    'fr-fr': 'Choisir un chemin',
    'ru-ru': 'Выберите путь',
    'uk-ua': 'Виберіть шлях',
    'pt-br': 'Escolha o caminho',
    'hr-hr': 'Odaberite put',
    nb: 'Velg sti',
  },
  beginAttachmentUpload: {
    'en-us': 'Begin Attachment Upload?',
    'de-ch': 'Anhang hochladen?',
    'es-es': '¿Iniciar la carga del archivo adjunto?',
    'fr-fr': 'Commencer le téléchargement de la pièce jointe ?',
    'ru-ru': 'Начать загрузку вложения?',
    'uk-ua': 'Розпочати завантаження вкладень?',
    'pt-br': 'Iniciar o envio do anexo?',
    'hr-hr': 'Započeti prijenos priloga?',
    nb: 'Starte opplasting av vedlegg?',
  },
  beginUploadDescription: {
    'en-us':
      'Uploading the attachments will make attachments in the asset server and in the Specify database',
    'de-ch':
      'Durch das Hochladen der Anhänge werden diese auf dem Asset-Server und in der Specify-Datenbank erstellt.',
    'es-es':
      'Al cargar los archivos adjuntos, estos se guardarán en el servidor de activos y en la base de datos de Specify.',
    'fr-fr':
      'Le chargement des pièces jointes les ajoutera au serveur de ressources et à la base de données Specify',
    'ru-ru':
      'Загрузка вложений создаст их на сервере активов и в базе данных Specify.',
    'uk-ua':
      'Завантаження вкладень призведе до створення вкладень на сервері активів та в базі даних Specify.',
    'pt-br':
      'O envio dos anexos os criará no servidor de ativos e no banco de dados especificado.',
    'hr-hr':
      'Prijenosom privitaka stvorit će se privitci na poslužitelju imovine i u Navedite bazu podataka.',
    nb: 'Opplasting av vedlegg vil opprette vedlegg på ressursserveren og i Specify-databasen',
  },
  interrupted: {
    'en-us': 'Interrupted',
    'de-ch': 'Unterbrochen',
    'es-es': 'Interrumpido',
    'fr-fr': 'Interrompu',
    'ru-ru': 'Прерванный',
    'uk-ua': 'Перервано',
    'pt-br': 'Interrompido',
    'hr-hr': 'Prekinuto',
    nb: 'Avbrutt',
  },
  tryNow: {
    'en-us': 'Try Now',
    'de-ch': 'Jetzt ausprobieren',
    'es-es': 'Pruébalo ahora',
    'fr-fr': 'Essayez maintenant',
    'ru-ru': 'Попробуйте прямо сейчас',
    'uk-ua': 'Спробуйте зараз',
    'pt-br': 'Experimente agora',
    'hr-hr': 'Isprobajte sada',
    nb: 'Prøv nå',
  },
  interruptedTime: {
    'en-us': 'Interrupted. Retrying in {remainingTime:string}',
    'de-ch': 'Unterbrechung. Wiederholungsversuch in {remainingTime:string}',
    'es-es': 'Interrumpido. Reintentando en {remainingTime:string}',
    'fr-fr': 'Interrompu. Nouvelle tentative dans {remainingTime:string}',
    'ru-ru': 'Прервано. Повторная попытка в {remainingTime:string}',
    'uk-ua': 'Перервано. Повторна спроба через {remainingTime:string}',
    'pt-br': 'Interrompido. Tentando novamente em {remainingTime:string}',
    'hr-hr': 'Prekinuto. Ponovni pokušaj za {remainingTime:string}',
    nb: 'Avbrutt. Prøver på nytt i {remainingTime:string}',
  },
  rollbackDescription: {
    'en-us':
      'Rollback will delete the attachments from the Specify database and Asset Server',
    'de-ch':
      'Durch das Rollback werden die Anhänge aus der Specify-Datenbank und dem Asset-Server gelöscht.',
    'es-es':
      'La reversión eliminará los archivos adjuntos de la base de datos Specify y del servidor de activos.',
    'fr-fr':
      'La restauration supprimera les pièces jointes de la base de données Specify et du serveur de pièces jointes',
    'ru-ru':
      'Функция отката удалит вложения из базы данных Specify и сервера активов.',
    'uk-ua': 'Відкат видалить вкладення з бази даних Specify та Asset Server',
    'pt-br':
      'A reversão excluirá os anexos do banco de dados especificado e do servidor de ativos.',
    'hr-hr':
      'Vraćanje na prethodno stanje će izbrisati priloge iz Navedite bazu podataka i Poslužitelja imovine',
    nb: 'Tilbakestillingen vil slette vedleggene fra Specify-databasen og Vedleggserveren',
  },
  noMatch: {
    'en-us': 'No match',
    'de-ch': 'Kein Spiel',
    'es-es': 'No hay coincidencia',
    'fr-fr': 'Aucun match',
    'ru-ru': 'Нет совпадений',
    'uk-ua': 'Немає збігу',
    'pt-br': 'Nenhuma correspondência',
    'hr-hr': 'Nema podudaranja',
    nb: 'Ingen treff',
  },
  attachmentHaltLimit: {
    'en-us':
      'No attachments have been found in the first {halt:number} records.',
    'de-ch':
      'In den ersten {halt:number}-Datensätzen wurden keine Anhänge gefunden.',
    'es-es':
      'No se han encontrado archivos adjuntos en los primeros registros {halt:number}.',
    'fr-fr':
      "Aucune pièce jointe n'a été trouvée dans les premiers enregistrements {halt:number}.",
    'ru-ru': 'В первых записях {halt:number} вложений не обнаружено.',
    'uk-ua': 'У перших записах {halt:number} вкладень не знайдено.',
    'pt-br':
      'Nenhum anexo foi encontrado nos primeiros registros {halt:number}.',
    'hr-hr': 'U prvim zapisima {halt:number} nisu pronađeni prilozi.',
    nb: 'Ingen vedlegg er funnet i de første {halt:number}-postene.',
  },
  fetchNextAttachments: {
    'en-us': 'Look for more attachments',
    'de-ch': 'Suchen Sie nach weiteren Anhängen.',
    'es-es': 'Busque más archivos adjuntos',
    'fr-fr': "Recherchez d'autres pièces jointes",
    'ru-ru': 'Ищите другие вложения.',
    'uk-ua': 'Шукайте більше вкладень',
    'pt-br': 'Procure mais anexos',
    'hr-hr': 'Potražite više priloga',
    nb: 'Se etter flere vedlegg',
  },
  hideForm: {
    'en-us': 'Hide Form',
    'de-ch': 'Formular ausblenden',
    'es-es': 'Ocultar formulario',
    'fr-fr': 'Masquer le formulaire',
    'ru-ru': 'Скрыть форму',
    'uk-ua': 'Приховати форму',
    'pt-br': 'Ocultar formulário',
    'hr-hr': 'Sakrij obrazac',
    nb: 'Skjul skjema',
  },
  collapseFormByDefault: {
    'en-us': 'Collapse form by default',
    'de-ch': 'Formular standardmäßig einklappen',
    'es-es': 'Formulario colapsado por defecto',
    'fr-fr': 'Réduire le formulaire par défaut',
    'ru-ru': 'Форма по умолчанию сворачивается.',
    'uk-ua': 'Згорнути форму за замовчуванням',
    'pt-br': 'Recolher formulário por padrão',
    'hr-hr': 'Sažmi obrazac prema zadanim postavkama',
    nb: 'Skjul skjema som standard',
  },
  collapseFormByDefaultDescription: {
    'en-us':
      'Whether or not to collapse the attachment form by default when viewing existing attachments. If attachment controls are hidden, this setting has no effect.',
    'de-ch':
      'Ob das Anhangsformular standardmäßig eingeklappt werden soll oder nicht, wenn vorhandene Anhänge angezeigt werden.',
    'es-es':
      'Indica si se debe contraer o no el formulario de archivos adjuntos de forma predeterminada al visualizar archivos adjuntos existentes. Si los controles de archivos adjuntos están ocultos, esta configuración no tiene efecto.',
    'fr-fr':
      'Indique si le formulaire de pièces jointes doit être réduit par défaut lors de la consultation de pièces jointes existantes. Si les commandes de pièces jointes sont masquées, ce paramètre est sans effet.',
    'ru-ru':
      'Определяет, следует ли по умолчанию сворачивать форму добавления вложений при просмотре существующих вложений. Если элементы управления вложениями скрыты, этот параметр не оказывает никакого эффекта.',
    'uk-ua':
      'Чи слід згортати форму вкладень за замовчуванням під час перегляду існуючих вкладень. Якщо елементи керування вкладеннями приховані, цей параметр не має жодного ефекту.',
    'pt-br':
      'Define se o formulário de anexos deve ser recolhido por padrão ao visualizar anexos existentes. Se os controles de anexos estiverem ocultos, essa configuração não terá efeito.',
    'hr-hr':
      'Treba li se obrazac za prilog prema zadanim postavkama sažeti prilikom pregleda postojećih priloga. Ako su kontrole priloga skrivene, ova postavka nema učinka.',
    nb: 'Skal vedleggsskjemaet skjules som standard når eksisterende vedlegg vises? Hvis vedleggskontrollene er skjult, har denne innstillingen ingen effekt.',
  },
  showControls: {
    'en-us': 'Show attachment controls',
    'de-ch': 'Anhangssteuerungen anzeigen',
    'es-es': 'Mostrar controles adjuntos',
    'fr-fr': 'Afficher les commandes de pièce jointe',
    'ru-ru': 'Показать элементы управления вложениями',
    'uk-ua': 'Показати елементи керування вкладеннями',
    'pt-br': 'Mostrar controles de anexo',
    'hr-hr': 'Prikaži kontrole privitaka',
    nb: 'Vis vedleggskontroller',
  },
  showControlsDescription: {
    'en-us':
      'Show or hide the attachment zoom in, zoom out, reset, and hide/show form buttons when viewing an attachment.',
    'de-ch':
      'Zeigen oder verbergen Sie die Schaltflächen Vergrößern, Verkleinern, Zurücksetzen und Formular ein-/ausblenden im Anhangsbetrachter.',
    'es-es':
      'Mostrar u ocultar los botones de acercar, alejar, restablecer y ocultar/mostrar formulario del archivo adjunto al visualizarlo.',
    'fr-fr':
      "Afficher ou masquer les boutons de zoom avant, de zoom arrière, de réinitialisation et d'affichage/masquage du formulaire lors de la consultation d'une pièce jointe.",
    'ru-ru':
      'При просмотре вложения отображать или скрывать кнопки увеличения, уменьшения, сброса и скрытия/отображения формы.',
    'uk-ua':
      'Показати або приховати кнопки збільшення, зменшення, скидання та приховування/показу форми вкладення під час перегляду вкладення.',
    'pt-br':
      'Mostrar ou ocultar os botões de zoom (aumentar e diminuir), redefinir e ocultar/exibir formulário ao visualizar um anexo.',
    'hr-hr':
      'Gumbi za zumiranje, smanjivanje, resetiranje i skrivanje/prikazivanje obrasca pri pregledu privitka prikazuju ili skrivaju privitak.',
    nb: 'Vis eller skjul knappene for å zoome inn, zoome ut, tilbakestille og skjul/vis skjema for vedlegg når du viser et vedlegg.',
  },
  multipleMatches: {
    'en-us': 'Multiple matches',
    'de-ch': 'Mehrere Übereinstimmungen',
    'es-es': 'Múltiples coincidencias',
    'fr-fr': 'Plusieurs correspondances',
    'ru-ru': 'Несколько матчей',
    'uk-ua': 'Кілька збігів',
    'pt-br': 'Vários confrontos',
    'hr-hr': 'Višestruka podudaranja',
    nb: 'Flere treff',
  },
  multipleMatchesClick: {
    'en-us': 'Multiple Matches. Click To Disambiguate',
    'de-ch':
      'Mehrere Treffer. Klicken Sie hier, um die Begriffsbestimmungen aufzulösen.',
    'es-es': 'Múltiples coincidencias. Haga clic para aclarar.',
    'fr-fr': "Plusieurs correspondances. Cliquez pour lever l'ambiguïté",
    'ru-ru': 'Несколько совпадений. Нажмите, чтобы уточнить.',
    'uk-ua': 'Кілька збігів. Натисніть, щоб усунути неоднозначність.',
    'pt-br': 'Vários resultados. Clique para desambiguar.',
    'hr-hr': 'Višestruka podudaranja. Kliknite za razrješenje dvosmislenosti',
    nb: 'Flere treff. Klikk for å avklare',
  },
  totalFiles: {
    'en-us': 'Total files',
    'de-ch': 'Gesamtdateien',
    'es-es': 'Archivos totales',
    'fr-fr': 'Fichiers totaux',
    'ru-ru': 'Всего файлов',
    'uk-ua': 'Загальна кількість файлів',
    'pt-br': 'Total de arquivos',
    'hr-hr': 'Ukupno datoteka',
    nb: 'Totalt antall filer',
  },
  correctlyFormatted: {
    'en-us': 'Correctly Formatted',
    'de-ch': 'Korrekt formatiert',
    'es-es': 'Formato correcto',
    'fr-fr': 'Formaté correctement',
    'ru-ru': 'Правильно отформатировано',
    'uk-ua': 'Правильно відформатовано',
    'pt-br': 'Formatação correta',
    'hr-hr': 'Ispravno formatirano',
    nb: 'Riktig formatert',
  },
  stoppedByUser: {
    'en-us': 'Stopped By User',
    'de-ch': 'Vom Benutzer gestoppt',
    'es-es': 'Detenido por el usuario',
    'fr-fr': "Arrêté par l'utilisateur",
    'ru-ru': 'Остановлено пользователем',
    'uk-ua': 'Зупинено користувачем',
    'pt-br': 'Interrompido pelo usuário',
    'hr-hr': 'Zaustavio korisnik',
    nb: 'Stoppet av bruker',
  },
  importAttachments: {
    'en-us': 'Import Attachments',
    'de-ch': 'Anhänge importieren',
    'es-es': 'Importar archivos adjuntos',
    'fr-fr': 'Importer des pièces jointes',
    'ru-ru': 'Импорт вложений',
    'uk-ua': 'Імпорт вкладень',
    'pt-br': 'Importar anexos',
    'hr-hr': 'Uvoz privitaka',
    nb: 'Importer vedlegg',
  },
  onFile: {
    'en-us': 'On File',
    'de-ch': 'In der Akte',
    'es-es': 'Fichado',
    'ru-ru': 'В архиве',
    'uk-ua': 'У файлі',
    'fr-fr': 'Sur le fichier',
    'pt-br': 'Em arquivo',
    'hr-hr': 'U datoteci',
    nb: 'På fil',
  },
  duplicateFilesFound: {
    'en-us': 'Duplicate Files Found',
    'de-ch': 'Doppelte Dateien gefunden',
    'es-es': 'Se encontraron archivos duplicados',
    'fr-fr': 'Fichiers en double trouvés',
    'ru-ru': 'Обнаружены дубликаты файлов',
    'uk-ua': 'Знайдено дублікати файлів',
    'pt-br': 'Arquivos duplicados encontrados',
    'hr-hr': 'Pronađene duplikatne datoteke',
    nb: 'Duplikater funnet',
  },
  duplicateFilesDescription: {
    'en-us':
      'The following files are not selected because they already exist in this data set.',
    'es-es':
      'Los siguientes archivos no se seleccionan porque ya existen en este conjunto de datos.',
    'fr-fr':
      'Les fichiers suivants ne sont pas sélectionnés car ils existent déjà dans cet ensemble de données.',
    'ru-ru':
      'Следующие файлы не выбраны, поскольку они уже существуют в этом наборе данных.',
    'de-ch':
      'Die folgenden Dateien wurden nicht ausgewählt, da sie bereits in diesem Datensatz vorhanden sind.',
    'uk-ua':
      'Наведені нижче файли не вибрано, оскільки вони вже існують у цьому наборі даних.',
    'pt-br':
      'Os seguintes arquivos não foram selecionados porque já existem neste conjunto de dados.',
    'hr-hr':
      'Sljedeće datoteke nisu odabrane jer već postoje u ovom skupu podataka.',
    nb: 'Følgende filer er utelatt fordi de allerede finnes i dette datasettet.',
  },
  missingFilesFound: {
    'en-us': 'Files Missing From Mapping File',
    'de-ch': 'Fehlende Dateien in der Zuordnungsdatei',
    'es-es': 'Archivos faltantes en el archivo de mapeo',
    'fr-fr': 'Fichiers manquants dans le fichier de mappage',
    'hr-hr': 'Datoteke koje nedostaju u datoteci za mapiranje',
    nb: 'Filer mangler fra tilordningsfilen',
    'pt-br': 'Arquivos ausentes no arquivo de mapeamento',
    'ru-ru': 'Файлы отсутствуют в файле сопоставления.',
    'uk-ua': 'Файли відсутні у файлі зіставлення',
  },
  missingFilesDescription: {
    'en-us':
      'The following files are listed in the mapping file, but have not been selected. Select or drag and drop them to begin the upload.',
    'de-ch':
      'Die folgenden Dateien sind in der Zuordnungsdatei aufgeführt, wurden aber nicht ausgewählt. Wählen Sie sie aus oder ziehen Sie sie per Drag & Drop, um den Upload zu starten.',
    'es-es':
      'Los siguientes archivos aparecen en el archivo de mapeo, pero no han sido seleccionados. Selecciónelos o arrástrelos y suéltelos para iniciar la carga.',
    'fr-fr':
      "Les fichiers suivants figurent dans le fichier de correspondance, mais n'ont pas été sélectionnés. Sélectionnez-les ou faites-les glisser pour lancer le chargement.",
    'hr-hr':
      'Sljedeće datoteke navedene su u datoteci za mapiranje, ali nisu odabrane. Odaberite ih ili povucite i ispustite da biste započeli prijenos.',
    nb: 'Følgende filer er oppført i tilordningsfilen, men er ikke valgt. Velg eller dra og slipp dem for å starte opplastingen.',
    'pt-br':
      'Os seguintes arquivos estão listados no arquivo de mapeamento, mas não foram selecionados. Selecione-os ou arraste e solte-os para iniciar o upload.',
    'ru-ru':
      'Следующие файлы перечислены в файле сопоставления, но не выбраны. Выберите или перетащите их, чтобы начать загрузку.',
    'uk-ua':
      'Наведені нижче файли перелічені у файлі зіставлення, але їх не було вибрано. Виберіть або перетягніть їх, щоб розпочати завантаження.',
  },
  errorFetchingRecord: {
    'en-us': 'Error fetching record',
    'de-ch': 'Fehler beim Abrufen des Datensatzes',
    'es-es': 'Error al obtener el registro',
    'fr-fr': "Erreur lors de la récupération de l'enregistrement",
    'ru-ru': 'Ошибка при получении записи.',
    'uk-ua': 'Помилка отримання запису',
    'pt-br': 'Erro ao buscar registro',
    'hr-hr': 'Pogreška pri dohvaćanju zapisa',
    nb: 'Feil ved henting av databasepost',
  },
  errorSavingRecord: {
    'en-us': 'Error saving record',
    'de-ch': 'Fehler beim Speichern des Datensatzes',
    'es-es': 'Error al guardar el registro',
    'fr-fr': "Erreur lors de l'enregistrement",
    'ru-ru': 'Ошибка сохранения записи',
    'uk-ua': 'Помилка збереження запису',
    'pt-br': 'Erro ao salvar o registro',
    'hr-hr': 'Pogreška pri spremanju zapisa',
    nb: 'Feil ved lagring av databasepost',
  },
  interruptionStopped: {
    'en-us': 'Stopped because of error uploading a previous file',
    'de-ch':
      'Der Vorgang wurde aufgrund eines Fehlers beim Hochladen einer vorherigen Datei abgebrochen.',
    'es-es': 'Se detuvo debido a un error al cargar un archivo anterior.',
    'fr-fr':
      "Arrêt de l'opération suite à une erreur lors du chargement d'un fichier précédent",
    'ru-ru': 'Загрузка предыдущего файла остановлена из-за ошибки.',
    'uk-ua': 'Зупинено через помилку завантаження попереднього файлу',
    'pt-br': 'Interrompido devido a erro ao carregar um arquivo anterior.',
    'hr-hr': 'Zaustavljeno zbog pogreške pri učitavanju prethodne datoteke',
    nb: 'Stoppet på grunn av feil ved opplasting av en tidligere fil',
  },
  chooseFilesToGetStarted: {
    'en-us': 'Choose files or drag them here to get started.',
    'de-ch':
      'Wählen Sie Dateien aus oder ziehen Sie sie hierher, um zu beginnen.',
    'es-es': 'Seleccione los archivos o arrástrelos aquí para comenzar.',
    'fr-fr':
      'Sélectionnez des fichiers ou faites-les glisser ici pour commencer.',
    'ru-ru': 'Выберите файлы или перетащите их сюда, чтобы начать.',
    'uk-ua': 'Виберіть файли або перетягніть їх сюди, щоб розпочати.',
    'pt-br': 'Selecione os arquivos ou arraste-os para cá para começar.',
    'hr-hr': 'Odaberite datoteke ili ih povucite ovdje da biste započeli.',
    nb: 'Velg filer eller dra dem hit for å komme i gang.',
  },
  selectIdentifier: {
    'en-us': 'Select an identifier to match the files name against.',
    'de-ch':
      'Wählen Sie eine Kennung aus, mit der der Dateiname abgeglichen werden soll.',
    'es-es':
      'Seleccione un identificador para compararlo con el nombre del archivo.',
    'fr-fr':
      'Sélectionnez un identifiant pour faire correspondre le nom des fichiers.',
    'ru-ru':
      'Выберите идентификатор, по которому будет сопоставляться имя файла.',
    'uk-ua': "Виберіть ідентифікатор, з яким потрібно зіставити ім'я файлу.",
    'pt-br': 'Selecione um identificador para comparar com o nome do arquivo.',
    'hr-hr': 'Odaberite identifikator s kojim ćete pronaći ime datoteke.',
    nb: 'Velg en identifikator som skal matches med filnavnet.',
  },
  progress: {
    'en-us': 'Progress',
    'de-ch': 'Fortschritt',
    'es-es': 'Progreso',
    'fr-fr': 'Progrès',
    'ru-ru': 'Прогресс',
    'uk-ua': 'Прогрес',
    'pt-br': 'Progresso',
    'hr-hr': 'Napredak',
    nb: 'Framgang',
  },
  rollbackResults: {
    'en-us': 'Rollback Results',
    'de-ch': 'Rollback-Ergebnisse',
    'es-es': 'Resultados de reversión',
    'fr-fr': 'Annulation des résultats',
    'ru-ru': 'Результаты отката',
    'uk-ua': 'Результати відкату',
    'pt-br': 'Resultados da reversão',
    'hr-hr': 'Rezultati vraćanja',
    nb: 'Tilbakerullingsresultater',
  },
  resultValue: {
    'en-us':
      '{success: number} out of the {total: number} attachments in the data set have been {action: string}.',
    'de-ch':
      '{success: number} von den {total: number} Anhängen im Datensatz wurden {action: string} ausgeführt.',
    'es-es':
      '{success: number} de los {total: number} archivos adjuntos en el conjunto de datos han sido {action: string}.',
    'fr-fr':
      "{success:number} sur les {total:number} pièces jointes de l'ensemble de données ont été {action:string}.",
    'ru-ru':
      '{success: number} из {total: number} вложений в наборе данных были {action: string}.',
    'uk-ua':
      '{success: number} з {total: number} вкладень у наборі даних було {action: string}.',
    'pt-br':
      '{success: number} dos {total: number} anexos no conjunto de dados foram {action: string}.',
    'hr-hr':
      '{success: number} od {total: number} privitaka u skupu podataka je {action: string}.',
    nb: '{success: number} av {total: number} vedlegg i datasettet har blitt {action: string}.',
  },
  deleteAttachmentDataSetDescription: {
    'en-us':
      'Deleting a Data Set permanently removes it and its Upload Path. Also after deleting, Rollback will no longer be an option for an uploaded Data Set.',
    'de-ch':
      'Durch das Löschen eines Datensatzes werden dieser und sein Upload-Pfad endgültig entfernt. Nach dem Löschen ist die Option „Rollback“ für einen hochgeladenen Datensatz nicht mehr verfügbar.',
    'es-es':
      'Al eliminar un conjunto de datos, este se elimina permanentemente, junto con su ruta de carga. Además, tras la eliminación, la opción de revertir los cambios ya no estará disponible para un conjunto de datos cargado.',
    'fr-fr':
      "La suppression d'un jeu de données entraîne sa suppression définitive ainsi que celle de son chemin d'accès. De plus, après suppression, la restauration ne sera plus possible pour le jeu de données téléchargé.",
    'ru-ru':
      'Удаление набора данных приводит к его безвозвратному удалению, а также к удалению пути загрузки. Кроме того, после удаления возможность отката для загруженного набора данных больше не будет доступна.',
    'uk-ua':
      'Видалення набору даних остаточно видаляє його та шлях завантаження. Також після видалення відкат більше не буде можливим для завантаженого набору даних.',
    'pt-br':
      'A exclusão de um conjunto de dados remove permanentemente o conjunto e seu caminho de upload. Além disso, após a exclusão, a opção de reversão (rollback) não estará mais disponível para o conjunto de dados carregado.',
    'hr-hr':
      'Trajnim brisanjem skupa podataka uklanja se on i njegov put prijenosa. Također, nakon brisanja, vraćanje na prethodno stanje više neće biti moguće za preneseni skup podataka.',
    nb: 'Hvis du sletter et datasett permanent, fjernes dét og opplastingsbanen. Etter sletting vil heller ikke tilbakerulling lenger være et alternativ for et opplastet datasett.',
  },
  attachmentUploadError: {
    'en-us':
      'Error Uploading Attachment. Attachment server maybe unavailable or there was an error reading the file.',
    'de-ch':
      'Fehler beim Hochladen des Anhangs. Der Server für den Anhang ist möglicherweise nicht verfügbar oder es ist ein Fehler beim Lesen der Datei aufgetreten.',
    'es-es':
      'Error al cargar el archivo adjunto. Es posible que el servidor de archivos adjuntos no esté disponible o que se haya producido un error al leer el archivo.',
    'fr-fr':
      "Erreur lors du chargement de la pièce jointe. Le serveur de pièces jointes est peut-être indisponible ou une erreur s'est produite lors de la lecture du fichier.",
    'ru-ru':
      'Ошибка при загрузке вложения. Возможно, сервер вложений недоступен или произошла ошибка при чтении файла.',
    'uk-ua':
      'Помилка завантаження вкладення. Сервер вкладень може бути недоступний або сталася помилка під час читання файлу.',
    'pt-br':
      'Erro ao enviar o anexo. O servidor de anexos pode estar indisponível ou ocorreu um erro ao ler o arquivo.',
    'hr-hr':
      'Pogreška pri učitavanju privitka. Poslužitelj privitka možda nije dostupan ili je došlo do pogreške pri čitanju datoteke.',
    nb: 'Feil under opplasting av vedlegg. Vedleggsserveren er kanskje ikke tilgjengelig, eller det oppsto en feil under lesing av filen.',
  },
  downloadAll: {
    'en-us': 'Download All',
    'de-ch': 'Alle herunterladen',
    'es-es': 'Descargar todo',
    'fr-fr': 'Tout télécharger',
    'pt-br': 'Baixar tudo',
    'ru-ru': 'Скачать все',
    'uk-ua': 'Завантажити все',
    'hr-hr': 'Preuzmi sve',
    nb: 'Last ned alle',
  },
  downloadAllDescription: {
    'en-us': 'Download all found attachments',
    'de-ch': 'Alle gefundenen Anhänge herunterladen',
    'es-es': 'Descargar todos los archivos adjuntos encontrados',
    'fr-fr': 'Télécharger toutes les pièces jointes trouvées',
    'pt-br': 'Baixar todos os anexos encontrados',
    'ru-ru': 'Загрузите все найденные вложения.',
    'uk-ua': 'Завантажити всі знайдені вкладення',
    'hr-hr': 'Preuzmi sve pronađene priloge',
    nb: 'Last ned alle vedlegg som er funnet',
  },
  createRecordSetToDownloadAll: {
    'en-us':
      'Not all attachments have been loaded. Please create a record set of the query results to download all the attachments.',
    'de-ch':
      'Es wurden nicht alle Anhänge geladen. Bitte erstellen Sie einen Datensatz der Abfrageergebnisse, um alle Anhänge herunterzuladen.',
    'es-es':
      'No se han cargado todos los archivos adjuntos. Cree un conjunto de registros con los resultados de la consulta para descargar todos los archivos adjuntos.',
    'fr-fr':
      "Toutes les pièces jointes n'ont pas été chargées. Veuillez créer un ensemble d'enregistrements des résultats de la requête pour télécharger toutes les pièces jointes.",
    'pt-br':
      'Nem todos os anexos foram carregados. Crie um conjunto de registros com os resultados da consulta para baixar todos os anexos.',
    'ru-ru':
      'Не все вложения загружены. Пожалуйста, создайте набор записей результатов запроса, чтобы загрузить все вложения.',
    'uk-ua':
      'Не всі вкладення завантажено. Будь ласка, створіть набір записів результатів запиту, щоб завантажити всі вкладення.',
    'hr-hr':
      'Nisu učitani svi privitci. Izradite skup zapisa rezultata upita kako biste preuzeli sve privitke.',
    nb: 'Ikke alle vedlegg er lastet inn. Vennligst opprett et databasepost-sett fra søkeresultatene for å laste ned alle vedleggene.',
  },
  deleteAttachmentWarning: {
    'en-us': 'Are you sure you want to delete this attachment?',
    'de-ch': 'Möchten Sie diesen Anhang wirklich löschen?',
    'es-es': '¿Seguro que quieres eliminar este archivo adjunto?',
    'fr-fr': 'Êtes-vous sûr de vouloir supprimer cette pièce jointe ?',
    'pt-br': 'Tem certeza de que deseja excluir este anexo?',
    'ru-ru': 'Вы уверены, что хотите удалить это вложение?',
    'uk-ua': 'Ви впевнені, що хочете видалити цей вкладений файл?',
    'hr-hr': 'Jeste li sigurni da želite izbrisati ovaj privitak?',
    nb: 'Er du sikker på at du vil slette dette vedlegget?',
  },
  attachmentDelition: {
    'en-us': 'Attachment deletion',
    'de-ch': 'Anhang löschen',
    'es-es': 'Eliminación de archivos adjuntos',
    'fr-fr': 'Suppression de la pièce jointe',
    'pt-br': 'Exclusão de anexos',
    'ru-ru': 'Удаление вложения',
    'uk-ua': 'Видалення вкладень',
    'hr-hr': 'Brisanje privitka',
    nb: 'Sletting av vedlegg',
  },
  publicDefault: {
    'en-us': 'Make Attachments Public by Default',
    'de-ch': 'Anhänge standardmäßig öffentlich machen',
    'es-es': 'Hacer públicos los archivos adjuntos por defecto',
    'fr-fr': 'Rendre les pièces jointes publiques par défaut',
    'pt-br': 'Tornar os anexos públicos por padrão',
    'ru-ru': 'Сделать вложения общедоступными по умолчанию',
    'uk-ua': 'Зробити вкладення загальнодоступними за замовчуванням',
    'hr-hr': 'Učini privitke javnim prema zadanim postavkama',
    nb: 'Gjør vedlegg offentlige som standard',
  },
  publicDefaultDescription: {
    'en-us':
      'This controls whether or not new attachments added to this collection are flagged as "Public" by default. Public attachments will automatically be visible on a Specify Web Portal. This setting can be overridden on a per-attachment basis and does not affect existing attachments.',
    'de-ch':
      'Diese Einstellung legt fest, ob neu hinzugefügte Anhänge dieser Sammlung standardmäßig als „öffentlich“ gekennzeichnet werden. Öffentliche Anhänge sind automatisch im Specific-Webportal sichtbar. Diese Einstellung kann für jeden Anhang einzeln angepasst werden und hat keine Auswirkungen auf bereits vorhandene Anhänge.',
    'es-es':
      'Esto controla si los nuevos archivos adjuntos añadidos a esta colección se marcan como "Públicos" por defecto. Los archivos adjuntos públicos serán visibles automáticamente en un portal web específico. Esta configuración se puede modificar para cada archivo adjunto individualmente y no afecta a los archivos adjuntos existentes.',
    'fr-fr':
      "Ce paramètre détermine si les nouvelles pièces jointes ajoutées à cette collection sont marquées comme « publiques » par défaut. Les pièces jointes publiques seront automatiquement visibles sur le portail web de Specify. Ce paramètre peut être modifié pour chaque pièce jointe individuellement et n'affecte pas les pièces jointes existantes.",
    'pt-br':
      'Esta opção controla se os novos anexos adicionados a esta coleção serão sinalizados como "Públicos" por padrão. Anexos públicos serão automaticamente visíveis em um Portal Web especificado. Essa configuração pode ser alterada individualmente para cada anexo e não afeta os anexos existentes.',
    'ru-ru':
      'Этот параметр определяет, будут ли новые вложения, добавленные в эту коллекцию, помечены по умолчанию как «Общедоступные». Общедоступные вложения будут автоматически отображаться на указанном веб-портале. Этот параметр можно переопределить для каждого вложения отдельно, и он не влияет на существующие вложения.',
    'uk-ua':
      'Це налаштування контролює, чи нові вкладення, додані до цієї колекції, позначатимуться як «Публічні» за замовчуванням. Публічні вкладення автоматично відображатимуться на веб-порталі Specify. Цей параметр можна змінити для кожного вкладення окремо, і він не впливає на існуючі вкладення.',
    'hr-hr':
      'Ovo kontrolira hoće li se novi privitci dodani u ovu kolekciju prema zadanim postavkama označavati kao "Javni". Javni privitci automatski će biti vidljivi na Navedite web portalu. Ova se postavka može poništiti za svaki pojedinačni privitak i ne utječe na postojeće privitke.',
    nb: 'Dette kontrollerer om nye vedlegg som legges til i denne samlingen skal flagges som «Offentlige» som standard. Offentlige vedlegg vil automatisk være synlige på en Specify-nettportal. Denne innstillingen kan overstyres for hvert vedlegg og påvirker ikke eksisterende vedlegg.',
  },
  matchingMode: {
    'en-us': 'Matching Mode',
    'de-ch': 'Abgleichsmodus',
    'es-es': 'Modo de coincidencia',
    'fr-fr': 'Mode de correspondance',
    'ru-ru': 'Режим сопоставления',
    'uk-ua': 'Режим зіставлення',
    'pt-br': 'Modo de correspondência',
    'hr-hr': 'Način podudaranja',
    nb: 'Matching modus',
  },
  matchByFilename: {
    'en-us': 'Match by filename',
    'de-ch': 'Nach Dateiname abgleichen',
    'es-es': 'Coincidencia por nombre de archivo',
    'fr-fr': 'Correspondance par nom de fichier',
    'ru-ru': 'Сопоставление по имени файла',
    'uk-ua': 'Зіставлення за назвою файлу',
    'pt-br': 'Correspondência por nome de arquivo',
    'hr-hr': 'Podudaranje prema nazivu datoteke',
    nb: 'Match på filnavn',
  },
  matchByMappingFile: {
    'en-us': 'Match by mapping file',
    'de-ch': 'Nach Zuordnungsdatei abgleichen',
    'es-es': 'Coincidencia por archivo de mapeo',
    'fr-fr': 'Correspondance par fichier de mappage',
    'ru-ru': 'Сопоставление по файлу сопоставления',
    'uk-ua': 'Зіставлення за файлом зіставлення',
    'pt-br': 'Correspondência por arquivo de mapeamento',
    'hr-hr': 'Podudaranje prema datoteci mapiranja',
    nb: 'Match med tilordningsfil',
  },
  fileMissing: {
    'en-us': 'File Missing',
    'de-ch': 'Datei fehlt',
    'es-es': 'Archivo faltante',
    'fr-fr': 'Fichier manquant',
    'ru-ru': 'Файл отсутствует',
    'uk-ua': 'Відсутній файл',
    'pt-br': 'Arquivo ausente',
    'hr-hr': 'Datoteka nedostaje',
    nb: 'Fil mangler',
  },
  awaitingFile: {
    'en-us': 'Awaiting file',
    'de-ch': 'Datei wird erwartet',
    'es-es': 'Archivo pendiente',
    'fr-fr': 'En attente de fichier',
    'hr-hr': 'Datoteka na čekanju',
    nb: 'Venter på fil',
    'pt-br': 'Arquivo aguardando',
    'ru-ru': 'Ожидание файла',
    'uk-ua': 'Очікується файл',
  },
  mappingAwaitingFiles: {
    'en-us': 'Please select your files, or drag and drop them, to begin.',
    'de-ch':
      'Bitte wählen Sie Ihre Dateien aus oder ziehen Sie sie per Drag & Drop hinein, um zu beginnen.',
    'es-es': 'Seleccione sus archivos o arrástrelos y suéltelos para comenzar.',
    'fr-fr':
      'Veuillez sélectionner vos fichiers ou les glisser-déposer pour commencer.',
    'hr-hr': 'Za početak odaberite datoteke ili ih povucite i ispustite.',
    nb: 'Vennligst velg filene dine, eller dra og slipp dem, for å begynne.',
    'pt-br': 'Selecione os seus arquivos ou arraste e solte-os para começar.',
    'ru-ru': 'Для начала выберите файлы или перетащите их в окно браузера.',
    'uk-ua': 'Будь ласка, виберіть файли або перетягніть їх, щоб розпочати.',
  },
  notInMappingFile: {
    'en-us': 'Not in Mapping File',
    'de-ch': 'Nicht in der Zuordnungsdatei',
    'es-es': 'No se encuentra en el archivo de mapeo.',
    'fr-fr': 'Non présent dans le fichier de mappage',
    'ru-ru': 'Отсутствует в файле сопоставления.',
    'uk-ua': 'Немає у файлі зіставлення',
    'pt-br': 'Não está no arquivo de mapeamento',
    'hr-hr': 'Nije u datoteci mapiranja',
    nb: 'Ikke i tilordningsfilen',
  },
  duplicateInMappingFile: {
    'en-us': 'Duplicate in Mapping File',
    'de-ch': 'Duplikat in der Zuordnungsdatei',
    'es-es': 'Duplicado en el archivo de asignación',
    'fr-fr': 'Duplicata dans le fichier de mappage',
    'ru-ru': 'Дубликат в файле сопоставления.',
    'uk-ua': 'Дублікат у файлі зіставлення',
    'pt-br': 'Arquivo de mapeamento duplicado',
    'hr-hr': 'Duplikat u datoteci mapiranja',
    nb: 'Duplikat i tilordningsfil',
  },
  selectMatchValueColumn: {
    'en-us': 'Match Value Column',
    'de-ch': 'Spalte für Abgleichswert',
    'es-es': 'Columna de valor coincidente',
    'fr-fr': 'Colonne de valeur correspondante',
    'ru-ru': 'Столбец «Значение совпадения»',
    'uk-ua': 'Стовпець зі значеннями відповідності',
    'pt-br': 'Coluna de valor correspondente',
    'hr-hr': 'Stupac vrijednosti podudaranja',
    nb: 'Match verdi kolonne',
  },
  selectFileNameColumn: {
    'en-us': 'File Name Column',
    'de-ch': 'Spalte für Dateinamen',
    'es-es': 'Columna del nombre del archivo',
    'fr-fr': 'Colonne du Nom du fichier',
    'ru-ru': 'Столбец «Имя файла»',
    'uk-ua': 'Стовпець імені файлу',
    'pt-br': 'Coluna Nome do Arquivo',
    'hr-hr': 'Stupac naziva datoteke',
    nb: 'Filnavn-kolonne',
  },
  mappingFileLoaded: {
    'en-us': 'Mapping file loaded ({count:number} rows)',
    'de-ch': 'Zuordnungsdatei geladen ({count:number} Zeilen)',
    'es-es': 'Archivo de mapeo cargado ({count:number} filas)',
    'fr-fr': 'Fichier de mappage chargé ({count:number} lignes)',
    'ru-ru': 'Файл сопоставления загружен ({count:number} строк)',
    'uk-ua': 'Завантажено файл зіставлення (рядків {count:number})',
    'pt-br': 'Arquivo de mapeamento carregado ({count:number} linhas)',
    'hr-hr': 'Datoteka mapiranja učitana ({count:number} redaka)',
    nb: 'Tilordningsfil lastet inn ({count:number} rader)',
  },
  mappingFileColumnsInfo: {
    'en-us': 'Match: {matchColumn:string} → File: {fileColumn:string}',
    'de-ch': 'Abgleich: {matchColumn:string} → Datei: {fileColumn:string}',
    'es-es':
      'Coincidencia: {matchColumn:string} → Archivo: {fileColumn:string}',
    'fr-fr':
      'Correspondance : {matchColumn:string} → Fichier : {fileColumn:string}',
    'ru-ru': 'Совпадение: {matchColumn:string} → Файл: {fileColumn:string}',
    'uk-ua': 'Збіг: {matchColumn:string} → Файл: {fileColumn:string}',
    'pt-br':
      'Correspondência: {matchColumn:string} → Arquivo: {fileColumn:string}',
    'hr-hr':
      'Podudaranje: {matchColumn:string} → Datoteka: {fileColumn:string}',
    nb: 'Treff: {matchColumn:string} → Fil: {fileColumn:string}',
  },
  chooseMatchingMode: {
    'en-us':
      'Choose how attachment files should be matched to database records.',
    'de-ch':
      'Wählen Sie, wie Anhangsdateien mit Datenbankeinträgen abgeglichen werden sollen.',
    'es-es':
      'Elija cómo se deben vincular los archivos adjuntos con los registros de la base de datos.',
    'fr-fr':
      'Choisissez comment les fichiers joints doivent être associés aux enregistrements de la base de données.',
    'ru-ru':
      'Выберите способ сопоставления файлов-вложений с записями в базе данных.',
    'uk-ua':
      'Виберіть, як вкладені файли мають бути зіставлені із записами бази даних.',
    'pt-br':
      'Escolha como os arquivos anexos devem ser associados aos registros do banco de dados.',
    'hr-hr':
      'Odaberite kako se datoteke privitaka trebaju podudarati s zapisima baze podataka.',
    nb: 'Velg hvordan vedleggsfiler skal matches med databaseposter.',
  },
  matchByFilenameDescription: {
    'en-us':
      'Parse the record identifier from each filename using a field formatter. Works best with structured numeric fields.',
    'de-ch':
      'Analysieren Sie die Datensatzkennung aus jedem Dateinamen mit einem Feldformatierer. Funktioniert am besten mit strukturierten, numerischen Feldern.',
    'es-es':
      'Analiza el identificador de registro de cada nombre de archivo utilizando un formateador de campos. Funciona mejor con campos numéricos estructurados.',
    'fr-fr':
      "Extraire l'identifiant d'enregistrement de chaque nom de fichier à l'aide d'un formateur de champ. Fonctionne de manière optimale avec les champs numériques structurés.",
    'ru-ru':
      'Анализ идентификатора записи из каждого имени файла с помощью форматировщика полей. Лучше всего работает со структурированными числовыми полями.',
    'uk-ua':
      'Розбирає ідентифікатор запису з кожного імені файлу за допомогою форматера полів. Найкраще працює зі структурованими числовими полями.',
    'pt-br':
      'Analisa o identificador de registro de cada nome de arquivo usando um formatador de campo. Funciona melhor com campos numéricos estruturados.',
    'hr-hr':
      'Analizirajte identifikator zapisa iz svakog naziva datoteke pomoću formatatora polja. Najbolje radi s strukturiranim, numeričkim poljima.',
    nb: 'Gå gjennom databasepost-id fra hvert filnavn ved hjelp av en felt-formatterer. Fungerer best med strukturerte numeriske felt.',
  },
  matchByMappingFileDescription: {
    'en-us':
      'Use an explicit CSV mapping file that lists which record each file belongs to.',
    'de-ch':
      'Verwenden Sie eine explizite CSV-Zuordnungsdatei, die angibt, zu welchem Datensatz jede Datei gehört.',
    'es-es':
      'Utilice un archivo de asignación CSV explícito que indique a qué registro pertenece cada archivo.',
    'fr-fr':
      'Utilisez un fichier de correspondance CSV explicite qui indique à quel enregistrement chaque fichier appartient.',
    'ru-ru':
      'Используйте файл сопоставления CSV-файлов, в котором указано, к какой записи относится каждый файл.',
    'uk-ua':
      'Використовуйте явний файл зіставлення CSV, який містить список записів, до яких належить кожен файл.',
    'pt-br':
      'Utilize um arquivo de mapeamento CSV explícito que liste a qual registro cada arquivo pertence.',
    'hr-hr':
      'Koristite eksplicitnu CSV datoteku mapiranja koja navodi kojem zapisu pripada svaka datoteka.',
    nb: 'Bruk en eksplisitt CSV-tilordningsfil som viser hvilken databaepost hver fil tilhører.',
  },
  matchValue: {
    'en-us': 'Match Value',
    'de-ch': 'Abgleichswert',
    'es-es': 'Valor coincidente',
    'fr-fr': 'Valeur de correspondance',
    'ru-ru': 'Соответствие',
    'uk-ua': 'Значення збігу',
    'pt-br': 'Valor correspondente',
    'hr-hr': 'Vrijednost podudaranja',
    nb: 'Match verdi',
  },
  csvParseError: {
    'en-us': 'Failed to parse CSV file',
    'de-ch': 'Fehler beim Parsen der CSV-Datei',
    'es-es': 'Error al analizar el archivo CSV.',
    'fr-fr': "Impossible d'analyser le fichier CSV",
    'hr-hr': 'Nije uspjelo raščlaniti CSV datoteku',
    nb: 'Kunne ikke lese CSV-filen',
    'pt-br': 'Falha ao analisar o arquivo CSV',
    'ru-ru': 'Не удалось разобрать CSV-файл.',
    'uk-ua': 'Не вдалося проаналізувати CSV-файл',
  },
  csvEmptyFile: {
    'en-us': 'Empty CSV file',
    'de-ch': 'Leere CSV-Datei',
    'es-es': 'Archivo CSV vacío',
    'fr-fr': 'Fichier CSV vide',
    'hr-hr': 'Prazna CSV datoteka',
    nb: 'Tom CSV-fil',
    'pt-br': 'Arquivo CSV vazio',
    'ru-ru': 'Пустой CSV-файл',
    'uk-ua': 'Порожній CSV-файл',
  },
  columnPlaceholder: {
    'en-us': 'Column {columnNumber:number}',
    'de-ch': 'Spalte {columnNumber:number}',
    'es-es': 'Columna {columnNumber:number}',
    'fr-fr': 'Colonne {columnNumber:number}',
    'ru-ru': 'Столбец {columnNumber:number}',
    'uk-ua': 'Колонка {columnNumber:number}',
    'pt-br': 'Coluna {columnNumber:number}',
    'hr-hr': 'Stupac {columnNumber:number}',
    nb: 'Kolonne {columnNumber:number}',
  },
} as const);
