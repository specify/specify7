import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import gettextParser from 'gettext-parser';

import type { ExtractedStrings } from '../utils/scanUsages';
import { syncStrings } from '../utils/sync';
import { weblatePull } from '../utils/weblatePull';

test('repeated Weblate syncs keep a single paragraph break', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'weblate-'));
  const catalog = path.join(directory, 'wbPlan', 'es.po');
  const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  try {
    await fs.mkdir(path.dirname(catalog));
    // A translator entered a blank line between paragraphs in Weblate.
    await fs.writeFile(
      catalog,
      'msgid ""\nmsgstr "Content-Type: text/plain; charset=UTF-8\\n"\n\n' +
        'msgid "dataSetUploadedDescription"\nmsgstr "Uno.\\n\\nDos."\n'
    );
    let dictionaries: ExtractedStrings = {
      wbPlan: {
        dictionaryName: 'wbPlanText',
        strings: {
          dataSetUploadedDescription: { 'en-us': 'First\nline.\n\nSecond.' },
        },
      },
    };

    for (let cycle = 0; cycle < 4; cycle += 1) {
      const pulled = await weblatePull(
        directory,
        dictionaries,
        'userInterface',
        {
          es: 'es-es',
        }
      );
      if (pulled === undefined) throw new Error('Weblate import failed');
      dictionaries = pulled;
      const strings = pulled.wbPlan.strings.dataSetUploadedDescription;
      expect(strings).toEqual({
        'en-us': 'First line.\n\nSecond.',
        'es-es': 'Uno.\n\nDos.',
      });

      await syncStrings(
        [
          {
            categoryName: 'wbPlan',
            strings: { dataSetUploadedDescription: { strings, usages: [] } },
          },
        ],
        ['es-es'],
        {
          languageCode: () => 'es',
          usage: () => undefined,
          reference: () => undefined,
        },
        directory
      );
      const po = gettextParser.po.parse(await fs.readFile(catalog));
      expect(po.translations[''].dataSetUploadedDescription.msgstr).toEqual([
        'Uno.\nDos.',
      ]);
    }
  } finally {
    log.mockRestore();
    await fs.rm(directory, { recursive: true, force: true });
  }
});
