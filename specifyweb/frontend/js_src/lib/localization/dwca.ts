/**
 * Localization strings used by the Darwin Core editor
 *
 * @module
 */

import { createDictionary } from './utils';

// Refer to "Guidelines for Programmers" in ./README.md before editing this file

export const dwcaText = createDictionary({
  dwcaQueryFieldsMustMatch: {
    'en-us':
      'All queries in a mapping must export the same fields and terms. Update the other queries in the XML editor before saving.',
    'de-ch':
      'Alle Abfragen in einem Mapping müssen dieselben Felder und Begriffe exportieren. Aktualisieren Sie die anderen Abfragen im XML-Editor, bevor Sie speichern.',
    'es-es':
      'Todas las consultas de una asignación deben exportar los mismos campos y términos. Actualice las demás consultas en el editor XML antes de guardar.',
    'fr-fr':
      "Toutes les requêtes d'un mappage doivent exporter les mêmes champs et termes. Mettez à jour les autres requêtes dans l'éditeur XML avant d'enregistrer.",
    'hr-hr':
      'Svi upiti u mapiranju moraju izvesti ista polja i pojmove. Ažurirajte ostale upite u XML editoru prije spremanja.',
    nb: 'Alle spørringer i en tilordning må eksportere de samme feltene og termene. Oppdater de andre spørringene i XML-editoren før du lagrer.',
    'pt-br':
      'Todas as consultas em um mapeamento devem exportar os mesmos campos e termos. Atualize as outras consultas no editor XML antes de salvar.',
    'ru-ru':
      'Все запросы в сопоставлении должны экспортировать одни и те же поля и термины. Обновите остальные запросы в XML-редакторе перед сохранением.',
    'uk-ua':
      'Усі запити в зіставленні повинні експортувати однакові поля та терміни. Оновіть інші запити в редакторі XML перед збереженням.',
  },
  dwcaChangeCoreConfirmation: {
    'en-us': 'Change the Darwin Core type and reset mappings?',
    'de-ch': 'Darwin-Core-Typ ändern und Zuordnungen zurücksetzen?',
    'es-es':
      '¿Cambiar el tipo de núcleo de Darwin y restablecer las asignaciones?',
    'fr-fr': 'Modifier le type de noyau Darwin et réinitialiser les mappages ?',
    'hr-hr': 'Promijeniti tip Darwin Core-a i resetirati mapiranja?',
    nb: 'Endre Darwin Core-typen og tilbakestille tilordningene?',
    'pt-br': 'Alterar o tipo de Darwin Core e redefinir os mapeamentos?',
    'ru-ru': 'Изменить тип ядра Darwin и сбросить сопоставления?',
    'uk-ua': 'Змінити тип ядра Дарвіна та скинути зіставлення?',
  },
  dwcaChangeCoreConfirmationDescription: {
    'en-us':
      'Changing the core changes the query base table and will erase the current core and extension mappings.',
    'de-ch':
      'Durch die Änderung des Kerns wird die Abfragebasistabelle verändert und die aktuellen Kern- und Erweiterungszuordnungen werden gelöscht.',
    'es-es':
      'Modificar el núcleo cambia la tabla base de consultas y borrará las asignaciones actuales del núcleo y de las extensiones.',
    'fr-fr':
      'Modifier le noyau modifie la table de base des requêtes et effacera les mappages actuels du noyau et des extensions.',
    'hr-hr':
      'Promjena jezgre mijenja osnovnu tablicu upita i briše trenutna mapiranja jezgre i proširenja.',
    nb: 'Hvis du endrer kjernen, endres spørrebasistabellen, og gjeldende kjerne- og utvidelsestilordninger slettes.',
    'pt-br':
      'Alterar o núcleo modifica a tabela base da consulta e apagará os mapeamentos atuais do núcleo e da extensão.',
    'ru-ru':
      'Изменение основного параметра изменяет базовую таблицу запроса и приведет к удалению текущих сопоставлений основного и расширенного параметров.',
    'uk-ua':
      'Зміна ядра змінює базову таблицю запитів і видаляє поточні зіставлення ядра та розширень.',
  },
  dwcaReplaceMappingConfirmation: {
    'en-us': 'Replace the current mapping?',
    'de-ch': 'Die aktuelle Zuordnung ersetzen?',
    'es-es': '¿Reemplazar el mapeo actual?',
    'fr-fr': 'Remplacer le mappage actuel ?',
    'hr-hr': 'Zamijeniti trenutno mapiranje?',
    nb: 'Erstatte den nåværende kartleggingen?',
    'pt-br': 'Substituir o mapeamento atual?',
    'ru-ru': 'Заменить текущее сопоставление?',
    'uk-ua': 'Замінити поточне відображення?',
  },
  dwcaReplaceMappingConfirmationDescription: {
    'en-us':
      'The selected template or query will replace the current field mappings and filters. A template may also replace the file name.',
    'de-ch':
      'Die ausgewählte Vorlage oder Abfrage ersetzt die aktuellen Feldzuordnungen und Filter. Eine Vorlage kann auch den Dateinamen ersetzen.',
    'es-es':
      'La plantilla o consulta seleccionada reemplazará las asignaciones de campos y los filtros actuales. Una plantilla también puede reemplazar el nombre del archivo.',
    'fr-fr':
      'Le modèle ou la requête sélectionné(e) remplacera les mappages de champs et les filtres actuels. Un modèle peut également remplacer le nom du fichier.',
    'hr-hr':
      'Odabrani predložak ili upit zamijenit će trenutna mapiranja polja i filtre. Predložak može zamijeniti i naziv datoteke.',
    nb: 'Den valgte malen eller spørringen vil erstatte gjeldende felttilordninger og filtre. En mal kan også erstatte filnavnet.',
    'pt-br':
      'O modelo ou consulta selecionada substituirá os mapeamentos de campo e filtros atuais. Um modelo também pode substituir o nome do arquivo.',
    'ru-ru':
      'Выбранный шаблон или запрос заменит текущие сопоставления полей и фильтры. Шаблон также может заменить имя файла.',
    'uk-ua':
      "Вибраний шаблон або запит замінить поточні зіставлення полів та фільтри. Шаблон також може замінити ім'я файлу.",
  },
  dwcaReplaceMapping: {
    'en-us': 'Replace mapping',
    'de-ch': 'Zuordnung ersetzen',
    'es-es': 'Reemplazar la asignación',
    'fr-fr': 'Remplacer la cartographie',
    'hr-hr': 'Zamijeni mapiranje',
    nb: 'Erstatt kartlegging',
    'pt-br': 'Substituir mapeamento',
    'ru-ru': 'Заменить сопоставление',
    'uk-ua': 'Замінити зіставлення',
  },
  dwcaDefinition: {
    'en-us': 'Darwin Core definition',
    'de-ch': 'Darwin Core Definition',
    'es-es': 'Definición de Darwin Core',
    'fr-fr': 'Définition du noyau de Darwin',
    'hr-hr': 'Definicija Darwinove temeljne teorije',
    nb: 'Definisjon av Darwin Core',
    'pt-br': 'Definição do Darwin Core',
    'ru-ru': 'Определение ядра Дарвина',
    'uk-ua': 'Визначення основного Дарвіна',
  },
  dwcaInvalidDefinition: {
    'en-us':
      'This definition contains invalid XML. Please fix it in the XML editor before using the visual editor.',
    'de-ch':
      'Diese Definition enthält ungültiges XML. Bitte korrigieren Sie sie im XML-Editor, bevor Sie den visuellen Editor verwenden.',
    'es-es':
      'Esta definición contiene XML no válido. Por favor, corríjala en el editor XML antes de usar el editor visual.',
    'fr-fr':
      "Cette définition contient du code XML invalide. Veuillez la corriger dans l'éditeur XML avant d'utiliser l'éditeur visuel.",
    'hr-hr':
      'Ova definicija sadrži nevažeći XML. Ispravite je u XML editoru prije korištenja vizualnog editora.',
    nb: 'Denne definisjonen inneholder ugyldig XML. Rett dette i XML-editoren før du bruker den visuelle editoren.',
    'pt-br':
      'Esta definição contém XML inválido. Corrija-a no editor XML antes de usar o editor visual.',
    'ru-ru':
      'Данное определение содержит некорректный XML-код. Пожалуйста, исправьте его в XML-редакторе, прежде чем использовать визуальный редактор.',
    'uk-ua':
      'Це визначення містить недійсний XML. Виправте це в редакторі XML, перш ніж використовувати візуальний редактор.',
  },
  dwcaOpenXmlEditor: {
    'en-us': 'Open XML Editor',
    'de-ch': 'XML-Editor öffnen',
    'es-es': 'Editor XML abierto',
    'fr-fr': 'Éditeur XML ouvert',
    'hr-hr': 'Otvori XML uređivač',
    nb: 'Åpne XML-editor',
    'pt-br': 'Abra o editor XML',
    'ru-ru': 'Открытый XML-редактор',
    'uk-ua': 'Відкрити редактор XML',
  },
  dwcaMismatchedExtensionContext: {
    'en-us': 'An extension query uses a different context table',
    'de-ch': 'Eine Erweiterungsabfrage verwendet eine andere Kontexttabelle',
    'es-es':
      'Una consulta de extensión utiliza una tabla de contexto diferente.',
    'fr-fr': "Une requête d'extension utilise une table de contexte différente",
    'hr-hr': 'Upit za proširenje koristi drugačiju kontekstnu tablicu',
    nb: 'En utvidelsesspørring bruker en annen konteksttabell',
    'pt-br': 'Uma consulta de extensão usa uma tabela de contexto diferente.',
    'ru-ru': 'В запросе расширения используется другая контекстная таблица.',
    'uk-ua': 'Розширений запит використовує іншу контекстну таблицю',
  },
  dwcaMismatchedExtensionContextDescription: {
    'en-us':
      'Remove the extension below, or correct its Table ID in the XML editor.',
    'de-ch':
      'Entfernen Sie die unten stehende Erweiterung oder korrigieren Sie deren Tabellen-ID im XML-Editor.',
    'es-es':
      'Elimine la extensión que aparece a continuación o corrija su ID de tabla en el editor XML.',
    'fr-fr':
      "Supprimez l'extension ci-dessous ou corrigez son ID de table dans l'éditeur XML.",
    'hr-hr':
      'Uklonite donju ekstenziju ili ispravite njen ID tablice u XML editoru.',
    nb: 'Fjern utvidelsen nedenfor, eller korriger tabell-ID-en i XML-editoren.',
    'pt-br':
      'Remova a extensão abaixo ou corrija o ID da tabela no editor XML.',
    'ru-ru':
      'Удалите указанное ниже расширение или исправьте его идентификатор таблицы в XML-редакторе.',
    'uk-ua':
      'Видаліть розширення нижче або виправте його ідентифікатор таблиці в редакторі XML.',
  },
  dwcaTerm: {
    'en-us': 'Term',
    'de-ch': 'Begriff',
    'es-es': 'Término',
    'fr-fr': 'Terme',
    'hr-hr': 'Termin',
    nb: 'Periode',
    'pt-br': 'Prazo',
    'ru-ru': 'Срок',
    'uk-ua': 'Термін',
  },
  dwcaSpecifyField: {
    'en-us': 'Specify Field',
    'de-ch': 'Feld angeben',
    'es-es': 'Especificar campo',
    'fr-fr': 'Spécifiez le champ',
    'hr-hr': 'Navedite polje',
    nb: 'Spesifiser felt',
    'pt-br': 'Especificar campo',
    'ru-ru': 'Укажите поле',
    'uk-ua': 'Вкажіть поле',
  },
  dwcaFilter: {
    'en-us': 'Filter',
    'de-ch': 'Filter',
    'es-es': 'Filtrar',
    'fr-fr': 'Filtre',
    'hr-hr': 'Filter',
    nb: 'Filter',
    'pt-br': 'Filtro',
    'ru-ru': 'Фильтр',
    'uk-ua': 'Фільтр',
  },
  dwcaOptions: {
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
  dwcaVocabulary: {
    'en-us': 'Vocabulary',
    'de-ch': 'Vokabular',
    'es-es': 'Vocabulario',
    'fr-fr': 'Vocabulaire',
    'hr-hr': 'Vokabular',
    nb: 'Ordforråd',
    'pt-br': 'Vocabulário',
    'ru-ru': 'Словарный запас',
    'uk-ua': 'Словниковий запас',
  },
  dwcaGroup: {
    'en-us': 'Group',
    'de-ch': 'Gruppe',
    'es-es': 'Grupo',
    'fr-fr': 'Groupe',
    'hr-hr': 'Skupina',
    nb: 'Gruppe',
    'pt-br': 'Grupo',
    'ru-ru': 'Группа',
    'uk-ua': 'Група',
  },
  dwcaNoGroupSpecified: {
    'en-us': 'No group specified.',
    'de-ch': 'Keine Gruppe angegeben.',
    'es-es': 'No se ha especificado ningún grupo.',
    'fr-fr': 'Aucun groupe spécifié.',
    'hr-hr': 'Nije navedena grupa.',
    nb: 'Ingen gruppe spesifisert.',
    'pt-br': 'Nenhum grupo especificado.',
    'ru-ru': 'Группа не указана.',
    'uk-ua': 'Групу не вказано.',
  },
  dwcaUnspecifiedGroup: {
    'en-us': 'Unspecified group',
    'de-ch': 'Nicht näher spezifizierte Gruppe',
    'es-es': 'Grupo no especificado',
    'fr-fr': 'Groupe non spécifié',
    'hr-hr': 'Neodređena grupa',
    nb: 'Uspesifisert gruppe',
    'pt-br': 'Grupo não especificado',
    'ru-ru': 'Неуказанная группа',
    'uk-ua': 'Невизначена група',
  },
  dwcaIri: {
    'en-us': 'IRI',
    'de-ch': 'IRI',
    'es-es': 'IRI',
    'fr-fr': 'IRI',
    'hr-hr': 'IRI',
    nb: 'IRI',
    'pt-br': 'IRI',
    'ru-ru': 'ИРИ',
    'uk-ua': 'ІРІ',
  },
  dwcaRequired: {
    'en-us': 'Required',
    'de-ch': 'Erforderlich',
    'es-es': 'Requerido',
    'fr-fr': 'Requis',
    'hr-hr': 'Potreban',
    nb: 'Obligatorisk',
    'pt-br': 'Obrigatório',
    'ru-ru': 'Необходимый',
    'uk-ua': "Обов'язково",
  },
  dwcaDescription: {
    'en-us': 'Description',
    'de-ch': 'Beschreibung',
    'es-es': 'Descripción',
    'fr-fr': 'Description',
    'hr-hr': 'Opis',
    nb: 'Beskrivelse',
    'pt-br': 'Descrição',
    'ru-ru': 'Описание',
    'uk-ua': 'Опис',
  },
  dwcaExamples: {
    'en-us': 'Examples',
    'de-ch': 'Beispiele',
    'es-es': 'Ejemplos',
    'fr-fr': 'Exemples',
    'hr-hr': 'Primjeri',
    nb: 'Eksempler',
    'pt-br': 'Exemplos',
    'ru-ru': 'Примеры',
    'uk-ua': 'Приклади',
  },
  dwcaNoDescriptionAvailable: {
    'en-us': 'No description is available.',
    'de-ch': 'Es ist keine Beschreibung verfügbar.',
    'es-es': 'No hay descripción disponible.',
    'fr-fr': "Aucune description n'est disponible.",
    'hr-hr': 'Nema dostupnog opisa.',
    nb: 'Ingen beskrivelse er tilgjengelig.',
    'pt-br': 'Não há descrição disponível.',
    'ru-ru': 'Описание отсутствует.',
    'uk-ua': 'Опис відсутній.',
  },
  dwcaExtension: {
    'en-us': 'Extension',
    'de-ch': 'Verlängerung',
    'es-es': 'Extensión',
    'fr-fr': 'Extension',
    'hr-hr': 'Proširenje',
    nb: 'Forlengelse',
    'pt-br': 'Extensão',
    'ru-ru': 'Расширение',
    'uk-ua': 'Розширення',
  },
  dwcaRowType: {
    'en-us': 'Row type',
    'de-ch': 'Zeilentyp',
    'es-es': 'Tipo de fila',
    'fr-fr': 'Type de ligne',
    'hr-hr': 'Vrsta retka',
    nb: 'Radtype',
    'pt-br': 'Tipo de linha',
    'ru-ru': 'Тип строки',
    'uk-ua': 'Тип рядка',
  },
  dwcaRowTypeRequired: {
    'en-us': 'Row type is required.',
    'de-ch': 'Der Zeilentyp ist erforderlich.',
    'es-es': 'Se requiere el tipo de fila.',
    'fr-fr': 'Le type de ligne est obligatoire.',
    'hr-hr': 'Vrsta retka je obavezna.',
    nb: 'Radtype er obligatorisk.',
    'pt-br': 'O tipo de linha é obrigatório.',
    'ru-ru': 'Тип строки обязателен.',
    'uk-ua': "Тип рядка обов'язковий.",
  },
  dwcaCustomRowTypePlaceholder: {
    'en-us': 'http://rs.tdwg.org/dwc/terms/custom',
    'de-ch': 'http://rs.tdwg.org/dwc/terms/custom',
    'es-es': 'http://rs.tdwg.org/dwc/terms/custom',
    'fr-fr': 'http://rs.tdwg.org/dwc/terms/custom',
    'hr-hr': 'http://rs.tdwg.org/dwc/terms/custom',
    nb: 'http://rs.tdwg.org/dwc/terms/custom',
    'pt-br': 'http://rs.tdwg.org/dwc/terms/custom',
    'ru-ru': 'http://rs.tdwg.org/dwc/terms/custom',
    'uk-ua': 'http://rs.tdwg.org/dwc/terms/custom',
  },
  dwcaFileNamesMustBeUnique: {
    'en-us': 'File names must be unique.',
    'de-ch': 'Dateinamen müssen eindeutig sein.',
    'es-es': 'Los nombres de los archivos deben ser únicos.',
    'fr-fr': 'Les noms de fichiers doivent être uniques.',
    'hr-hr': 'Imena datoteka moraju biti jedinstvena.',
    nb: 'Filnavn må være unike.',
    'pt-br': 'Os nomes dos arquivos devem ser únicos.',
    'ru-ru': 'Имена файлов должны быть уникальными.',
    'uk-ua': 'Імена файлів мають бути унікальними.',
  },
  dwcaInvalidFileNames: {
    'en-us':
      'Query file names must not be empty, contain paths, or use the reserved names meta.xml and eml.xml.',
    'de-ch':
      'Die Namen der Abfragedateien dürfen nicht leer sein, Pfade enthalten oder die reservierten Namen meta.xml und eml.xml verwenden.',
    'es-es':
      'Los nombres de los archivos de consulta no deben estar vacíos, contener rutas ni utilizar los nombres reservados meta.xml y eml.xml.',
    'fr-fr':
      "Les noms des fichiers de requête ne doivent pas être vides, contenir de chemins d'accès ni utiliser les noms réservés meta.xml et eml.xml.",
    'hr-hr':
      'Nazivi datoteka upita ne smiju biti prazni, sadržavati putanje ili koristiti rezervirane nazive meta.xml i eml.xml.',
    nb: 'Navn på spørrefiler må ikke være tomme, inneholde stier eller bruke de reserverte navnene meta.xml og eml.xml.',
    'pt-br':
      'Os nomes dos arquivos de consulta não devem estar vazios, conter caminhos ou usar os nomes reservados meta.xml e eml.xml.',
    'ru-ru':
      'Имена файлов запросов не должны быть пустыми, содержать пути или использовать зарезервированные имена meta.xml и eml.xml.',
    'uk-ua':
      'Імена файлів запитів не повинні бути порожніми, містити шляхи або використовувати зарезервовані імена meta.xml та eml.xml.',
  },
  dwcaStartFromScratch: {
    'en-us': 'Start from scratch',
    'de-ch': 'Ganz von vorn beginnen',
    'es-es': 'Empezar desde el principio',
    'fr-fr': 'Partir de zéro',
    'hr-hr': 'Početi od nule',
    nb: 'Start fra bunnen av',
    'pt-br': 'Comece do zero',
    'ru-ru': 'Начать с нуля',
    'uk-ua': 'Почати з нуля',
  },
  dwcaChooseExtension: {
    'en-us': 'Choose an extension',
    'de-ch': 'Wählen Sie eine Erweiterung',
    'es-es': 'Elige una extensión',
    'fr-fr': 'Choisissez une extension',
    'hr-hr': 'Odaberite proširenje',
    nb: 'Velg en utvidelse',
    'pt-br': 'Escolha uma extensão',
    'ru-ru': 'Выберите расширение',
    'uk-ua': 'Виберіть розширення',
  },
  dwcaChooseTerm: {
    'en-us': 'Choose a term',
    'de-ch': 'Wählen Sie einen Begriff',
    'es-es': 'Elija un término',
    'fr-fr': 'Choisissez un terme',
    'hr-hr': 'Odaberite pojam',
    nb: 'Velg et begrep',
    'pt-br': 'Escolha um termo',
    'ru-ru': 'Выберите термин',
    'uk-ua': 'Виберіть термін',
  },
  dwcaUnmappedTerm: {
    'en-us': 'Unmapped Darwin Core term',
    'de-ch': 'Nicht zugeordneter Darwin-Kernbegriff',
    'es-es': 'Término del núcleo de Darwin no mapeado',
    'fr-fr': 'Terme du noyau darwinien non cartographié',
    'hr-hr': 'Nemapirani pojam Darwinove temeljne osnove',
    nb: 'Ukartlagt Darwin Core-begrep',
    'pt-br': 'Termo não mapeado do Darwin Core',
    'ru-ru': 'Неотображаемый термин Дарвинского ядра',
    'uk-ua': 'Невідображений термін Дарвіна',
  },
  dwcaSaveWithUnmappedFields: {
    'en-us': 'Save with unmapped fields?',
    'de-ch': 'Mit nicht zugeordneten Feldern speichern?',
    'es-es': '¿Guardar con campos no asignados?',
    'fr-fr': 'Enregistrer avec des champs non mappés ?',
    'hr-hr': 'Spremi s nemapiranim poljima?',
    nb: 'Lagre med umodifiserte felt?',
    'pt-br': 'Salvar com campos não mapeados?',
    'ru-ru': 'Сохранить данные с помощью неотображенных полей?',
    'uk-ua': 'Зберегти з незіставленими полями?',
  },
  dwcaSaveWithUnmappedFieldsDescription: {
    'en-us':
      'Any fields that are not mapped to a term will be hidden in the query and not included in the export.',
    'de-ch':
      'Alle Felder, die keinem Begriff zugeordnet sind, werden in der Abfrage ausgeblendet und nicht in den Export einbezogen.',
    'es-es':
      'Los campos que no estén asociados a ningún término quedarán ocultos en la consulta y no se incluirán en la exportación.',
    'fr-fr':
      "Les champs qui ne sont pas associés à un terme seront masqués dans la requête et ne seront pas inclus dans l'exportation.",
    'hr-hr':
      'Sva polja koja nisu mapirana na pojam bit će skrivena u upitu i neće biti uključena u izvoz.',
    nb: 'Alle felt som ikke er tilordnet et begrep, vil bli skjult i spørringen og ikke inkludert i eksporten.',
    'pt-br':
      'Quaisquer campos que não estejam mapeados para um termo serão ocultados na consulta e não serão incluídos na exportação.',
    'ru-ru':
      'Все поля, не сопоставленные с термином, будут скрыты в запросе и не будут включены в экспорт.',
    'uk-ua':
      'Будь-які поля, які не зіставлені з терміном, будуть приховані в запиті та не включені до експорту.',
  },
  dwcaChooseRowType: {
    'en-us': 'Choose a row type',
    'de-ch': 'Wählen Sie einen Zeilentyp aus',
    'es-es': 'Seleccione un tipo de fila',
    'fr-fr': 'Choisissez un type de ligne',
    'hr-hr': 'Odaberite vrstu retka',
    nb: 'Velg en radtype',
    'pt-br': 'Selecione um tipo de linha',
    'ru-ru': 'Выберите тип строки',
    'uk-ua': 'Виберіть тип рядка',
  },
  dwcaChooseQuery: {
    'en-us': 'Choose a query',
    'de-ch': 'Wählen Sie eine Suchanfrage aus',
    'es-es': 'Seleccione una consulta',
    'fr-fr': 'Choisissez une requête',
    'hr-hr': 'Odaberite upit',
    nb: 'Velg en spørring',
    'pt-br': 'Selecione uma consulta',
    'ru-ru': 'Выберите запрос',
    'uk-ua': 'Виберіть запит',
  },
  dwcaNoDefaultOrSaved: {
    'en-us':
      'No {default:string} or saved {query:string} is available for this {extension:string}.',
    'de-ch':
      'Für dieses {extension:string} ist kein {default:string} oder gespeichertes {query:string} verfügbar.',
    'es-es':
      'No hay {default:string} ni {query:string} guardado disponible para este {extension:string}.',
    'fr-fr':
      "Aucun {default:string} ou {query:string} enregistré n'est disponible pour ce {extension:string}.",
    'hr-hr':
      'Za ovaj {extension:string} nije dostupan {default:string} ili spremljeni {query:string}.',
    nb: 'Ingen {default:string} eller lagret {query:string} er tilgjengelig for denne {extension:string}.',
    'pt-br':
      'Nenhum {default:string} ou {query:string} salvo está disponível para este {extension:string}.',
    'ru-ru':
      'Для этого {extension:string} нет доступных {default:string} или сохраненных {query:string} данных.',
    'uk-ua':
      'Для цього {extension:string} немає доступних {default:string} або збережених {query:string}.',
  },
  dwcaChooseTemplateOrQuery: {
    'en-us': 'Choose Template or Query',
    'de-ch': 'Vorlage oder Abfrage auswählen',
    'es-es': 'Seleccione una plantilla o una consulta.',
    'fr-fr': 'Choisissez un modèle ou une requête',
    'hr-hr': 'Odaberite predložak ili upit',
    nb: 'Velg mal eller spørring',
    'pt-br': 'Escolha um modelo ou uma consulta.',
    'ru-ru': 'Выберите шаблон или запрос.',
    'uk-ua': 'Виберіть шаблон або запит',
  },
  dwcaMappingSettings: {
    'en-us': 'Mapping Settings',
    'de-ch': 'Karteneinstellungen',
    'es-es': 'Configuración de mapas',
    'fr-fr': 'Paramètres de cartographie',
    'hr-hr': 'Postavke mapiranja',
    nb: 'Kartleggingsinnstillinger',
    'pt-br': 'Configurações de mapeamento',
    'ru-ru': 'Настройки сопоставления',
    'uk-ua': 'Налаштування картографування',
  },
  dwcaCheckFileNameInSettings: {
    'en-us': 'Check file name in settings',
    'de-ch': 'Überprüfen Sie den Dateinamen in den Einstellungen.',
    'es-es': 'Verificar el nombre del archivo en la configuración',
    'fr-fr': 'Vérifiez le nom du fichier dans les paramètres',
    'hr-hr': 'Provjerite naziv datoteke u postavkama',
    nb: 'Sjekk filnavnet i innstillingene',
    'pt-br': 'Verifique o nome do arquivo nas configurações.',
    'ru-ru': 'Проверьте имя файла в настройках.',
    'uk-ua': "Перевірте ім'я файлу в налаштуваннях",
  },
  dwcaRequiredTermsUnmapped: {
    'en-us': '{count:number} required terms unmapped',
    'de-ch': '{count:number} erforderliche Begriffe nicht zugeordnet',
    'es-es': '{count:number} términos requeridos no asignados',
    'fr-fr': '{count:number} termes requis non mappés',
    'hr-hr': '{count:number} potrebni pojmovi nemapirani',
    nb: '{count:number} obligatoriske termer ikke kartlagt',
    'pt-br': '{count:number} termos obrigatórios não mapeados',
    'ru-ru': '{count:number} необходимые термины не отображены',
    'uk-ua': "{count:number} обов'язкові терміни не зіставлені",
  },
  dwcaRequiredTermUnmapped: {
    'en-us': '1 required term unmapped',
    'de-ch': '1 erforderlicher Begriff nicht zugeordnet',
    'es-es': '1 término requerido no asignado',
    'fr-fr': '1 terme obligatoire non mappé',
    'hr-hr': '1 potreban pojam nije mapiran',
    nb: '1 obligatorisk term ikke kartlagt',
    'pt-br': '1 termo obrigatório não mapeado',
    'ru-ru': '1 обязательный термин не нанесен на карту',
    'uk-ua': "1 обов'язковий термін не зіставлено",
  },
  dwcaTemplates: {
    'en-us': 'Templates',
    'de-ch': 'Vorlagen',
    'es-es': 'Plantillas',
    'fr-fr': 'Modèles',
    'hr-hr': 'Predlošci',
    nb: 'Maler',
    'pt-br': 'Modelos',
    'ru-ru': 'Шаблоны',
    'uk-ua': 'Шаблони',
  },
  dwcaGeneric: {
    'en-us': 'Generic',
    'de-ch': 'Generisch',
    'es-es': 'Genérico',
    'fr-fr': 'Générique',
    'hr-hr': 'Generičko',
    nb: 'Generisk',
    'pt-br': 'Genérico',
    'ru-ru': 'Обычный',
    'uk-ua': 'Загальний',
  },
  dwcaSavedQueries: {
    'en-us': 'Saved Queries',
    'de-ch': 'Gespeicherte Abfragen',
    'es-es': 'Consultas guardadas',
    'fr-fr': 'Requêtes enregistrées',
    'hr-hr': 'Spremljeni upiti',
    nb: 'Lagrede spørringer',
    'pt-br': 'Consultas salvas',
    'ru-ru': 'Сохраненные запросы',
    'uk-ua': 'Збережені запити',
  },
  dwcaAddField: {
    'en-us': 'Add a {query:string} field to begin mapping.',
    'de-ch':
      'Fügen Sie ein {query:string}-Feld hinzu, um mit der Zuordnung zu beginnen.',
    'es-es': 'Agregue un campo {query:string} para comenzar el mapeo.',
    'fr-fr': 'Ajoutez un champ {query:string} pour commencer le mappage.',
    'hr-hr': 'Dodajte polje {query:string} za početak mapiranja.',
    nb: 'Legg til et {query:string}-felt for å starte tilordningen.',
    'pt-br': 'Adicione um campo {query:string} para iniciar o mapeamento.',
    'ru-ru': 'Добавьте поле {query:string}, чтобы начать сопоставление.',
    'uk-ua': 'Додайте поле {query:string}, щоб розпочати зіставлення.',
  },
  dwcaRequiredTerm: {
    'en-us': '{title:string} ({name:string})',
    'de-ch': '{title:string} ({name:string})',
    'es-es': '{title:string} ({name:string})',
    'fr-fr': '{title:string} ({name:string})',
    'hr-hr': '{title:string} ({name:string})',
    nb: '{title:string} ({name:string})',
    'pt-br': '{title:string} ({name:string})',
    'ru-ru': '{title:string} ({name:string})',
    'uk-ua': '{title:string} ({name:string})',
  },
  dwcaTermWithQualifier: {
    'en-us': '{title:string} ({qualifier:string})',
    'de-ch': '{title:string} ({qualifier:string})',
    'es-es': '{title:string} ({qualifier:string})',
    'fr-fr': '{title:string} ({qualifier:string})',
    'hr-hr': '{title:string} ({qualifier:string})',
    nb: '{title:string} ({qualifier:string})',
    'pt-br': '{title:string} ({qualifier:string})',
    'ru-ru': '{title:string} ({qualifier:string})',
    'uk-ua': '{title:string} ({qualifier:string})',
  },
  dwcaMapRequiredTerms: {
    'en-us': 'Map all required terms before saving: {terms:string}',
    'de-ch':
      'Alle erforderlichen Begriffe vor dem Speichern zuordnen: {terms:string}',
    'es-es':
      'Mapea todos los términos necesarios antes de guardar: {terms:string}',
    'fr-fr':
      "Cartographiez tous les termes requis avant d'enregistrer : {terms:string}",
    'hr-hr': 'Mapirajte sve potrebne pojmove prije spremanja: {terms:string}',
    nb: 'Kartlegg alle nødvendige termer før lagring: {terms:string}',
    'pt-br':
      'Mapeie todos os termos necessários antes de salvar: {terms:string}',
    'ru-ru':
      'Перед сохранением сопоставьте все необходимые термины: {terms:string}',
    'uk-ua': 'Зіставте всі необхідні терміни перед збереженням: {terms:string}',
  },
  dwcaMapRequiredTermsHeading: {
    'en-us': 'Map all required terms before saving:',
    'de-ch': 'Alle erforderlichen Begriffe vor dem Speichern zuordnen:',
    'es-es': 'Mapea todos los términos necesarios antes de guardar:',
    'fr-fr': "Identifiez tous les termes requis avant d'enregistrer :",
    'hr-hr': 'Mapirajte sve obavezne pojmove prije spremanja:',
    nb: 'Kartlegg alle nødvendige termer før lagring:',
    'pt-br': 'Mapeie todos os termos necessários antes de salvar:',
    'ru-ru': 'Перед сохранением укажите все необходимые термины:',
    'uk-ua': 'Зіставте всі необхідні терміни перед збереженням:',
  },
  dwcaCore: {
    'en-us': 'Core',
    'de-ch': 'Kern',
    'es-es': 'Centro',
    'fr-fr': 'Cœur',
    'hr-hr': 'Jezgra',
    nb: 'Kjerne',
    'pt-br': 'Essencial',
    'ru-ru': 'Основной',
    'uk-ua': 'Ядро',
  },
} as const);
