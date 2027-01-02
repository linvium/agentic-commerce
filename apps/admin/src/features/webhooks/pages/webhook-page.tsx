import { callOperation } from '@commerce/api-client';
import {
  webhookEndpointDelete,
  webhookEndpointPause,
  webhookEndpointReenable,
  webhookEndpointResume,
  webhookEndpointUpdate,
  type WebhookEndpointWithStats,
} from '@commerce/contracts';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';
import { useAccess } from '../../../shared/access';
import { useT, type MessageDescriptor } from '../../../shared/i18n';
import { SettingsPageBody, SettingsRow, SettingsSection } from '../../../shared/settings';
import {
  Button,
  ConfirmDialog,
  PageHeader,
  StatusBadge,
  Tabs,
  TabsList,
  TabsTrigger,
  useFailureToast,
  useToast,
} from '../../../shared/ui';
import { invalidateWebhooks, webhookQuery } from '../api/queries';
import { DeliveriesTab } from '../components/deliveries-tab';
import { EndpointForm } from '../components/endpoint-form';
import { OverviewTab } from '../components/overview-tab';
import { ReplaysTab } from '../components/replays-tab';
import { TestTab } from '../components/test-tab';
import { useEnvironment } from '../hooks/use-environment';
import { updateInput } from '../lib/endpoint-form';
import { webhookMessages as m } from '../lib/messages';
import { ENDPOINT_TONE } from '../lib/present';
import { WEBHOOK_TABS, type WebhookSearch } from '../lib/search';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/settings/developers/webhooks/$endpointId');

/** `Settings › Webhooks › {name}` (F04 §12.3). */
export function WebhookPage() {
  const t = useT();
  const toast = useToast();
  const failed = useFailureToast();
  const queryClient = useQueryClient();
  const { can } = useAccess();
  const { endpointId } = route.useParams();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { client } = useEnvironment();
  const { data: endpoint } = useSuspenseQuery(webhookQuery(client, endpointId));
  const writable = can('webhooks:write');
  const tab = search.tab ?? 'overview';
  // What a sync endpoint is called with and when is a matter of its app: no test, no replay.
  const tabs = WEBHOOK_TABS.filter(
    (name) => endpoint.kind === 'async' || (name !== 'test' && name !== 'replays'),
  );

  const run = async (action: () => Promise<unknown>, done: MessageDescriptor) => {
    try {
      await action();
      toast.show({ message: t(done) });
    } catch (error) {
      failed(error);
    }
    await invalidateWebhooks(queryClient);
  };
  const onSearch = (patch: WebhookSearch) => {
    void navigate({ search: (previous) => ({ ...previous, ...patch }) });
  };

  return (
    <>
      <PageHeader
        title={endpoint.name}
        {...(writable && endpoint.status !== 'disabled'
          ? {
              actions: (
                <Button
                  onClick={() =>
                    void (endpoint.status === 'paused'
                      ? run(
                          () => callOperation(client, webhookEndpointResume, { id: endpoint.id }),
                          m.actions.resumed,
                        )
                      : run(
                          () => callOperation(client, webhookEndpointPause, { id: endpoint.id }),
                          m.actions.paused,
                        ))
                  }
                >
                  {t(endpoint.status === 'paused' ? m.actions.resume : m.actions.pause)}
                </Button>
              ),
            }
          : {})}
      >
        <StatusBadge tone={ENDPOINT_TONE[endpoint.status]}>
          {t(m.statuses[endpoint.status])}
        </StatusBadge>
        <Tabs
          value={tab}
          onValueChange={(next) => {
            void navigate({
              search: {
                tab: next === 'overview' ? undefined : tabs.find((name) => name === next),
              },
            });
          }}
        >
          <TabsList>
            {tabs.map((name) => (
              <TabsTrigger key={name} value={name}>
                {t(m.tabs[name])}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </PageHeader>
      {tab === 'overview' ? (
        <OverviewTab
          endpoint={endpoint}
          writable={writable}
          onReenable={(replay) =>
            void run(
              () =>
                callOperation(client, webhookEndpointReenable, {
                  id: endpoint.id,
                  replay_since_disabled: replay,
                }),
              m.actions.reenabled,
            )
          }
        />
      ) : null}
      {tab === 'deliveries' ? (
        <div className="p-4 md:p-6">
          <DeliveriesTab endpointId={endpoint.id} search={search} onSearch={onSearch} />
        </div>
      ) : null}
      {tab === 'replays' ? (
        <div className="p-4 md:p-6">
          <ReplaysTab endpointId={endpoint.id} />
        </div>
      ) : null}
      {tab === 'test' ? <TestTab endpoint={endpoint} writable={writable} /> : null}
      {tab === 'settings' ? (
        <>
          <EndpointForm
            key={endpoint.version}
            endpoint={endpoint}
            writable={writable}
            onSave={async (form) => {
              await callOperation(client, webhookEndpointUpdate, updateInput(endpoint, form));
              await invalidateWebhooks(queryClient);
            }}
          />
          {can('webhooks:delete') ? <DeleteSection endpoint={endpoint} /> : null}
        </>
      ) : null}
    </>
  );
}

function DeleteSection({ endpoint }: { endpoint: WebhookEndpointWithStats }) {
  const t = useT();
  const toast = useToast();
  const failed = useFailureToast();
  const queryClient = useQueryClient();
  const navigate = route.useNavigate();
  const { orgSlug, storeSlug, envSlug } = route.useParams();
  const { client } = useEnvironment();
  const [asking, setAsking] = useState(false);
  const remove = async () => {
    try {
      await callOperation(client, webhookEndpointDelete, { id: endpoint.id });
    } catch (error) {
      failed(error);
      return;
    }
    toast.show({ message: t(m.actions.deleted) });
    await navigate({
      to: '/$orgSlug/$storeSlug/$envSlug/settings/developers/webhooks',
      params: { orgSlug, storeSlug, envSlug },
    });
    await invalidateWebhooks(queryClient);
  };
  return (
    <SettingsPageBody>
      <SettingsSection title={t(m.settings.danger)} description={t(m.settings.removeHelp)}>
        <SettingsRow>
          <div>
            <Button
              variant="danger-outline"
              onClick={() => {
                setAsking(true);
              }}
            >
              {t(m.settings.remove)}
            </Button>
          </div>
        </SettingsRow>
      </SettingsSection>
      <ConfirmDialog
        open={asking}
        destructive
        onOpenChange={setAsking}
        title={t(m.settings.removeTitle, { name: endpoint.name })}
        body={t(m.settings.removeHelp)}
        confirmLabel={t(m.actions.remove)}
        typedPhrase={endpoint.name}
        onConfirm={() => void remove()}
      />
    </SettingsPageBody>
  );
}
