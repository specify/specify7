import { requireContext } from '../../../tests/helpers';
import * as Ajax from '../../../utils/ajax';
import {
  attachmentsAvailable,
  attachmentSettingsPromise,
} from '../attachments';

const requests = jest.spyOn(Ajax, 'ajax');
requireContext();

describe('attachmentSettingsPromise', () => {
  let settingsCache: RequestCache | undefined;
  beforeAll(async () => {
    await attachmentSettingsPromise;
    settingsCache = requests.mock.calls.find(
      ([url]) => url === '/context/attachment_settings.json'
    )?.[1].cache;
    requests.mockRestore();
  });

  test('revalidates the upload and download URLs when Specify starts', () => {
    expect(settingsCache).toBe('no-cache');
  });

  test('settings get loaded', async () => {
    await expect(attachmentSettingsPromise).resolves.toBe(true);
  });
});

describe('attachmentsAvailable', () => {
  test('eventually returns true', async () => {
    await attachmentSettingsPromise;
    expect(attachmentsAvailable()).toBe(true);
  });
});
