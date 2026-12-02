import React from 'react';

import { queryText } from '../../localization/query';
import { icons } from '../Atoms/Icons';
import { getAvailableImageIcons, unknownIcon } from '../InitialContext/icons';

export function QueryFolderIcon({
  icon,
  color,
}: {
  readonly icon?: string;
  readonly color?: string;
}): JSX.Element {
  const svg = Object.entries(icons).find(([name]) => icon === `svg:${name}`);
  const image = getAvailableImageIcons().find(({ id }) => id === icon);
  if (image !== undefined)
    return color === undefined ? (
      <img
        alt=""
        className="h-full w-full object-contain"
        loading="lazy"
        src={image.url}
      />
    ) : (
      <span
        aria-hidden
        className="block h-full w-full"
        style={{
          backgroundColor: color,
          maskImage: `url("${image.url}")`,
          maskPosition: 'center',
          maskRepeat: 'no-repeat',
          maskSize: 'contain',
          WebkitMaskImage: `url("${image.url}")`,
          WebkitMaskPosition: 'center',
          WebkitMaskRepeat: 'no-repeat',
          WebkitMaskSize: 'contain',
        }}
      />
    );
  if (icon !== undefined && svg === undefined)
    return (
      <img
        alt={queryText.unknownFolderIcon()}
        className="h-full w-full object-contain"
        src={unknownIcon}
      />
    );
  return (
    <span
      className="flex h-full w-full items-center justify-center [&_svg]:h-full [&_svg]:w-full"
      style={{ color }}
    >
      {svg?.[1] ?? icons.folder}
    </span>
  );
}
