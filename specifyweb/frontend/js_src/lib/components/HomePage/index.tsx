import React from 'react';

import { useHueDifference } from '../../hooks/useHueDifference';
import { useId } from '../../hooks/useId';
import { commonText } from '../../localization/common';
import { welcomeText } from '../../localization/welcome';
import { Button } from '../Atoms/Button';
import { icons } from '../Atoms/Icons';
import { Submit } from '../Atoms/Submit';
import { ExpressSearchConfigDialog } from '../ExpressSearchConfig/ExpressSearchConfigDialog';
import { SearchForm } from '../Header/ExpressSearchTask';
import { hasPermission, hasToolPermission } from '../Permissions/helpers';
import { useDarkMode } from '../Preferences/Hooks';
import { getDefaultWelcomePageImage } from '../Preferences/Renderers';
import { userPreferences } from '../Preferences/userPreferences';
import { ReactLazy } from '../Router/ReactLazy';
import { Redirect } from '../Router/Redirect';
import { OverlayLocation } from '../Router/Router';

const TaxonTiles = ReactLazy(async () =>
  import('./TaxonTiles').then(({ TaxonTiles }) => TaxonTiles)
);

// Keep navigation in the home route because Express Search embeds WelcomeView.
export function HomePage(): JSX.Element {
  const [mode] = userPreferences.use('welcomePage', 'general', 'mode');
  const overlay = React.useContext(OverlayLocation);
  return mode === 'statistics' &&
    overlay === undefined &&
    hasPermission('/querybuilder/query', 'execute') ? (
    <Redirect to="/specify/stats/" />
  ) : (
    <WelcomeView />
  );
}

export function WelcomeView({
  hideSearchBar = false,
}: {
  readonly hideSearchBar?: boolean;
}): JSX.Element {
  const [mode] = userPreferences.use('welcomePage', 'general', 'mode');
  const formId = useId('express-search')('form');

  const [displaySearchBar] = userPreferences.use(
    'welcomePage',
    'general',
    'addSearchBar'
  );
  const [isConfigOpen, setIsConfigOpen] = React.useState(false);
  const canEditExpressSearchConfig =
    hasToolPermission('resources', 'read') &&
    hasToolPermission('resources', 'create') &&
    hasToolPermission('resources', 'update');

  return (
    <div className="flex h-full flex-col">
      {!hideSearchBar && displaySearchBar && (
        <div className="flex justify-end gap-2 pr-4 pt-4 items-center">
          {canEditExpressSearchConfig && (
            <Button.BorderedGray
              title={commonText.configureExpressSearch()}
              onClick={() => setIsConfigOpen(true)}
              className="!px-2"
            >
              {icons.cog}
            </Button.BorderedGray>
          )}
          <SearchForm autoFocus={false} formId={formId} />
          <Submit.Secondary form={formId}>
            {commonText.search()}
          </Submit.Secondary>
        </div>
      )}
      {canEditExpressSearchConfig && (
        <ExpressSearchConfigDialog
          isOpen={isConfigOpen}
          onClose={() => setIsConfigOpen(false)}
        />
      )}
      <div
        className={`
        mx-auto flex w-full max-w-[1000px] flex-1 flex-col justify-center gap-4 p-4
      `}
      >
        <span className="-ml-2 flex-1" />
        <div
          className={`
          flex min-h-0 items-center justify-center
          ${mode === 'embeddedWebpage' ? 'h-5/6' : ''}
        `}
        >
          {mode === 'taxonTiles' ? <TaxonTiles /> : <WelcomeScreenContent />}
        </div>
        <span className="-ml-2 flex-1" />
      </div>
    </div>
  );
}

function getCritterlessWelcomePageImage(isDarkMode: boolean): string {
  return isDarkMode
    ? '/static/img/critterless_splash_screen_dark.svg'
    : '/static/img/critterless_splash_screen.svg';
}

function WelcomeScreenContent(): JSX.Element {
  const [mode] = userPreferences.use('welcomePage', 'general', 'mode');
  const [source] = userPreferences.use('welcomePage', 'general', 'source');
  const isDarkMode = useDarkMode();

  return mode === 'embeddedWebpage' ? (
    <iframe
      className="h-full w-full border-0"
      src={source}
      title={welcomeText.pageTitle()}
    />
  ) : mode === 'default' || mode === 'statistics' ? (
    <DefaultSplashScreen source={getDefaultWelcomePageImage(isDarkMode)} />
  ) : mode === 'critterless' ? (
    <DefaultSplashScreen source={getCritterlessWelcomePageImage(isDarkMode)} />
  ) : (
    <img alt="" className="h-full" src={source} />
  );
}

function DefaultSplashScreen({
  source,
}: {
  readonly source: string;
}): JSX.Element {
  const hueDifference = useHueDifference();
  return (
    <div className="relative">
      <img
        alt=""
        className="w-[800px]"
        src={source}
        style={{ filter: `hue-rotate(${hueDifference}deg)` }}
      />
      {/* The following gradients in the divs are here to apply a fade out effect on the image */}
      {/* Left fade */}
      <div className="absolute top-0 h-full w-[20%] bg-[linear-gradient(to_right,var(--background),transparent)]" />
      {/* Right fade */}
      <div className="absolute right-0 top-0 h-full w-[20%] bg-[linear-gradient(to_left,var(--background),transparent)]" />
      {/* Top fade */}
      <div className="absolute top-0 left-0 h-[20%] w-full bg-[linear-gradient(to_bottom,var(--background),transparent)]" />
      {/* Bottom fade */}
      <div className="absolute bottom-0 left-0 h-[20%] w-full bg-[linear-gradient(to_top,var(--background),transparent)]" />
    </div>
  );
}
