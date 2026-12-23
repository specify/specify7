/**
 * Localization for strings that are returned from the back-end. (back-end
 * returns a key, and front-end resolves the key into a string)
 *
 * @module
 */

import { createDictionary } from './utils';

// Refer to "Guidelines for Programmers" in ./README.md before editing this file

export const backEndText = createDictionary({
  dwcaMissingRowType: {
    'en-us': 'Definition is missing a row type.',
    'de-ch': 'In der Definition fehlt ein Zeilentyp.',
    'es-es': 'A la definición le falta un tipo de fila.',
    'fr-fr': 'La définition ne spécifie pas de type de ligne.',
    'hr-hr': 'Definiciji nedostaje tip retka.',
    nb: 'Definisjonen mangler en radtype.',
    'pt-br': 'A definição está incompleta, faltando um tipo de linha.',
    'ru-ru': 'В определении отсутствует тип строки.',
    'uk-ua': 'У визначенні відсутній тип рядка.',
  },
  dwcaMissingQueries: {
    'en-us': "Definition doesn't include any queries.",
    'de-ch': 'Die Definition beinhaltet keine Abfragen.',
    'es-es': 'La definición no incluye ninguna consulta.',
    'fr-fr': 'La définition ne comprend aucune requête.',
    'hr-hr': 'Definicija ne uključuje nikakve upite.',
    nb: 'Definisjonen inkluderer ingen søk.',
    'pt-br': 'A definição não inclui nenhuma consulta.',
    'ru-ru': 'В определение не включены никакие запросы.',
    'uk-ua': 'Визначення не містить жодних запитів.',
  },
  dwcaConflictingFields: {
    'en-us': 'Query definitions have conflicting fields.',
    'de-ch': 'Abfragedefinitionen weisen widersprüchliche Felder auf.',
    'es-es': 'Las definiciones de consulta tienen campos conflictivos.',
    'fr-fr': 'Les définitions de requêtes comportent des champs conflictuels.',
    'hr-hr': 'Definicije upita imaju konfliktna polja.',
    nb: 'Søk-definisjonen har motstridende felt.',
    'pt-br': 'As definições de consulta possuem campos conflitantes.',
    'ru-ru': 'В определениях запросов содержатся конфликтующие поля.',
    'uk-ua': 'Визначення запитів мають конфліктні поля.',
  },
  dwcaMissingIdField: {
    'en-us': "Definition doesn't include id field.",
    'de-ch': 'Die Definition enthält kein ID-Feld.',
    'es-es': 'La definición no incluye el campo id.',
    'fr-fr': "La définition n'inclut pas le champ id.",
    'hr-hr': 'Definicija ne uključuje polje za identifikaciju.',
    nb: 'Definisjonen inkluderer ikke ID-felt.',
    'pt-br': 'A definição não inclui o campo id.',
    'ru-ru': 'В определение не включено поле id.',
    'uk-ua': 'Визначення не містить поля ідентифікатора.',
  },
  dwcaMultipleIdFields: {
    'en-us': 'Definition includes multiple id fields.',
    'de-ch': 'Die Definition umfasst mehrere ID-Felder.',
    'es-es': 'La definición incluye varios campos de identificación.',
    'fr-fr': "La définition comprend plusieurs champs d'identification.",
    'hr-hr': 'Definicija uključuje više polja za identifikaciju.',
    nb: 'Definisjonen inneholder flere ID-felt.',
    'pt-br': 'A definição inclui vários campos de identificação.',
    'ru-ru': 'Определение включает в себя несколько полей идентификатора.',
    'uk-ua': 'Визначення містить кілька полів ідентифікатора.',
  },
  dwcaMissingQueryTableOrFile: {
    'en-us': 'Query is missing its table or file name.',
    'de-ch': 'Die Abfrage hat keinen Tabellen- oder Dateinamen.',
    'es-es': 'La consulta no incluye el nombre de la tabla o del archivo.',
    'fr-fr': 'La requête ne contient pas de nom de table ou de fichier.',
    'hr-hr': 'Upitu nedostaje naziv tablice ili datoteke.',
    nb: 'Søket mangler tabell- eller filnavn.',
    'pt-br': 'A consulta não inclui o nome da tabela ou do arquivo.',
    'ru-ru': 'В запросе отсутствует имя таблицы или файла.',
    'uk-ua': "У запиті відсутнє ім'я таблиці або файлу.",
  },
  dwcaEmptyFileName: {
    'en-us': 'Query file name must not be empty.',
    'de-ch': 'Der Name der Abfragedatei darf nicht leer sein.',
    'es-es': 'El nombre del archivo de consulta no debe estar vacío.',
    'fr-fr': 'Le nom du fichier de requête ne doit pas être vide.',
    'hr-hr': 'Naziv datoteke upita ne smije biti prazan.',
    nb: 'Navnet på søk-filen må ikke være tomt.',
    'pt-br': 'O nome do arquivo de consulta não pode estar vazio.',
    'ru-ru': 'Имя файла запроса не должно быть пустым.',
    'uk-ua': "Ім'я файлу запиту не повинно бути порожнім.",
  },
  dwcaInvalidFileName: {
    'en-us': 'Query file name must be a file name without a path.',
    'de-ch': 'Der Abfragedateiname muss ein Dateiname ohne Pfad sein.',
    'es-es':
      'El nombre del archivo de consulta debe ser un nombre de archivo sin ruta.',
    'fr-fr':
      "Le nom du fichier de requête doit être un nom de fichier sans chemin d'accès.",
    'hr-hr': 'Naziv datoteke upita mora biti naziv datoteke bez putanje.',
    nb: 'Filnavnet på søk-fila må være et filnavn uten sti.',
    'pt-br':
      'O nome do arquivo de consulta deve ser um nome de arquivo sem caminho.',
    'ru-ru': 'Имя файла запроса должно быть именем файла без пути.',
    'uk-ua': "Ім'я файлу запиту має бути іменем файлу без шляху.",
  },
  dwcaInvalidQueryAttributes: {
    'en-us': 'Query contains invalid attributes.',
    'de-ch': 'Die Abfrage enthält ungültige Attribute.',
    'es-es': 'La consulta contiene atributos no válidos.',
    'fr-fr': 'La requête contient des attributs non valides.',
    'hr-hr': 'Upit sadrži nevažeće atribute.',
    nb: 'Søket inneholder ugyldige attributter.',
    'pt-br': 'A consulta contém atributos inválidos.',
    'ru-ru': 'Запрос содержит недопустимые атрибуты.',
    'uk-ua': 'Запит містить недійсні атрибути.',
  },
  dwcaDuplicateCoreIdentifier: {
    'en-us':
      'The core query returned duplicate {identifierTerm:string} values. Each core row must have a unique {identifierTerm:string}.',
    'de-ch':
      'Die Kernabfrage lieferte doppelte {identifierTerm:string}-Werte. Jede Kernzeile muss einen eindeutigen {identifierTerm:string}-Wert aufweisen.',
    'es-es':
      'La consulta principal devolvió valores duplicados {identifierTerm:string}. Cada fila principal debe tener un {identifierTerm:string} único.',
    'fr-fr':
      'La requête principale a renvoyé des valeurs {identifierTerm:string} en double. Chaque ligne principale doit avoir une valeur {identifierTerm:string} unique.',
    'hr-hr':
      'Osnovni upit vratio je duplicirane vrijednosti {identifierTerm:string}. Svaki osnovni redak mora imati jedinstvenu vrijednost {identifierTerm:string}.',
    nb: 'Kjernesøket returnerte dupliserte {identifierTerm:string}-verdier. Hver kjernerad må ha en unik {identifierTerm:string}.',
    'pt-br':
      'A consulta principal retornou valores {identifierTerm:string} duplicados. Cada linha principal deve ter um {identifierTerm:string} único.',
    'ru-ru':
      'Основной запрос вернул повторяющиеся значения {identifierTerm:string}. Каждая основная строка должна иметь уникальное значение {identifierTerm:string}.',
    'uk-ua':
      'Основний запит повернув дублікати значень {identifierTerm:string}. Кожен основний рядок повинен мати унікальний {identifierTerm:string}.',
  },
  dwcaOneCoreRequired: {
    'en-us': 'Definition must include exactly one core.',
    'de-ch': 'Die Definition muss genau einen Kern enthalten.',
    'es-es': 'La definición debe incluir exactamente un núcleo.',
    'fr-fr': 'La définition doit comporter exactement un core.',
    'hr-hr': 'Definicija mora uključivati točno jednu jezgru.',
    nb: 'Definisjonen må inneholde nøyaktig én kjerne.',
    'pt-br': 'A definição deve incluir exatamente um núcleo.',
    'ru-ru': 'Определение должно включать ровно одно ядро.',
    'uk-ua': 'Визначення повинно містити рівно одне ядро.',
  },
  dwcaInvalidCoreIdentifier: {
    'en-us':
      'The core identifier must use the identifier term for its core row type.',
    'de-ch':
      'Der Kernbezeichner muss den Bezeichnerbegriff für seinen Kernzeilentyp verwenden.',
    'es-es':
      'El identificador principal debe utilizar el término de identificador para su tipo de fila principal.',
    'fr-fr':
      "L'identifiant principal doit utiliser le terme d'identifiant correspondant à son type de ligne principal.",
    'hr-hr':
      'Osnovni identifikator mora koristiti termin identifikatora za svoj tip osnovnog retka.',
    nb: 'Kjerneidentifikatoren må bruke identifikatortermen for sin kjerneradtype.',
    'pt-br':
      'O identificador principal deve usar o termo identificador para seu tipo de linha principal.',
    'ru-ru':
      'Основной идентификатор должен использовать термин идентификатора для своего основного типа строки.',
    'uk-ua':
      'Основний ідентифікатор повинен використовувати термін ідентифікатора для свого типу основного рядка.',
  },
  dwcaMissingCoreFieldTerm: {
    'en-us': 'Every displayed core field must have a term.',
    'de-ch': 'Jedes angezeigte Kernfeld muss einen Begriff enthalten.',
    'es-es': 'Cada campo principal que se muestre debe tener un término.',
    'fr-fr': 'Chaque champ principal affiché doit comporter un terme.',
    'hr-hr': 'Svako prikazano osnovno polje mora imati pojam.',
    nb: 'Hvert viste kjernefelt må ha en term.',
    'pt-br': 'Cada campo principal exibido deve ter um termo.',
    'ru-ru': 'Каждое отображаемое основное поле должно содержать термин.',
    'uk-ua': 'Кожне відображене основне поле повинно мати термін.',
  },
  dwcaInvalidExtensionIdentifier: {
    'en-us': 'Every extension identifier must use the core identifier term.',
    'de-ch': 'Jeder Erweiterungsbezeichner muss den Kernbezeichner verwenden.',
    'es-es':
      'Cada identificador de extensión debe utilizar el término del identificador principal.',
    'fr-fr':
      "Chaque identifiant d'extension doit utiliser le terme d'identifiant principal.",
    'hr-hr':
      'Svaki identifikator proširenja mora koristiti termin osnovnog identifikatora.',
    nb: 'Alle utvidelsesidentifikatorer må bruke kjerneidentifikatortermen.',
    'pt-br':
      'Cada identificador de extensão deve usar o termo do identificador principal.',
    'ru-ru':
      'Для каждого идентификатора расширения необходимо использовать основной идентификатор.',
    'uk-ua':
      'Кожен ідентифікатор розширення повинен використовувати термін основного ідентифікатора.',
  },
  dwcaMissingExtensionFieldTerm: {
    'en-us': 'Every displayed extension field must have a term.',
    'de-ch': 'Jedes angezeigte Erweiterungsfeld muss einen Begriff enthalten.',
    'es-es': 'Cada campo de extensión que se muestre debe tener un término.',
    'fr-fr': "Chaque champ d'extension affiché doit comporter un terme.",
    'hr-hr': 'Svako prikazano polje za proširenje mora imati pojam.',
    nb: 'Hvert viste utvidelsesfelt må ha en term.',
    'pt-br': 'Cada campo de extensão exibido deve ter um termo.',
    'ru-ru': 'Каждое отображаемое поле расширения должно содержать термин.',
    'uk-ua': 'Кожне відображене поле розширення має містити термін.',
  },
  dwcaInvalidXml: {
    'en-us': 'Definition is not valid XML.',
    'de-ch': 'Die Definition ist kein gültiges XML.',
    'es-es': 'La definición no es XML válido.',
    'fr-fr': "La définition n'est pas un XML valide.",
    'hr-hr': 'Definicija nije valjani XML.',
    nb: 'Definisjonen er ikke gyldig XML.',
    'pt-br': 'A definição não é um XML válido.',
    'ru-ru': 'Определение не является допустимым XML-файлом.',
    'uk-ua': 'Визначення не є дійсним XML.',
  },
  dwcaInvalidDefinitionAttributes: {
    'en-us': 'Definition contains invalid query attributes.',
    'de-ch': 'Die Definition enthält ungültige Abfrageattribute.',
    'es-es': 'La definición contiene atributos de consulta no válidos.',
    'fr-fr': 'La définition contient des attributs de requête invalides.',
    'hr-hr': 'Definicija sadrži nevažeće atribute upita.',
    nb: 'Definisjonen inneholder ugyldige søk-attributter.',
    'pt-br': 'A definição contém atributos de consulta inválidos.',
    'ru-ru': 'Определение содержит недопустимые атрибуты запроса.',
    'uk-ua': 'Визначення містить недійсні атрибути запиту.',
  },
  dwcaIncorrectBaseTable: {
    'en-us':
      'All Darwin Core queries must use the base table associated with the core row type.',
    'de-ch':
      'Alle Darwin Core-Abfragen müssen die Basistabelle verwenden, die dem Core-Zeilentyp zugeordnet ist.',
    'es-es':
      'Todas las consultas de Darwin Core deben usar la tabla base asociada con el tipo de fila principal.',
    'fr-fr':
      'Toutes les requêtes Darwin Core doivent utiliser la table de base associée au type de ligne principal.',
    'hr-hr':
      'Svi Darwin Core upiti moraju koristiti osnovnu tablicu povezanu s tipom osnovnog retka.',
    nb: 'Alle Darwin Core-søk må bruke basistabellen som er knyttet til kjerneradtypen.',
    'pt-br':
      'Todas as consultas do Darwin Core devem usar a tabela base associada ao tipo de linha principal.',
    'ru-ru':
      'Все запросы к Darwin Core должны использовать базовую таблицу, связанную с основным типом строки.',
    'uk-ua':
      "Усі запити Darwin Core повинні використовувати базову таблицю, пов'язану з типом основного рядка.",
  },
  dwcaReservedFileName: {
    'en-us': 'Query file name is reserved for archive metadata.',
    'de-ch': 'Der Abfragedateiname ist für Archivmetadaten reserviert.',
    'es-es':
      'El nombre del archivo de consulta está reservado para los metadatos del archivo.',
    'fr-fr':
      "Le nom du fichier de requête est réservé aux métadonnées d'archive DwC.",
    'hr-hr': 'Naziv datoteke upita rezerviran je za metapodatke arhive.',
    nb: 'Filnavnet på søk-fila er reservert for arkivmetadata.',
    'pt-br':
      'O nome do arquivo de consulta é reservado para metadados do arquivo.',
    'ru-ru': 'Имя файла запроса зарезервировано для метаданных архива.',
    'uk-ua': "Ім'я файлу запиту зарезервовано для метаданих архіву.",
  },
  dwcaDuplicateFileName: {
    'en-us': 'Archive queries must have unique file names.',
    'de-ch': 'Archivabfragen müssen eindeutige Dateinamen haben.',
    'es-es': 'Las consultas de archivo deben tener nombres de archivo únicos.',
    'fr-fr':
      "Les requêtes d'archives DwC doivent avoir des noms de fichiers uniques.",
    'hr-hr': 'Upiti za arhiviranje moraju imati jedinstvena imena datoteka.',
    nb: 'Arkiv-søk må ha unike filnavn.',
    'pt-br': 'As consultas de arquivo devem ter nomes de arquivo exclusivos.',
    'ru-ru':
      'В архивных запросах необходимо использовать уникальные имена файлов.',
    'uk-ua': 'Запити до архівування повинні мати унікальні імена файлів.',
  },
  failedParsingBoolean: {
    'en-us':
      'value "{value:string}" is not a valid boolean. Use 1, 0, True, False, Yes, No, or their localized equivalents.',
    'ru-ru':
      'значение "{value:string}" не является логическим. Используйте 1, 0, True, False, Yes, No или их локализованные варианты.',
    'es-es':
      'el valor "{value:string}" no es un booleano válido. Use 1, 0, True, False, Yes, No o sus equivalentes localizados.',
    'fr-fr':
      'La valeur "{value:string}" n’est pas un booléen valide. Utilisez 1, 0, True, False, Yes, No ou leurs équivalents localisés.',
    'uk-ua':
      'значення "{value:string}" не є логічним. Використовуйте 1, 0, True, False, Yes, No або їх локалізовані варіанти.',
    'de-ch':
      'Der Wert "{value:string}" ist kein gültiger boolescher Wert. Verwenden Sie 1, 0, True, False, Yes, No oder die lokalisierten Entsprechungen.',
    'pt-br':
      'O valor "{value:string}" não é um booleano válido. Use 1, 0, True, False, Yes, No ou seus equivalentes localizados.',
    'hr-hr':
      'vrijednost "{value:string}" nije valjana logička vrijednost. Upotrijebite 1, 0, True, False, Yes, No ili njihove lokalizirane ekvivalente.',
    nb: 'Verdien «{value:string}» er ikke en gyldig boolsk verdi. Bruk 1, 0, True, False, Yes, No eller de lokaliserte tilsvarende verdiene.',
  },
  failedParsingDecimal: {
    'en-us': 'value "{value:string}" is not a valid decimal value',
    'ru-ru': 'значение "{value:string}" не является допустимым чеслом',
    'es-es': 'El valor "{value:string}" no es un valor decimal válido',
    'fr-fr': 'valeur "{value:string}" n\'est pas une valeur décimale valide',
    'uk-ua': 'значення "{value:string}" не є дійсним цілим числом',
    'de-ch': '"{value:string}" ist kein gültiger Dezimalwert',
    'pt-br': 'O valor "{value:string}" não é um valor decimal válido.',
    'hr-hr': 'vrijednost "{value:string}" nije valjana decimalna vrijednost',
    nb: 'Verdien «{value:string}» er ikke en gyldig desimalverdi',
  },
  failedParsingFloat: {
    'en-us': 'value "{value:string}" is not a valid floating point value',
    'ru-ru':
      'значение "{value:string}" не является допустимым числом с плавающей точкой',
    'es-es': 'El valor "{value:string}" no es un valor de coma flotante válido',
    'fr-fr':
      'valeur "{value:string}" n\'est pas une valeur à virgule flottante valide',
    'uk-ua': 'значення "{value:string}" не є раціональним числом',
    'de-ch': '"{value:string}" ist kein gültiger Gleitkommawert',
    'pt-br':
      'O valor "{value:string}" não é um valor de ponto flutuante válido.',
    'hr-hr':
      'vrijednost "{value:string}" nije valjana vrijednost s pomičnim zarezom',
    nb: 'Verdien «{value:string}» er ikke en gyldig flyttallverdi',
  },
  failedParsingPickList: {
    'en-us':
      '{value:string} is not a legal value in this picklist field.\n\nClick on the arrow to choose among available options.',
    'ru-ru':
      '{value:string} не является допустимым значением в этом списке.\n\nНажмите на стрелку, чтобы выбрать один из доступных вариантов.',
    'es-es':
      '{value:string} no es un valor legal en este campo de lista de selección.\n\nHaga clic en la flecha para elegir entre las opciones disponibles.',
    'fr-fr':
      "{value:string} n'est pas une valeur acceptée dans cette liste à choix.\n\nCliquez sur la flèche pour choisir parmi les options disponibles.",
    'uk-ua':
      '{value:string} не є допустимим значенням у цьому полі списку вибору.\n\nНатисніть на стрілку, щоб вибрати серед доступних варіантів.',
    'de-ch':
      '{value:string} ist in diesem Auswahllistenfeld kein gültiger Wert.\n\nKlicken Sie auf den Pfeil, um eine der verfügbaren Optionen auszuwählen.',
    'pt-br':
      '{value:string} não é um valor válido neste campo de lista de opções.\n\nClique na seta para escolher entre as opções disponíveis.',
    'hr-hr':
      '{value:string} nije dopuštena vrijednost u ovom polju s popisa za odabir.\n\nKliknite na strelicu za odabir između dostupnih opcija.',
    nb: '{value:string} er ikke en lovlig verdi i dette plukklistefeltet.\n\nKlikk på pilen for å velge blant tilgjengelige alternativer.',
  },
  failedParsingAgentType: {
    comment: `
      Example: bad agent type: "ab". Expected one of "Person", "Group" or
      "Organization"
    `,
    'en-us':
      'bad {agentTypeField:string}: "{badType:string}". Expected one of {validTypes:string}',
    'ru-ru':
      'неверный {agentTypeField:string}: "{badType:string}". Ожидается один из {validTypes:string}',
    'es-es':
      'malo {agentTypeField:string}: "{badType:string}". Se esperaba uno de {validTypes:string}',
    'fr-fr':
      '{agentTypeField:string} non valide : "{badType:string}". L\'un des {validTypes:string} est attendu',
    'uk-ua':
      'поганий {agentTypeField:string}: "{badType:string}". Очікується один із {validTypes:string}',
    'de-ch':
      'Fehlerhaft {agentTypeField:string}: "{badType:string}". Erwartet wurde einer der Werte {validTypes:string}.',
    'pt-br':
      'ruim {agentTypeField:string}: "{badType:string}". Esperava-se um de {validTypes:string}',
    'hr-hr':
      'loše {agentTypeField:string}: "{badType:string}". Očekivano jedno od {validTypes:string}',
    nb: 'dårlig {agentTypeField:string}: "{badType:string}". Forventet en av {validTypes:string}',
  },
  pickListValueTooLong: {
    'en-us':
      'value from {pickListTable:string} {pickList:string} longer than the max of {maxLength:number|formatted} for field',
    'ru-ru':
      'значение из {pickListTable:string} {pickList:string} длиннее максимального значения {maxLength:number|formatted} для поля',
    'es-es':
      'valor de {pickListTable:string} {pickList:string} más largo que el máximo de {maxLength:number|formatted} para el campo',
    'fr-fr':
      'valeur de {pickListTable:string} {pickList:string} plus longue que le maximum de {maxLength:number|formatted} pour le champ',
    'uk-ua':
      'значення з {pickListTable:string} {pickList:string} довше, ніж максимальне значення {maxLength:number|formatted} для поля',
    'de-ch':
      'Wert von {pickListTable:string} {pickList:string} länger als das Maximum von {maxLength:number|formatted} für Feld',
    'pt-br':
      'valor de {pickListTable:string} {pickList:string} maior que o máximo de {maxLength:number|formatted} para o campo',
    'hr-hr':
      'vrijednost iz {pickListTable:string} {pickList:string} dulja od maksimuma od {maxLength:number|formatted} za polje',
    nb: 'verdi fra {pickListTable:string} {pickList:string} lengre enn maksimumsverdien på {maxLength:number|formatted} for feltet',
  },
  valueTooLong: {
    'en-us':
      'value must not have length greater than {maxLength:number|formatted}',
    'ru-ru': 'значение не должно быть длиннее {maxLength:number|formatted}',
    'es-es':
      'el valor no debe tener una longitud mayor que {maxLength:number|formatted}',
    'fr-fr':
      'la valeur ne doit pas avoir une longueur supérieure à {maxLength:number|formatted}',
    'uk-ua':
      'довжина значення не повинна перевищувати {maxLength:number|formatted}',
    'de-ch':
      'Der Wert darf nicht länger als {maxLength:number|formatted} sein.',
    'pt-br':
      'O valor não deve ter comprimento maior que {maxLength:number|formatted}',
    'hr-hr':
      'vrijednost ne smije imati duljinu veću od {maxLength:number|formatted}',
    nb: 'Verdien må ikke ha en lengde som er større enn {maxLength:number|formatted}',
  },
  invalidYear: {
    'en-us': 'date value must contain four digit year: {value:string}',
    'ru-ru':
      'значение даты должно содержать четырехзначный год: {value:string}',
    'es-es':
      'el valor de fecha debe contener el año de cuatro dígitos: {value:string}',
    'fr-fr':
      "la valeur de la date doit contenir quatre chiffres pour l'année {value:string}",
    'uk-ua': 'дата має містити чотири цифри року: {value:string}',
    'de-ch':
      'Der Datumswert muss die vierstellige Jahreszahl enthalten: {value:string}',
    'pt-br':
      'O valor da data deve conter o ano com quatro dígitos: {value:string}',
    'hr-hr':
      'Vrijednost datuma mora sadržavati četiri znamenke godine: {value:string}',
    nb: 'dato må inneholde fire sifre i året: {value:string}',
  },
  badDateFormat: {
    'en-us': 'bad date value: {value:string}. expected: {format:string}',
    'ru-ru':
      'неверное значение даты: {value:string}. ожидается: {format:string}',
    'es-es':
      'valor de fecha incorrecto: {value:string}. se esperaba: {format:string}',
    'fr-fr':
      'valeur de date invalide : {value:string}. {format:string} est attendu',
    'uk-ua':
      'неправильне значення дати: {value:string}. очікуваний формат: {format:string}',
    'de-ch':
      'Ungültiger Datumswert: {value:string}. Erwartet: {format:string}.',
    'pt-br':
      'Valor de data inválido: {value:string}. Esperado: {format:string}',
    'hr-hr':
      'loša vrijednost datuma: {value:string}. očekivano: {format:string}',
    nb: 'ugyldig datoverdi: {value:string}. forventet: {format:string}',
  },
  coordinateBadFormat: {
    'en-us': 'bad latitude or longitude value: {value:string}',
    'ru-ru': 'неверное значение широты или долготы: {value:string}',
    'es-es': 'valor de latitud o longitud incorrecto: {value:string}',
    'fr-fr':
      'mauvaise valeur pour la latitude ou la longitude : {value:string}',
    'uk-ua': 'неправильне значення широти або довготи: {value:string}',
    'de-ch': 'Ungültiger Breiten- oder Längengradwert: {value:string}',
    'pt-br': 'Valor de latitude ou longitude inválido: {value:string}',
    'hr-hr': 'loša vrijednost geografske širine ili dužine: {value:string}',
    nb: 'Ugyldig verdi for breddegrad eller lengdegrad: {value:string}',
  },
  latitudeOutOfRange: {
    'en-us': 'latitude must be between -90 and 90. Actual: {value:string}',
    'ru-ru': 'широта должна быть между -90 и 90. Фактически: {value:string}',
    'es-es': 'la latitud debe estar entre -90 y 90. Actual: {value:string}',
    'fr-fr':
      'la latitude doit être comprise entre -90 et 90. Actuellement : {value:string}',
    'uk-ua': 'широта має бути між -90 і 90. Поточна: {value:string}',
    'de-ch':
      'Der Breitengrad muss zwischen -90 und 90 liegen. Tatsächlich: {value:string}',
    'pt-br': 'A latitude deve estar entre -90 e 90. Valor real: {value:string}',
    'hr-hr':
      'Zemljopisna širina mora biti između -90 i 90. Stvarno: {value:string}',
    nb: 'breddegrad må være mellom -90 og 90. Faktisk: {value:string}',
  },
  longitudeOutOfRange: {
    'en-us': 'longitude must be between -180 and 180. Actual: {value:string}',
    'ru-ru': 'долгота должна быть между -180 и 180. Фактически: {value:string}',
    'es-es': 'la longitud debe estar entre -180 y 180. Actual: {value:string}',
    'fr-fr':
      'la longitude doit être comprise entre -180 et 180. Actuellement : {value:string}',
    'uk-ua': 'довгота має бути між -180 і 180. Поточна: {value:string}',
    'de-ch':
      'Der Längengrad muss zwischen -180 und 180 liegen. Tatsächlich: {value:string}',
    'pt-br':
      'A longitude deve estar entre -180 e 180. Valor real: {value:string}',
    'hr-hr':
      'Geografska dužina mora biti između -180 i 180. Stvarna: {value:string}',
    nb: 'Lengdegrad må være mellom -180 og 180. Faktisk: {value:string}',
  },
  formatMismatch: {
    'en-us': 'value {value:string} does not match formatter {formatter:string}',
    'de-ch':
      'Der Wert {value:string} stimmt nicht mit dem Formatierer {formatter:string} überein.',
    'es-es':
      'El valor {value:string} no coincide con el formateador {formatter:string}',
    'fr-fr':
      'la valeur {value:string} ne correspond pas au formateur {formatter:string}',
    'ru-ru':
      'Значение {value:string} не соответствует форматтеру {formatter:string}',
    'uk-ua': 'значення {value:string} не відповідає формату {formatter:string}',
    'pt-br':
      'O valor {value:string} não corresponde ao formatador {formatter:string}',
    'hr-hr':
      'vrijednost {value:string} ne odgovara formateru {formatter:string}',
    nb: 'Verdien {value:string} samsvarer ikke med forventet formatering {formatter:string}',
  },
  invalidPartialRecord: {
    'en-us': 'this field must be empty if {column:string} is empty',
    'ru-ru': 'это поле должно быть пустым, если {column:string} пусто',
    'es-es': 'este campo debe estar vacío si {column:string} está vacío',
    'fr-fr': 'ce champ doit être vide si {column:string} est vide',
    'uk-ua': 'це поле має бути порожнім, якщо {column:string} є порожнім',
    'de-ch': 'Dieses Feld muss leer sein, wenn {column:string} leer ist.',
    'pt-br': 'Este campo deve estar vazio se {column:string} estiver vazio.',
    'hr-hr': 'Ovo polje mora biti prazno ako je {column:string} prazno',
    nb: 'Dette feltet må være tomt hvis {column:string} er tomt',
  },
  fieldRequiredByUploadPlan: {
    'en-us': 'field is required by upload plan mapping',
    'ru-ru': 'поле обязательно для загрузки плана',
    'es-es': 'el campo es obligatorio para la asignación del plan de mapeo',
    'fr-fr': 'Ce champ est obligatoire pour le plan de téléchargement choisi',
    'uk-ua': 'це поле є обов’язковим (згідно з визначенням)',
    'de-ch': 'Das Feld ist für die Upload-Planzuordnung erforderlich.',
    'pt-br': 'Este campo é obrigatório para o mapeamento do plano de upload.',
    'hr-hr': 'polje je obavezno za mapiranje plana prijenosa',
    nb: 'feltet er obligatorisk for opplasting av plan tilordning',
  },
  invalidTreeStructure: {
    'en-us': 'There are multiple "Uploaded" placeholder values in the tree!',
    'ru-ru': 'В дереве есть несколько веток с именем "Uploaded"!',
    'es-es':
      '¡Hay varios valores de marcador de posición "Subidos" en el árbol!',
    'fr-fr':
      "Il y a plusieurs valeurs de remplacement « téléchargées» dans l'arborescence !",
    'uk-ua': 'У дереві є кілька вузлів з назвою "Uploaded"!',
    'de-ch': 'Im Baum gibt es mehrere Platzhalterwerte für „Hochgeladen“!',
    'pt-br': 'Existem vários valores de espaço reservado "Enviado" na árvore!',
    'hr-hr':
      'U stablu postoji više vrijednosti rezerviranog mjesta "Preneseno"!',
    nb: 'Det finnes flere plassholderverdier for «Opplastede» i treet!',
  },
  missingRequiredTreeParent: {
    'en-us':
      'Missing or unmapped required tree parent rank value for "{names:string}".',
    'ru-ru':
      'Отсутствует или не сопоставлено необходимое значение родительского ранга для дерева "{names:string}".',
    'es-es':
      'Falta o no está asignado el valor requerido del rango del padre en el árbol para "{names:string}".',
    'fr-fr':
      "Valeur de classement parent de l'arborescence requise manquante ou non mappée pour « {names:string} ».",
    'uk-ua':
      'Відсутнє або не зіставлене необхідне значення батьківського рангу дерева для "{names:string}".',
    'de-ch':
      'Fehlender oder nicht zugeordneter erforderlicher Rang des übergeordneten Baums für "{names:string}".',
    'pt-br':
      'Valor de classificação de árvore pai obrigatório ausente ou não mapeado para "{names:string}".',
    'hr-hr':
      'Nedostaje ili nije mapirana obavezna vrijednost ranga roditeljskog stabla za "{names:string}".',
    nb: 'Manglende eller ikke-tilordnet obligatorisk nivå-verdi for foreldretre for «{names:string}».',
  },
  showTraceback: {
    'en-us': 'Show Traceback',
    'es-es': 'Mostrar seguimiento',
    'fr-fr': 'Afficher le traçage',
    'ru-ru': 'Показать обратную ссылку',
    'uk-ua': 'Показати помилку',
    'de-ch': 'Traceback anzeigen',
    'pt-br': 'Mostrar rastreamento',
    'hr-hr': 'Prikaži povratno praćenje',
    nb: 'Vis tilbakesporing',
  },
  fieldNotUnique: {
    'en-us': '{tableName:string} must have unique {fieldName:string}',
    'es-es': '{tableName:string} debe tener un {fieldName:string} único',
    'fr-fr':
      '{tableName:string} doit avoir une valeur unique {fieldName:string}',
    'ru-ru': '{tableName:string} должен иметь уникальный {fieldName:string}',
    'uk-ua': '{tableName:string} має мати унікальний {fieldName:string}',
    'de-ch': '{tableName:string} muss ein eindeutiges {fieldName:string} haben',
    'pt-br': '{tableName:string} deve ter {fieldName:string} único',
    'hr-hr': '{tableName:string} mora imati jedinstveni {fieldName:string}',
    nb: '{tableName:string} må ha en unik {fieldName:string}',
  },
  childFieldNotUnique: {
    'en-us':
      '{tableName:string} must have unique {fieldName:string} in {parentField:string}',
    'es-es':
      '{tableName:string} debe tener un {fieldName:string} único en {parentField:string}',
    'fr-fr':
      '{tableName:string} doit avoir un {fieldName:string} unique dans {parentField:string}',
    'ru-ru':
      '{tableName:string} должен иметь уникальный {fieldName:string} в {parentField:string}',
    'uk-ua':
      '{tableName:string} повинен мати унікальний "{fieldName:string}" у "{parentField:string}"',
    'de-ch':
      '{tableName:string} muss ein eindeutiges {fieldName:string} in {parentField:string} enthalten.',
    'pt-br':
      '{tableName:string} deve ter {fieldName:string} único em {parentField:string}',
    'hr-hr':
      '{tableName:string} mora imati jedinstveni {fieldName:string} u {parentField:string}',
    nb: '{tableName:string} må ha unik {fieldName:string} i {parentField:string}',
  },
  conflictingRecordIds: {
    'en-us': 'Conflicting record IDs: {ids:string}',
    'de-ch': 'Konfliktierende Datensatz-IDs: {ids:string}',
    'es-es': 'Identificadores de registro conflictivos: {ids:string}',
    'fr-fr': "Identifiants d'enregistrement en conflit : {ids:string}",
    'hr-hr': 'Konfliktni ID-ovi zapisa: {ids:string}',
    nb: 'Konfliktende post-ID-er: {ids:string}',
    'pt-br': 'IDs de registro conflitantes: {ids:string}',
    'ru-ru': 'Конфликтующие идентификаторы записей: {ids:string}',
    'uk-ua': 'Конфліктуючі ідентифікатори записів: {ids:string}',
  },
  deletingTreeRoot: {
    'en-us': 'Can not delete root level tree definition item',
    'es-es':
      'No se puede eliminar la definición del elemento de nivel raíz del árbol',
    'fr-fr': "Impossible de supprimer l'élément racine de l'arbre",
    'ru-ru': 'Невозможно удалить элемент определения дерева корневого уровня.',
    'uk-ua': 'Неможливо видалити корінь дерева',
    'de-ch': 'Definitionselement der Wurzelstruktur kann nicht gelöscht werden',
    'pt-br':
      'Não é possível excluir o item de definição da árvore de nível raiz.',
    'hr-hr':
      'Ne može se izbrisati stavka definicije stabla na korijenskoj razini',
    nb: 'Kan ikke slette definisjonselementet på rotnivåtreet',
  },
  nodeParentInvalidRank: {
    'en-us': "Tree node's parent has rank greater than itself",
    'es-es': 'El padre de un nodo del árbol tiene un rango mayor que él mismo',
    'fr-fr': "Le parent du nœud d'arbre a un rang supérieur à lui-même",
    'ru-ru':
      'Родительский узел дерева имеет ранг выше, чем сам родительский узел.',
    'uk-ua': 'Батько вузла дерева має ранг, вищий за нього самого',
    'de-ch':
      'Der übergeordnete Knoten des Baumknotens hat einen höheren Rang als er selbst.',
    'pt-br':
      'O nó pai da árvore tem uma classificação maior que a sua própria.',
    'hr-hr': 'Roditelj čvora stabla ima veći rang od samog sebe',
    nb: 'Trenodens foreldre-node har et høyere nivå enn seg selv',
  },
  nodeChildrenInvalidRank: {
    'en-us': "Tree node's rank is greater than some of its children",
    'es-es':
      'El rango de un nodo del árbol es mayor que el de alguno de sus hijos',
    'fr-fr':
      "Le rang du nœud d'arbre est supérieur à celui de certains de ses enfants",
    'ru-ru': 'Ранг узла дерева выше, чем у некоторых его дочерних узлов.',
    'uk-ua': 'Ранг вузла дерева більший, ніж у деяких його дочірніх вузлів',
    'de-ch':
      'Der Rang des Baumknotens ist höher als der einiger seiner Kinder.',
    'pt-br':
      'A classificação do nó da árvore é maior que a de alguns de seus filhos.',
    'hr-hr': 'Rang čvora stabla je veći od ranga nekih njegovih potomaka',
    nb: 'Trenodens nivå er høyere enn noen av de underliggende',
  },
  nodeOperationToSynonymizedParent: {
    'en-us':
      '{operation:string} node "{nodeName:string}" to synonymized parent "{parentName:string}"',
    'es-es':
      '{operation:string} nodo "{nodeName:string}" al padre sinonimizado "{parentName:string}"',
    'fr-fr':
      '{operation:string} nœud "{nodeName:string}" vers parent synonymisé "{parentName:string}"',
    'uk-ua':
      '{operation:string} вузол "{nodeName:string}" до синонімічного батьківського елемента "{parentName:string}"',
    'de-ch':
      '{operation:string} Knoten "{nodeName:string}" zum synonymisierten Elternknoten "{parentName:string}"',
    'ru-ru':
      '{operation:string} узел "{nodeName:string}" к синонимизированному родительскому "{parentName:string}"',
    'pt-br':
      '{operation:string} nó "{nodeName:string}" para pai sinonimizado "{parentName:string}"',
    'hr-hr':
      'Čvor {operation:string} "{nodeName:string}" u sinonimizirani nadređeni "{parentName:string}"',
    nb: '{operation:string}-noden «{nodeName:string}» til den synonymiserte overordnede noden «{parentName:string}»',
  },
  nodeSynonymizeToSynonymized: {
    'en-us':
      'Synonymizing "{nodeName:string}" to synonymized node "{intoName:string}"',
    'es-es':
      'Sinonimizando "{nodeName:string}" al nodo sinonimizado "{intoName:string}"',
    'fr-fr':
      'Synonymisation de "{nodeName:string}" vers le nœud synonymisé : "{intoName:string}"',
    'ru-ru':
      'Синонимизация "{nodeName:string}" в синонимизированный узел "{intoName:string}"',
    'uk-ua':
      'Синонімізація "{nodeName:string}" до синоніма "{intoName:string}"',
    'de-ch':
      'Synonymisierung von "{nodeName:string}" zu synonymisiertem Knoten "{intoName:string}"',
    'pt-br':
      'Sinônimos de "{nodeName:string}" para o nó sinonimizado "{intoName:string}"',
    'hr-hr':
      'Sinonimiziranje "{nodeName:string}" za sinonimizirani čvor "{intoName:string}"',
    nb: 'Synonymisering av «{nodeName:string}» til den synonymiserte noden «{intoName:string}»',
  },
  nodeSynonimizeWithChildren: {
    'en-us': 'Synonymizing node "{nodeName:string}" which has children',
    'es-es': 'Sinonimizando el nodo "{nodeName:string}" que tiene hijos',
    'fr-fr': 'Synonymisation de "{nodeName:string}" qui a des enfants',
    'ru-ru': 'Синонимизирующий узел "{nodeName:string}", имеющий дочерние узлы',
    'uk-ua': 'Синонімується вузол "{nodeName:string}", який має дітей',
    'de-ch': 'Synonymisierender Knoten "{nodeName:string}", der Kinder hat',
    'pt-br': 'Sinônimo do nó "{nodeName:string}" que possui filhos',
    'hr-hr': 'Sinonimizirajući čvor "{nodeName:string}" koji ima djecu',
    nb: 'Synonymiserende node «{nodeName:string}» som har underordnede',
  },
  badTreeStructureInvalidRanks: {
    'en-us':
      'Bad Tree Structure: Found {badRanks:number|formatted} cases where node rank is not greater than its parent',
    'es-es':
      'Estructura de árbol incorrecta: se encontraron {badRanks:number|formatted} casos en los que el rango del nodo no es mayor que el de su padre',
    'fr-fr':
      "Mauvaise structure d'arborescence trouvée, {badRanks:number|formatted} cas où le rang du nœud n'est pas supérieur à celui de son parent",
    'ru-ru':
      'Неправильная структура дерева: обнаружено {badRanks:number|formatted} случаев, когда ранг узла не превышает ранг его родителя.',
    'uk-ua':
      'Погана структура дерева: знайдено {badRanks:number|formatted} випадків, коли ранг вузла не перевищує його батьківського рівня',
    'de-ch':
      'Fehlerhafte Baumstruktur: Es wurden {badRanks:number|formatted} Fälle gefunden, in denen der Rang eines Knotens nicht größer ist als der seines Elternknotens.',
    'pt-br':
      'Estrutura de árvore ruim: Encontrados {badRanks:number|formatted} casos em que a classificação do nó não é maior que a do seu pai.',
    'hr-hr':
      'Loša struktura stabla: Pronađeno je {badRanks:number|formatted} slučajeva gdje rang čvora nije veći od njegovog roditelja',
    nb: 'Dårlig trestruktur: Fant {badRanks:number|formatted} tilfeller der node-nivå ikke er høyere enn den overordnede',
  },
  invalidNodeType: {
    'en-us':
      'Unexpected type of node "{node:string}" during {operation:string}. Expected "{nodeModel:string}"',
    'es-es':
      'Tipo de nodo inesperado "{node:string}" durante {operation:string}. Se esperaba "{nodeModel:string}"',
    'fr-fr':
      'Type inattendu de nœud "{node:string}" pendant {operation:string}. "{nodeModel:string}" attendu',
    'ru-ru':
      'Неожиданный тип узла "{node:string}" во время {operation:string}. Ожидался "{nodeModel:string}".',
    'uk-ua':
      'Неочікуваний тип вузла "{node:string}" під час {operation:string}. Очікується "{nodeModel:string}"',
    'de-ch':
      'Unerwarteter Knotentyp „{node:string}“ während {operation:string}. Erwartet wurde „{nodeModel:string}“.',
    'pt-br':
      'Tipo de nó inesperado "{node:string}" durante {operation:string}. Esperava-se "{nodeModel:string}"',
    'hr-hr':
      'Neočekivana vrsta čvora "{node:string}" tijekom {operation:string}. Očekivana "{nodeModel:string}"',
    nb: 'Uventet nodetype «{node:string}» under {operation:string}. Forventet «{nodeModel:string}»',
  },
  operationAcrossTrees: {
    'en-us': '{operation:string} across trees',
    'de-ch': '{operation:string} über Bäume',
    'es-es': '{operation:string} a través de los árboles',
    'fr-fr': '{operation:string} à travers les arbres',
    'ru-ru': '{operation:string} через деревья',
    'uk-ua': '{operation:string} поміж деревами',
    'pt-br': '{operation:string} através de árvores',
    'hr-hr': '{operation:string} preko drveća',
    nb: '{operation:string} over trær',
  },
  limitReachedDeterminingAccepted: {
    'en-us':
      'Could not find accepted taxon for synonymized taxon with ID of {taxonId:number}',
    'es-es':
      'No se pudo encontrar el taxón válido para el taxón sinonimizado con ID {taxonId:number}',
    'fr-fr':
      "Impossible de trouver un taxon accepté pour le taxon synonymisé avec l'ID {taxonId:number}",
    'ru-ru':
      'Не удалось найти принятый таксон для синонимизированного таксона с идентификатором {taxonId:number}',
    'uk-ua':
      'Не вдалося знайти прийнятий таксон для синоніма (ІД: {taxonId:number})',
    'de-ch':
      'Für das synonymisierte Taxon mit der ID {taxonId:number} konnte kein akzeptiertes Taxon gefunden werden.',
    'pt-br':
      'Não foi possível encontrar um táxon aceito para o táxon sinonimizado com ID {taxonId:number}',
    'hr-hr':
      'Nije pronađen prihvaćeni takson za sinonimizirani takson s ID-om {taxonId:number}',
    nb: 'Finner ikke godkjent takson for synonymisert takson med ID-en {taxonId:number}',
  },
  resourceInPermissionRegistry: {
    'en-us': 'Resource {resource:string} already in Permissions registry',
    'es-es': 'El recurso {resource:string} ya está en el registro de permisos',
    'fr-fr':
      'Ressource {resource:string} déjà dans le registre des autorisations',
    'ru-ru':
      'Ресурс {resource:string} уже зарегистрирован в реестре разрешений.',
    'uk-ua': 'Ресурс {resource:string} уже є в реєстрі дозволів',
    'de-ch':
      'Ressource {resource:string} ist bereits im Berechtigungsregister vorhanden',
    'pt-br': 'Recurso {resource:string} já está no registro de permissões',
    'hr-hr': 'Resurs {resource:string} već je u registru dozvola',
    nb: 'Ressurs {resource:string} finnes allerede i registeret for tillatelser',
  },
  actorIsNotSpecifyUser: {
    comment: 'Agent "Abc" is not a Specify User',
    'en-us':
      '{agentTable:string} {actor:string} is not a {specifyUserTable:string}',
    'es-es':
      '{agentTable:string} {actor:string} no es un {specifyUserTable:string}',
    'fr-fr':
      "{agentTable:string} {actor:string} n'est pas un {specifyUserTable:string}",
    'ru-ru':
      '{agentTable:string} {actor:string} не является {specifyUserTable:string}',
    'uk-ua':
      '{agentTable:string} {actor:string} не є {specifyUserTable:string}',
    'de-ch':
      '{agentTable:string} {actor:string} ist kein {specifyUserTable:string}',
    'pt-br':
      '{agentTable:string} {actor:string} não é um {specifyUserTable:string}',
    'hr-hr':
      '{agentTable:string} {actor:string} nije {specifyUserTable:string}',
    nb: '{agentTable:string} {actor:string} er ikke en {specifyUserTable:string}',
  },
  unexpectedCollectionType: {
    'en-us':
      'Unexpected type of collection "{unexpectedTypeName:string}". Expected "{collectionName:string}"',
    'es-es':
      'Tipo de colección "{unexpectedTypeName:string}" inesperado. Se esperaba "{collectionName:string}"',
    'fr-fr':
      'Type de collection inattendu "{unexpectedTypeName:string}". "{collectionName:string}" attendu',
    'ru-ru':
      'Неожиданный тип коллекции "{unexpectedTypeName:string}". Ожидаемый тип "{collectionName:string}".',
    'uk-ua':
      'Неочікуваний тип колекції "{unexpectedTypeName:string}". Очікується "{collectionName:string}"',
    'de-ch':
      'Unerwarteter Sammlungstyp: "{unexpectedTypeName:string}". Erwartet wurde: "{collectionName:string}".',
    'pt-br':
      'Tipo de coleção inesperado "{unexpectedTypeName:string}". Esperado "{collectionName:string}"',
    'hr-hr':
      'Neočekivana vrsta kolekcije "{unexpectedTypeName:string}". Očekivana "{collectionName:string}"',
    nb: 'Uventet samlingstype «{unexpectedTypeName:string}». Forventet «{collectionName:string}»',
  },
  invalidReportMimetype: {
    'en-us':
      'Can not create report: {mimeTypeField:string} is not one of "jrxml/label" or "jrxml/report"',
    'es-es':
      'No se puede crear el informe: {mimeTypeField:string} no es uno de "jrxml/label" o "jrxml/report"',
    'fr-fr':
      'Impossible de créer un rapport : {mimeTypeField:string} n\'est pas l\'un des "jrxml/label" ou "jrxml/report"',
    'ru-ru':
      'Невозможно создать отчет: {mimeTypeField:string} не является ни одним из "jrxml/label" или "jrxml/report"',
    'uk-ua':
      'Не вдається створити звіт: {mimeTypeField:string} має бути "jrxml/label" або "jrxml/report"',
    'de-ch':
      'Bericht kann nicht erstellt werden: {mimeTypeField:string} ist weder "jrxml/label" noch "jrxml/report"',
    'pt-br':
      'Não foi possível criar o relatório: {mimeTypeField:string} não é um dos seguintes: "jrxml/label" ou "jrxml/report"',
    'hr-hr':
      'Ne mogu stvoriti izvješće: {mimeTypeField:string} nije jedan od "jrxml/label" ili "jrxml/report"',
    nb: 'Kan ikke opprette rapport: {mimeTypeField:string} er ikke en av «jrxml/label» eller «jrxml/report»',
  },
  fieldNotRelationship: {
    'en-us': 'Field {field:string} is not a Relationship',
    'es-es': 'El campo {field:string} no es una relación',
    'fr-fr': "Le champ {field:string} n'est pas une relation",
    'ru-ru': 'Поле {field:string} не является отношением',
    'uk-ua': 'Поле {field:string} не є зв’язком',
    'de-ch': 'Feld {field:string} ist keine Beziehung',
    'pt-br': 'O campo {field:string} não é um relacionamento.',
    'hr-hr': 'Polje {field:string} nije odnos',
    nb: 'Feltet {field:string} er ikke en relasjon',
  },
  unexpectedTableId: {
    'en-us':
      'Unexpected table id "{tableId:string}" in request. Expected "{expectedTableId:string}"',
    'es-es':
      'ID de tabla inesperado "{tableId:string}" en la solicitud. Se esperaba "{expectedTableId:string}"',
    'fr-fr':
      'Id de table inattendu "{tableId:string}" dans la requête. "{expectedTableId:string}" attendu',
    'ru-ru':
      'В запросе обнаружен неожиданный идентификатор таблицы "{tableId:string}". Ожидался идентификатор "{expectedTableId:string}".',
    'uk-ua':
      'Неочікуваний ІД таблиці "{tableId:string}" у запиті. Очікується "{expectedTableId:string}"',
    'de-ch':
      'Unerwartete Tabellen-ID „{tableId:string}“ in der Anfrage. Erwartet wurde „{expectedTableId:string}“.',
    'pt-br':
      'ID de tabela inesperado "{tableId:string}" na solicitação. Esperava-se "{expectedTableId:string}"',
    'hr-hr':
      'Neočekivani ID tablice "{tableId:string}" u zahtjevu. Očekivani "{expectedTableId:string}"',
    nb: 'Uventet tabell-ID «{tableId:string}» i forespørselen. Forventet «{expectedTableId:string}»',
  },
  noCollectionInQuery: {
    'en-us': 'No Collection found in Query for table {table:string}',
    'es-es':
      'No se encontró ninguna colección en la consulta de la tabla {table:string}',
    'fr-fr':
      'Aucune collection trouvée dans la requête pour la table {table:string}',
    'ru-ru': 'В запросе к таблице {table:string} коллекция не найдена.',
    'uk-ua': 'У запиті для таблиці {table:string} колекція не знайдена',
    'de-ch':
      'In der Abfrage für Tabelle {table:string} wurde keine Sammlung gefunden.',
    'pt-br':
      'Nenhuma coleção encontrada na consulta para a tabela {table:string}',
    'hr-hr': 'Nije pronađena kolekcija u upitu za tablicu {table:string}',
    nb: 'Ingen samling funnet i spørringen for tabell {table:string}',
  },
  invalidDatePart: {
    'en-us':
      'Invalid date part "{datePart:string}". Expected one of {validDateParts:string}',
    'es-es':
      'Parte de la fecha no válida "{datePart:string}". Se esperaba {validDateParts:string}',
    'fr-fr':
      'Partie de date "{datePart:string}" non valide. Type de valeur attendue : {validDateParts:string}',
    'ru-ru':
      'Недопустимая часть даты "{datePart:string}". Ожидалось одно из значений {validDateParts:string}.',
    'uk-ua':
      'Недійсна частина дати "{datePart:string}". Очікується один із {validDateParts:string}',
    'de-ch':
      'Ungültiger Datumsbestandteil „{datePart:string}“. Erwartet wurde einer der folgenden Werte: {validDateParts:string}.',
    'pt-br':
      'Parte da data inválida "{datePart:string}". Esperava-se uma das seguintes opções: {validDateParts:string}',
    'hr-hr':
      'Nevažeći dio datuma "{datePart:string}". Očekivao se jedan od {validDateParts:string}',
    nb: 'Ugyldig del av dato «{datePart:string}». Forventet én av {validDateParts:string}',
  },
  invalidUploadStatus: {
    'en-us':
      'Invalid status "{uploadStatus:string}" for {operation:string}. Expected {expectedUploadStatus:string}',
    'es-es':
      'Estado no válido "{uploadStatus:string}" para {operation:string}. Se esperaba {expectedUploadStatus:string}',
    'fr-fr':
      'Statut non valide "{uploadStatus:string}" pour {operation:string}. Attendu {expectedUploadStatus:string}',
    'ru-ru':
      'Недопустимый статус "{uploadStatus:string}" для {operation:string}. Ожидался {expectedUploadStatus:string}',
    'uk-ua':
      'Недійсний статус "{uploadStatus:string}" для {operation:string}. Очікується {expectedUploadStatus:string}',
    'de-ch':
      'Ungültiger Status „{uploadStatus:string}“ für {operation:string}. Erwartet wurde {expectedUploadStatus:string}.',
    'pt-br':
      'Status inválido "{uploadStatus:string}" para {operation:string}. Esperado {expectedUploadStatus:string}',
    'hr-hr':
      'Nevažeći status "{uploadStatus:string}" za {operation:string}. Očekivano {expectedUploadStatus:string}',
    nb: 'Ugyldig status «{uploadStatus:string}» for {operation:string}. Forventet {expectedUploadStatus:string}',
  },
  datasetAlreadyUploaded: {
    'en-us': 'Dataset already uploaded',
    'es-es': 'Conjunto de datos ya subido',
    'fr-fr': 'Ensemble de données déjà téléchargé',
    'ru-ru': 'Набор данных уже загружен.',
    'uk-ua': 'Таблиця уже завантажена',
    'de-ch': 'Datensatz bereits hochgeladen',
    'pt-br': 'Conjunto de dados já carregado',
    'hr-hr': 'Skup podataka je već prenesen',
    nb: 'Datasettet er allerede lastet opp',
  },
  scopeChangeDetected: {
    'en-us':
      'Scope change detected in this row. It is recommended to delete this row from the dataset',
    'de-ch':
      'In dieser Zeile wurde eine Änderung des Gültigkeitsbereichs festgestellt. Es wird empfohlen, diese Zeile aus dem Datensatz zu löschen.',
    'es-es':
      'Se ha detectado un cambio de alcance en esta fila. Se recomienda eliminar esta fila del conjunto de datos.',
    'fr-fr':
      "Un changement de périmètre a été détecté sur cette ligne. Il est recommandé de supprimer cette ligne de l'ensemble de données",
    'pt-br':
      'Foi detectada uma alteração de escopo nesta linha. Recomenda-se excluir esta linha do conjunto de dados.',
    'ru-ru':
      'В этой строке обнаружено изменение области видимости. Рекомендуется удалить эту строку из набора данных.',
    'uk-ua':
      'У цьому рядку виявлено зміну області застосування. Рекомендується видалити цей рядок з набору даних',
    'hr-hr':
      'U ovom retku otkrivena je promjena opsega. Preporučuje se brisanje ovog retka iz skupa podataka.',
    nb: 'En endring i gyldighetsomfanget (scope) er oppdaget i denne raden. Det anbefales å slette denne raden fra datasettet',
  },
  multipleTreeDefsInRow: {
    'en-us': 'Multiple tree definitions in row',
    'de-ch': 'Mehrere Baumdefinitionen in einer Zeile',
    'es-es': 'Múltiples definiciones de árbol en una fila',
    'fr-fr': "Plusieurs définitions d'arbres dans la ligne",
    'pt-br': 'Definições de múltiplas árvores em uma linha',
    'ru-ru': 'Несколько определений деревьев подряд',
    'uk-ua': 'Кілька визначень дерев у рядку',
    'hr-hr': 'Više definicija stabla u retku',
    nb: 'Flere tredefinisjoner på rad',
  },
  invalidCotype: {
    'en-us': 'Invalid type for selected tree rank(s)',
    'de-ch': 'Ungültiger Typ für die ausgewählten Baumränge',
    'es-es': 'Tipo no válido para el/los rango(s) de árbol seleccionado(s)',
    'fr-fr': "Type invalide pour le(s) rang(s) d'arbre sélectionné(s)",
    'pt-br':
      'Tipo inválido para a(s) classificação(ões) da árvore selecionada(s)',
    'ru-ru': 'Недопустимый тип для выбранного(ых) ранга(ов) дерева.',
    'uk-ua': 'Недійсний тип для вибраного(их) рангу(ів) дерева',
    'hr-hr': 'Nevažeća vrsta za odabrani rang(ove) stabla',
    nb: 'Ugyldig kategori for valgte nivå i treet',
  },
  invalidComponentType: {
    'en-us': 'Invalid {componentType: string} for selected tree rank(s)',
    'de-ch':
      'Ungültiger {componentType: string} für die ausgewählten Baumränge',
    'es-es':
      'Tipo de componente no válido: cadena para el/los rango(s) de árbol seleccionado(s)',
    'fr-fr':
      "{componentType:string} invalide pour le(s) rang(s) d'arbre sélectionné(s)",
    'pt-br':
      'Componente inválido {componentType: string} para a(s) classificação(ões) da árvore selecionada(s)',
    'ru-ru':
      'Недопустимый {componentType: string} для выбранного(ых) ранга(ов) дерева.',
    'uk-ua': 'Недійсний {componentType: string} для вибраних рангів дерев',
    'hr-hr': 'Nevažeći {componentType: string} za odabrani rang stabla',
    nb: 'Ugyldig {componentType: string} for valgte trenivå(er)',
  },
  attachmentNotFound: {
    'en-us':
      'One or more attachments do not exist. They may have been deleted.',
    'de-ch': 'Mindestens ein Anhang fehlt. Er wurde möglicherweise gelöscht.',
    'es-es':
      'Uno o más archivos adjuntos no existen. Es posible que se hayan eliminado.',
    'fr-fr':
      'Une ou plusieurs pièces jointes sont manquantes. Elles ont peut-être été supprimées.',
    'pt-br': 'Um ou mais anexos não existem. Eles podem ter sido excluídos.',
    'ru-ru':
      'Одно или несколько вложений отсутствуют. Возможно, они были удалены.',
    'uk-ua':
      'Один або декілька вкладень не існують. Можливо, їх було видалено.',
    'hr-hr': 'Jedan ili više privitaka ne postoje. Moguće su izbrisani.',
    nb: 'Ett eller flere vedlegg finnes ikke. De kan ha blitt slettet.',
  },
  tableDoesNotSupportAttachments: {
    'en-us': "The attachment's destination table does not support attachments.",
    'de-ch': 'Die Zieltabelle des Anhangs unterstützt keine Anhänge.',
    'es-es':
      'La tabla de destino del archivo adjunto no admite archivos adjuntos.',
    'fr-fr':
      'La table de destination de la pièce jointe ne prend pas en charge les pièces jointes.',
    'pt-br': 'A tabela de destino do anexo não suporta anexos.',
    'ru-ru': 'Таблица назначения вложений не поддерживает вложения.',
    'uk-ua': 'Таблиця призначення вкладення не підтримує вкладення.',
    'hr-hr': 'Odredišna tablica priloga ne podržava priloge.',
    nb: 'Vedleggets måltabell støtter ikke vedlegg.',
  },
  attachmentAlreadyLinked: {
    'en-us':
      'One or more attachments are already associated with an uploaded record.',
    'de-ch':
      'Einem hochgeladenen Datensatz sind bereits ein oder mehrere Anhänge zugeordnet.',
    'es-es':
      'Uno o más archivos adjuntos ya están asociados a un registro subido.',
    'fr-fr':
      'Une ou plusieurs pièces jointes sont déjà associées à un enregistrement téléchargé.',
    'pt-br': 'Um ou mais anexos já estão associados a um registro carregado.',
    'ru-ru': 'К загруженной записи уже привязано одно или несколько вложений.',
    'uk-ua':
      'Один або декілька вкладень вже пов’язані із завантаженим записом.',
    'hr-hr': 'Jedan ili više privitaka već su povezani s prenesenim zapisom.',
    nb: 'Ett eller flere vedlegg er allerede knyttet til en opplastet oppføring.',
  },
} as const);
