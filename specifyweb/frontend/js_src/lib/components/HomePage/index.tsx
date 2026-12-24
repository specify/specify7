import React from 'react';

import { useHueDifference } from '../../hooks/useHueDifference';
import { useId } from '../../hooks/useId';
import { commonText } from '../../localization/common';
import { statsText } from '../../localization/stats';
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

const TaxonTiles = ReactLazy(async () =>
  import('./TaxonTiles').then(({ TaxonTiles }) => TaxonTiles)
);

const StatisticsPanel = React.lazy(async () =>
  import('../Statistics/index').then(({ StatisticsPanel }) => ({
    default: StatisticsPanel,
  }))
);

export function HomePage(): JSX.Element {
  const [mode] = userPreferences.use('welcomePage', 'general', 'mode');
  const [displaySearchBar] = userPreferences.use(
    'welcomePage',
    'general',
    'addSearchBar'
  );
  const showStatistics =
    mode === 'statistics' && hasPermission('/querybuilder/query', 'execute');
  return (
    <div
      className={
        showStatistics
          ? 'h-full overflow-auto bg-[color:color-mix(in_srgb,var(--form-background)_35%,var(--background))]'
          : 'h-full'
      }
    >
      <div
        className={
          showStatistics
            ? 'mx-auto flex w-full max-w-[88rem] flex-col gap-6 px-4 py-6 sm:px-8 sm:py-10'
            : 'flex h-full min-h-0 flex-col'
        }
      >
        {displaySearchBar && <HomeSearchBar centered={showStatistics} />}
        {showStatistics ? (
          <section aria-label={statsText.statistics()}>
            <React.Suspense fallback={<p>{commonText.loading()}</p>}>
              <StatisticsPanel preview />
            </React.Suspense>
          </section>
        ) : (
          <WelcomeView />
        )}
      </div>
    </div>
  );
}

function HomeSearchBar({
  centered,
}: {
  readonly centered: boolean;
}): JSX.Element {
  const formId = useId('express-search')('form');
  const [isConfigOpen, setIsConfigOpen] = React.useState(false);
  const canEditExpressSearchConfig =
    hasToolPermission('resources', 'read') &&
    hasToolPermission('resources', 'create') &&
    hasToolPermission('resources', 'update');

  return (
    <div
      className={`flex shrink-0 items-center gap-2 ${centered ? 'mx-auto w-full max-w-xl sm:my-4 [&>form]:min-w-0 [&>form]:flex-1 [&_input[type=search]]:min-w-0 [&_input[type=search]]:px-3' : 'justify-end pr-4 pt-4'}`}
    >
      {canEditExpressSearchConfig && (
        <Button.BorderedGray
          className="!px-2"
          title={commonText.configureExpressSearch()}
          onClick={(): void => setIsConfigOpen(true)}
        >
          {icons.cog}
        </Button.BorderedGray>
      )}
      <SearchForm autoFocus={false} formId={formId} />
      <Submit.Secondary form={formId}>{commonText.search()}</Submit.Secondary>
      {canEditExpressSearchConfig && (
        <ExpressSearchConfigDialog
          isOpen={isConfigOpen}
          onClose={(): void => setIsConfigOpen(false)}
        />
      )}
    </div>
  );
}

// Express Search also uses this content when no search has been submitted.
export function WelcomeView(): JSX.Element {
  const [mode] = userPreferences.use('welcomePage', 'general', 'mode');
  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-1 flex-col justify-center gap-4 p-4">
      <span className="-ml-2 flex-1" />
      <div
        className={`flex min-h-0 items-center justify-center ${mode === 'embeddedWebpage' ? 'h-5/6' : ''}`}
      >
        {mode === 'taxonTiles' ? <TaxonTiles /> : <WelcomeScreenContent />}
      </div>
      <span className="-ml-2 flex-1" />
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
