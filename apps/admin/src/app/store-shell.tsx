import { getRouteApi, Outlet, useMatches, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import {
  dashboardContextQuery,
  pageTitle,
  storeHref,
  switchTargetsQuery,
} from '../features/dashboard';
import { MaintenanceBanner } from '../features/maintenance';
import {
  navigationQuery,
  NavSidebar,
  PinnedNav,
  RelatedPagesProvider,
} from '../features/navigation';
import { AccessProvider } from '../shared/access';
import { ChannelFilterControl, ChannelFilterProvider } from '../shared/channel-filter';
import { useNavPreferences } from '../shared/preferences';
import { SidebarProvider } from '../shared/ui';
import { UploadQueuePanel, UploadQueueProvider } from '../shared/uploads';
import { useDocumentTitle } from '../shared/hooks/use-document-title';
import { LanguageSync, useT } from '../shared/i18n';
import { useCommandShortcut } from './components/command-palette';
import { EnvironmentPill } from './components/environment-pill';
import { StorePalette } from './components/store-palette';
import { EnvironmentBanner } from './components/environment-banner';
import { SidebarFrame } from './components/sidebar-frame';
import { SidebarTools, SidebarUser } from './components/sidebar-tools';
import { StoreSwitcher } from './components/store-switcher';
import { shellMessages } from './messages';
import { useServerChannelFilterStorage } from './server-channel-filter';
import { useEnvironmentSwitch } from './use-environment-switch';
// Modules that mount screens in other features' registries (channel tabs, F05 §12.10) register on import.
import '../features/taxes';

const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

/** The store dashboard frame: banner, header, and the page (F25 12.3). One environment, always. */
export function StoreShell() {
  const t = useT();
  const router = useRouter();
  const location = storeRoute.useParams();
  const { environmentId, organizationId, storeId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const { data: context } = useSuspenseQuery(dashboardContextQuery(api, environmentId));
  const { data: targets } = useSuspenseQuery(switchTargetsQuery(api));
  const { data: navigation } = useSuspenseQuery(navigationQuery(api, environmentId));
  const switchEnvironment = useEnvironmentSwitch();
  const channelStorage = useServerChannelFilterStorage(api, environmentId);
  const navPreferences = useNavPreferences(api, environmentId);
  const [paletteOpen, setPaletteOpen] = useState(false);
  useCommandShortcut(() => {
    setPaletteOpen(true);
  });

  const pageMessage = useMatches({
    select: (matches) => matches.findLast((match) => match.staticData.title)?.staticData.title,
  });
  useDocumentTitle(
    pageTitle({
      environmentType: context.environment.type,
      page: pageMessage ? t(pageMessage) : null,
      store: context.store_settings.store_name,
    }),
  );

  const organization = targets.organizations.find((item) => item.id === organizationId);
  const production = targets.environments.find(
    (environment) => environment.store_id === storeId && environment.type === 'production',
  );
  const banner = context.environment.banner;
  return (
    <SidebarProvider>
      <div className="flex h-dvh flex-col">
        <LanguageSync api={api} environmentId={environmentId} />
        <a href="#main" className="sr-only focus:not-sr-only">
          {t(shellMessages.skipToContent)}
        </a>
        {banner && context.environment.type !== 'production' ? (
          <EnvironmentBanner
            type={context.environment.type}
            dataMayBeReset={banner.data_may_be_reset}
            onSwitchToProduction={
              production
                ? () => {
                    void switchEnvironment({
                      sourceChannels: context.channels,
                      target: {
                        ...location,
                        envSlug: production.slug,
                        environmentId: production.id,
                      },
                    });
                  }
                : null
            }
          />
        ) : null}
        {context.environment.maintenance ? (
          <MaintenanceBanner
            maintenance={context.environment.maintenance}
            location={location}
            timeZone={context.store_settings.timezone}
          />
        ) : null}
        <AccessProvider permissions={context.permissions}>
          <UploadQueueProvider key={environmentId} api={{ ...api, environmentId }}>
            <ChannelFilterProvider
              key={environmentId}
              environmentId={environmentId}
              channels={context.channels}
              scope={context.channel_scope}
              storage={channelStorage}
            >
              <div className="flex min-h-0 flex-1 max-lg:flex-col">
                <SidebarFrame
                  place={
                    <>
                      <span className="truncate">{context.store_settings.store_name}</span>
                      <EnvironmentPill type={context.environment.type} />
                    </>
                  }
                  top={
                    <>
                      {organization ? (
                        <StoreSwitcher
                          targets={targets}
                          organization={organization}
                          location={location}
                          currentStoreId={storeId}
                          storeName={context.store_settings.store_name}
                          current={context.environment}
                          channels={context.channels}
                        />
                      ) : null}
                      <ChannelFilterControl />
                    </>
                  }
                  tools={
                    <SidebarTools
                      client={{ ...api, environmentId }}
                      base={storeHref(location)}
                      onSearch={() => {
                        setPaletteOpen(true);
                      }}
                    />
                  }
                  bottom={<SidebarUser name={context.user.name} />}
                >
                  <PinnedNav items={navPreferences.pinned} />
                  <NavSidebar navigation={navigation} location={location} />
                </SidebarFrame>
                <main id="main" className="min-h-0 min-w-0 flex-1 overflow-y-auto">
                  <RelatedPagesProvider navigation={navigation} location={location}>
                    <Outlet />
                  </RelatedPagesProvider>
                </main>
              </div>
              <StorePalette
                client={{ ...api, environmentId }}
                open={paletteOpen}
                onOpenChange={setPaletteOpen}
                navigation={navigation}
                location={location}
                recent={navPreferences.recent}
                onVisit={navPreferences.recordVisit}
              />
              <UploadQueuePanel />
            </ChannelFilterProvider>
          </UploadQueueProvider>
        </AccessProvider>
      </div>
    </SidebarProvider>
  );
}
