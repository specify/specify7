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

export function nearestColorChoice(color: string): string {
  const channels = [0, 2, 4].map((index) =>
    Number.parseInt(color.slice(index + 1, index + 3), 16)
  );
  return colorChoices
    .filter(
      (option): option is Exclude<
        (typeof colorChoices)[number],
        { readonly value: null }
      > => option.value !== null
    )
    .map((option) => ({
      ...option,
      distance: [0, 2, 4].reduce((total, index, channel) => {
        const difference =
          channels[channel] -
          Number.parseInt(option.value.slice(index + 1, index + 3), 16);
        return total + difference ** 2;
      }, 0),
    }))
    .sort((left, right) => left.distance - right.distance)[0].value;
}
