import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import gettextParser from 'gettext-parser';

import { defined } from '../../utils/types';
import type { ExtractedStrings } from '../utils/scanUsages';
import { syncStrings } from '../utils/sync';
import { weblatePull } from '../utils/weblatePull';

let directory: string;

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'weblate-'));
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(async () => {
  jest.restoreAllMocks();
  await fs.rm(directory, { recursive: true, force: true });
});

test('repeated Weblate syncs keep a single paragraph break', async () => {
  const catalog = path.join(directory, 'wbPlan', 'es.po');
  await fs.mkdir(path.dirname(catalog));
  // A translator entered a blank line between paragraphs in Weblate.
  await fs.writeFile(
    catalog,
    'msgid ""\nmsgstr "Content-Type: text/plain; charset=UTF-8\\n"\n\n' +
      'msgid "dataSetUploadedDescription"\nmsgstr "Uno.\\n\\nDos."\n'
  );
  const initial: ExtractedStrings = {
    wbPlan: {
      dictionaryName: 'wbPlanText',
      strings: {
        dataSetUploadedDescription: { 'en-us': 'First\nline.\n\nSecond.' },
      },
    },
  };

  const roundTrip = async (
    dictionaries: ExtractedStrings
  ): Promise<ExtractedStrings> => {
    const pulled = defined(
      await weblatePull(directory, dictionaries, 'userInterface', {
        es: 'es-es',
      }),
      'Weblate import failed'
    );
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
    return pulled;
  };

  await roundTrip(initial).then(roundTrip).then(roundTrip).then(roundTrip);
});
