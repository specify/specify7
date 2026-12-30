import React from 'react';
import { Navigate } from 'react-router-dom';

import { crash } from '../Errors/Crash';
import { userPreferences } from '../Preferences/userPreferences';
import { WelcomeView } from '../HomePage';

export function HomePageRedirect(): JSX.Element {
  const [destination, setDestination] = React.useState<
    'welcome' | 'statistics' | undefined
  >(undefined);

  React.useEffect(() => {
    userPreferences.fetch().then(() => {
      setDestination(userPreferences.get('homePage', 'general', 'destination'));
    }, crash);
  }, []);

  if (destination === undefined) {
    return <></>;
  }

  if (destination === 'statistics') {
    return <Navigate to="/specify/stats/" replace />;
  }

  return <WelcomeView />;
}
