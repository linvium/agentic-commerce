import { callOperation } from '@commerce/api-client';
import { webhookEndpointCreate } from '@commerce/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';
import { useT } from '../../../shared/i18n';
import { Button, Dialog, PageHeader } from '../../../shared/ui';
import { invalidateWebhooks } from '../api/queries';
import { EndpointForm } from '../components/endpoint-form';
import { SecretLine } from '../components/signing-secret';
import { useEnvironment } from '../hooks/use-environment';
import { createInput } from '../lib/endpoint-form';
import { webhookMessages as m } from '../lib/messages';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/settings/developers/webhooks/new');

/** `Settings › Webhooks › Add` (F04 §12.3). */
export function WebhookCreatePage() {
  const t = useT();
  const queryClient = useQueryClient();
  const navigate = route.useNavigate();
  const params = route.useParams();
  const { client } = useEnvironment();
  const [created, setCreated] = useState<{ id: string; secret: string } | null>(null);
  if (created) {
    const open = () => {
      void navigate({
        to: '/$orgSlug/$storeSlug/$envSlug/settings/developers/webhooks/$endpointId',
        params: { ...params, endpointId: created.id },
        replace: true,
      });
    };
    return (
      <>
        <PageHeader title={t(m.form.createTitle)} />
        <Dialog
          open
          onOpenChange={open}
          title={t(m.secret.createdTitle)}
          description={t(m.secret.createdBody)}
          footer={
            <Button variant="primary" onClick={open}>
              {t(m.actions.done)}
            </Button>
          }
        >
          <SecretLine value={created.secret} />
        </Dialog>
      </>
    );
  }
  return (
    <>
      <PageHeader title={t(m.form.createTitle)} />
      <EndpointForm
        writable
        onSave={async (form) => {
          const { id, secret } = await callOperation(
            client,
            webhookEndpointCreate,
            createInput(form),
          );
          await invalidateWebhooks(queryClient);
          setCreated({ id, secret });
        }}
      />
    </>
  );
}
