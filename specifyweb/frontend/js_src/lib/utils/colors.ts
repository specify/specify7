import { commonText } from '../localization/common';

export const colorChoices = [
  { name: commonText.untinted(), value: null },
  { name: commonText.blue(), value: '#007bff' },
  { name: commonText.purple(), value: '#993b9e' },
  { name: commonText.pink(), value: '#f54297' },
  { name: commonText.red(), value: '#e52d37' },
  { name: commonText.orange(), value: '#ff8516' },
  { name: commonText.yellow(), value: '#ffbf1c' },
  { name: commonText.green(), value: '#5dbb42' },
  { name: commonText.gray(), value: '#9e9e9e' },
] as const;
