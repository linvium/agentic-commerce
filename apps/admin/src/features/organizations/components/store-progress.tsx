import type { Store } from '@commerce/contracts';
import { Link } from '@tanstack/react-router';
import { useT } from '../../../shared/i18n';
import { SettingsRow, SettingsSection } from '../../../shared/settings';
import { Button, StatusBadge, type StatusTone } from '../../../shared/ui';
import { organizationMessages } from '../messages';
import { EnvironmentTypePill } from './environment-type-pill';

const m = organizationMessages.createStore;

const STATE: Partial<Record<string, { tone: StatusTone; label: typeof m.ready }>> = {
  active: { tone: 'ok', label: m.ready },
  failed: { tone: 'bad', label: m.failed },
};

/** The environments of a store just created, until each is ready or failed. */
export function StoreProgress({ orgSlug, store }: { orgSlug: string; store: Store }) {
  const t = useT();
  const production = store.environments.find((item) => item.type === 'production');
  const failed = store.environments.some((item) => item.status === 'failed');
  return (
    <>
      <SettingsSection
        title={store.name}
        description={t(production?.status === 'active' ? m.readyHelp : m.preparingHelp)}
      >
        {store.environments.map((environment) => {
          const state = STATE[environment.status] ?? { tone: 'neutral', label: m.preparing };
          return (
            <SettingsRow key={environment.id}>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-medium">
                  {environment.name}
                  <EnvironmentTypePill type={environment.type} />
                </span>
                <span role="status">
                  <StatusBadge tone={state.tone}>{t(state.label)}</StatusBadge>
                </span>
              </div>
            </SettingsRow>
          );
        })}
      </SettingsSection>
      {failed ? (
        <p role="alert" className="text-bad-fg text-sm">
          {t(m.failedHelp)}
        </p>
      ) : null}
      {production?.status === 'active' ? (
        <div className="flex justify-end">
          <Button asChild variant="primary">
            <Link
              to="/$orgSlug/$storeSlug/$envSlug"
              params={{ orgSlug, storeSlug: store.slug, envSlug: production.slug }}
            >
              {t(m.open)}
            </Link>
          </Button>
        </div>
      ) : null}
    </>
  );
}
