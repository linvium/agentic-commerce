import { callOperation } from '@commerce/api-client';
import {
  webhookEndpointRevealSecret,
  webhookEndpointRotateSecret,
  type WebhookEndpoint,
} from '@commerce/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { useId, useState } from 'react';
import { SectionCard } from '../../../shared/detail';
import { useT } from '../../../shared/i18n';
import { SettingsField } from '../../../shared/settings';
import { Button, CopyButton, Dialog, Select, useFailureToast, useToast } from '../../../shared/ui';
import { invalidateWebhooks } from '../api/queries';
import { useEnvironment } from '../hooks/use-environment';
import { webhookMessages as m } from '../lib/messages';

const OVERLAPS = ['PT0S', 'PT1H', 'PT24H', 'P7D'] as const;
type Overlap = (typeof OVERLAPS)[number];
type Secrets = { secret: string; previous_secret: string | null };

/** The secret as text with its copy button. */
export function SecretLine({ value }: { value: string }) {
  const t = useT();
  return (
    <span className="bg-panel flex items-center gap-3 rounded-md p-2 pl-3">
      <code className="num min-w-0 flex-1 text-xs break-all">{value}</code>
      <CopyButton text={value} label={t(m.secret.copy)} />
    </span>
  );
}

/** §12.3 the signing secret: masked until somebody asks (audited), and its replacement. */
export function SigningSecret({
  endpoint,
  writable,
}: {
  endpoint: WebhookEndpoint;
  writable: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const failed = useFailureToast();
  const queryClient = useQueryClient();
  const { client } = useEnvironment();
  const [shown, setShown] = useState<Secrets | null>(null);
  const [rotating, setRotating] = useState(false);

  const reveal = async () => {
    try {
      setShown(await callOperation(client, webhookEndpointRevealSecret, { id: endpoint.id }));
    } catch (error) {
      failed(error);
    }
  };
  const rotate = async (overlap: Overlap) => {
    try {
      await callOperation(client, webhookEndpointRotateSecret, { id: endpoint.id, overlap });
      setRotating(false);
      toast.show({ message: t(m.secret.rotated) });
      await Promise.all([reveal(), invalidateWebhooks(queryClient)]);
    } catch (error) {
      failed(error);
    }
  };

  return (
    <SectionCard
      hue="risk"
      icon={KeyRound}
      title={t(m.secret.title)}
      {...(writable
        ? {
            aside: (
              <span className="flex gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    if (shown) setShown(null);
                    else void reveal();
                  }}
                >
                  {t(shown ? m.secret.hide : m.secret.reveal)}
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setRotating(true);
                  }}
                >
                  {t(m.secret.rotate)}
                </Button>
              </span>
            ),
          }
        : {})}
    >
      <div className="flex flex-col gap-2 px-4 py-3">
        {shown ? (
          <>
            <SecretLine value={shown.secret} />
            {shown.previous_secret ? (
              <>
                <p className="text-muted-fg text-xs">{t(m.secret.previous)}</p>
                <SecretLine value={shown.previous_secret} />
              </>
            ) : null}
          </>
        ) : (
          <code className="num text-xs">{t(m.secret.masked, { hint: endpoint.secret_hint })}</code>
        )}
        <p className="text-muted-fg text-xs">{t(m.secret.help)}</p>
      </div>
      {rotating ? (
        <RotateSecretDialog
          onClose={() => {
            setRotating(false);
          }}
          onConfirm={rotate}
        />
      ) : null}
    </SectionCard>
  );
}

function RotateSecretDialog({
  onClose,
  onConfirm,
}: {
  onClose: () => void;
  onConfirm: (overlap: Overlap) => Promise<void>;
}) {
  const t = useT();
  const id = useId();
  const [overlap, setOverlap] = useState<Overlap>('PT24H');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title={t(m.secret.rotateTitle)}
      description={t(m.secret.rotateBody)}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>
            {t(m.actions.cancel)}
          </Button>
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void onConfirm(overlap).finally(() => {
                setBusy(false);
              });
            }}
          >
            {t(m.secret.rotate)}
          </Button>
        </>
      }
    >
      <SettingsField id={id} label={t(m.secret.overlap)}>
        {(control) => (
          <Select
            {...control}
            value={overlap}
            onValueChange={(next) => {
              setOverlap(next as Overlap);
            }}
            options={OVERLAPS.map((value) => ({ value, label: t(m.secret.overlaps[value]) }))}
          />
        )}
      </SettingsField>
    </Dialog>
  );
}
