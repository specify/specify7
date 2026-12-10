import React from 'react';

import { critterIcons } from '../Atoms/CritterIcons';
import { icons } from '../Atoms/Icons';

export function QueryFolderIcon({
  icon,
  color,
}: {
  readonly icon?: string;
  readonly color?: string;
}): JSX.Element {
  const svg = Object.entries(icons).find(([name]) => icon === `svg:${name}`);
  const critter = Object.entries(critterIcons).find(
    ([name]) => icon === `svg:${name}`
  );
  if (critter !== undefined)
    return (
      <span
        aria-hidden
        className="block h-full w-full"
        style={{
          backgroundColor: color ?? 'currentColor',
          maskImage: `url("${critter[1].url}")`,
          maskPosition: 'center',
          maskRepeat: 'no-repeat',
          maskSize: 'contain',
          WebkitMaskImage: `url("${critter[1].url}")`,
          WebkitMaskPosition: 'center',
          WebkitMaskRepeat: 'no-repeat',
          WebkitMaskSize: 'contain',
        }}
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
