import React from 'react';
import { AppState, Linking, View } from 'react-native';
import { Div } from '../primitives/index';
import { RefreshCw, Smartphone } from '../primitives/icons';
import { Button } from './Button';
import { StateBlock } from './Feedback';
import { LIVE } from '../../services/config';
import { APP_VERSION } from '../../services/version';
import { loadPublicConfig } from '../../services/live/publicConfig';
import { isOutdated, useAppConfig } from '../../store/appConfig';
import { refreshToday } from '../../domain/schedule';

/** Loads the public config on launch and whenever the app comes back to the foreground (live builds). */
function usePublicConfig() {
  React.useEffect(() => {
    if (!LIVE) return;
    // A failure keeps the defaults (or the last config): never block the app because this call failed.
    const load = () => {
      refreshToday();
      void loadPublicConfig().catch(() => undefined);
    };
    load();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && load());
    // Past midnight with the app open: "today" moves on too.
    const tick = setInterval(() => refreshToday(), 60_000);
    return () => {
      sub.remove();
      clearInterval(tick);
    };
  }, []);
}

function Blocking({ icon, title, body, action }: { icon: React.ReactNode; title: string; body: string; action?: React.ReactNode }) {
  return (
    <View style={{ flex: 1, backgroundColor: 'white', justifyContent: 'center' }}>
      <Div className="px-6">
        <StateBlock icon={icon} tone="brand" title={title} body={body} primary={action} />
      </Div>
    </View>
  );
}

/**
 * Live: stops the app when the server says this version is too old (until it's updated), or
 * while KDC+ is down for maintenance (until a retry finds it back).
 */
export function AppGate({ children }: { children: React.ReactNode }) {
  usePublicConfig();
  const minVersion = useAppConfig((s) => s.minVersion);
  const maintenance = useAppConfig((s) => s.maintenance);
  const websiteUrl = useAppConfig((s) => s.websiteUrl);
  const [retrying, setRetrying] = React.useState(false);
  if (!LIVE) return <>{children}</>;

  if (isOutdated(APP_VERSION, minVersion)) {
    return (
      <Blocking
        icon={<Smartphone className="h-[28px] w-[28px]" strokeWidth={1.9} />}
        title="Please update KDC+"
        body={`This version (${APP_VERSION}) is no longer supported. Update KDC+ from the App Store or Google Play to continue (version ${minVersion} or later).`}
        action={
          websiteUrl ? (
            <Button variant="tertiary" onClick={() => void Linking.openURL(websiteUrl).catch(() => undefined)}>
              Open the KDC+ website
            </Button>
          ) : undefined
        }
      />
    );
  }

  if (maintenance.enabled) {
    const retry = async () => {
      setRetrying(true);
      await loadPublicConfig().catch(() => undefined);
      setRetrying(false);
    };
    return (
      <Blocking
        icon={<RefreshCw className="h-[28px] w-[28px]" strokeWidth={1.9} />}
        title="We’ll be right back"
        body={maintenance.message}
        action={
          <Button loading={retrying} onClick={retry}>
            Try again
          </Button>
        }
      />
    );
  }

  return <>{children}</>;
}
