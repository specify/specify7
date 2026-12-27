/**
 * Localization strings used by Backup UI and notifications
 *
 * @module
 */

import { createDictionary } from './utils';

// Refer to "Guidelines for Programmers" in ./README.md before editing this file

export const backupText = createDictionary({
  archiveUnavailable: {
    'en-us':
      'This copy is no longer available. Open Backup Database to check for the latest backup.',
  },
  completed: {
    'en-us': 'Backup completed successfully.',
    'de-ch': 'Datensicherung erfolgreich abgeschlossen.',
    'es-es': 'Copia de seguridad completada exitosamente.',
    'fr-fr': 'Sauvegarde effectuée avec succès.',
    'pt-br': 'Cópia de segurança concluída com sucesso.',
    'ru-ru': 'Резервное копирование успешно завершено.',
    'uk-ua': 'Резервне копіювання успішно завершено.',
    'hr-hr': 'Sigurnosna kopija uspješno dovršena.',
    nb: 'Sikkerhetskopiering fullført.',
  },
  failed: {
    'en-us': 'Backup failed.',
    'de-ch': 'Die Datensicherung ist fehlgeschlagen.',
    'es-es': 'La copia de seguridad falló.',
    'fr-fr': 'La sauvegarde a échoué.',
    'pt-br': 'O backup falhou.',
    'ru-ru': 'Резервное копирование не удалось.',
    'uk-ua': 'Не вдалося створити резервну копію.',
    'hr-hr': 'Sigurnosno kopiranje nije uspjelo.',
    nb: 'Sikkerhetskopiering mislyktes.',
  },
  previousFound: {
    'en-us': 'A previous backup was found:',
    'de-ch': 'Es wurde eine vorherige Sicherungskopie gefunden:',
    'es-es': 'Se encontró una copia de seguridad anterior:',
    'fr-fr': 'Une sauvegarde précédente a été trouvée :',
    'pt-br': 'Foi encontrado um backup anterior:',
    'ru-ru': 'Была найдена предыдущая резервная копия:',
    'uk-ua': 'Знайдено попередню резервну копію:',
    'hr-hr': 'Pronađena je prethodna sigurnosna kopija:',
    nb: 'En tidligere sikkerhetskopi ble funnet:',
  },
  previousNone: {
    'en-us': 'No previous backup was found. Start a new one?',
    'de-ch':
      'Es wurde keine vorherige Sicherung gefunden. Soll eine neue erstellt werden?',
    'es-es':
      'No se encontró ninguna copia de seguridad anterior. ¿Quieres iniciar una nueva?',
    'fr-fr':
      "Aucune sauvegarde précédente n'a été trouvée. En créer une nouvelle ?",
    'pt-br': 'Nenhum backup anterior foi encontrado. Deseja iniciar um novo?',
    'ru-ru': 'Предыдущая резервная копия не найдена. Создать новую?',
    'uk-ua': 'Попередньої резервної копії не знайдено. Розпочати нову?',
    'hr-hr':
      'Nije pronađena prethodna sigurnosna kopija. Želite li pokrenuti novu?',
    nb: 'Ingen tidligere sikkerhetskopi ble funnet. Lag en ny?',
  },
  previousSizeMB: {
    'en-us': '({size:string} MB)',
    'de-ch': '({size:string} MB)',
    'es-es': '({size:string} MB)',
    'fr-fr': '({size:string} Mo)',
    'pt-br': '({size:string} MB)',
    'ru-ru': '({size:string} МБ)',
    'uk-ua': '({size:string} МБ)',
    'hr-hr': '({size:string} MB)',
    nb: '({size:string} MB)',
  },
  lastBackupOn: {
    'en-us': 'This backup was created on {date:string}',
    'de-ch': 'Dieses Backup wurde auf {date:string} erstellt.',
    'es-es': 'Esta copia de seguridad se creó el {date:string}',
    'fr-fr': 'Cette sauvegarde a été créée sur {date:string}',
    'pt-br': 'Este backup foi criado em {date:string}',
    'ru-ru': 'Эта резервная копия была создана на {date:string}',
    'uk-ua': 'Цю резервну копію було створено {date:string}',
    'hr-hr': 'Ova sigurnosna kopija je kreirana na {date:string}',
    nb: 'Denne sikkerhetskopien ble opprettet den {date:string}',
  },
  checkPreviousFailed: {
    'en-us': 'Failed to check previous backup.',
    'de-ch':
      'Die Überprüfung der vorherigen Datensicherung ist fehlgeschlagen.',
    'es-es': 'No se pudo comprobar la copia de seguridad anterior.',
    'fr-fr': 'Impossible de vérifier la sauvegarde précédente.',
    'pt-br': 'Falha ao verificar o backup anterior.',
    'ru-ru': 'Не удалось проверить предыдущую резервную копию.',
    'uk-ua': 'Не вдалося перевірити попередню резервну копію.',
    'hr-hr': 'Provjera prethodne sigurnosne kopije nije uspjela.',
    nb: 'Kunne ikke sjekke forrige sikkerhetskopi.',
  },
  startFailed: {
    'en-us': 'Backup start failed.',
    'de-ch': 'Der Backup-Start ist fehlgeschlagen.',
    'es-es': 'Error al iniciar la copia de seguridad.',
    'fr-fr': 'Échec du démarrage de la sauvegarde.',
    'pt-br': 'Falha ao iniciar o backup.',
    'ru-ru': 'Запуск резервного копирования не удался.',
    'uk-ua': 'Не вдалося запустити резервне копіювання.',
    'hr-hr': 'Pokretanje sigurnosne kopije nije uspjelo.',
    nb: 'Sikkerhetskopieringsstart mislyktes.',
  },
  databaseBackupCompleted: {
    'en-us': 'Database backup completed.',
    'de-ch': 'Die Datensicherung wurde abgeschlossen.',
    'es-es': 'Copia de seguridad de la base de datos completada.',
    'fr-fr': 'Sauvegarde de la base de données terminée.',
    'pt-br': 'Cópia de segurança do banco de dados concluída.',
    'ru-ru': 'Резервное копирование базы данных завершено.',
    'uk-ua': 'Резервне копіювання бази даних завершено.',
    'hr-hr': 'Sigurnosna kopija baze podataka dovršena.',
    nb: 'Sikkerhetskopiering av databasen fullført.',
  },
  databaseBackupFailed: {
    'en-us': 'Database backup failed.',
    'de-ch': 'Die Datensicherung ist fehlgeschlagen.',
    'es-es': 'Error en la copia de seguridad de la base de datos.',
    'fr-fr': 'La sauvegarde de la base de données a échoué.',
    'pt-br': 'O backup do banco de dados falhou.',
    'ru-ru': 'Резервное копирование базы данных не удалось.',
    'uk-ua': 'Не вдалося створити резервну копію бази даних.',
    'hr-hr': 'Sigurnosna kopija baze podataka nije uspjela.',
    nb: 'Sikkerhetskopiering av databasen mislyktes.',
  },
  compressing: {
    'en-us': 'Compressing...',
    'de-ch': 'Komprimierung...',
    'es-es': 'Comprimiendo...',
    'fr-fr': 'Compression...',
    'pt-br': 'Comprimindo...',
    'ru-ru': 'Сжатие...',
    'uk-ua': 'Стиснення...',
    'hr-hr': 'Komprimiranje...',
    nb: 'Komprimerer...',
  },
} as const);
