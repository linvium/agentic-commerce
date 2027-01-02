import { callOperation } from '@commerce/api-client';
import { apiKeyRotate, type ApiKey } from '@commerce/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useT } from '../../../shared/i18n';
import { SettingsField } from '../../../shared/settings';
import { Button, Dialog, Select } from '../../../shared/ui';
import { invalidateKeys } from '../api/queries';
import { useEnvironment } from '../hooks/use-environment';
import { problemOf, type KeyKind, type Problem } from '../lib/key-form';
import { apiKeyMessages as m } from '../lib/messages';

const OVERLAPS = ['0', 'PT1H', 'PT24H', 'P3D', 'P7D'] as const;
type Overlap = (typeof OVERLAPS)[number];

/** §12.2 rotate: how long the old key goes on, then the new one is shown. */
export function RotateDialog({
  apiKey,
  onClose,
  onRotated,
}: {
  apiKey: ApiKey;
  onClose: () => void;
  onRotated: (created: { key: ApiKey; token: string }) => void;
}) {
  const t = useT();
  const id = useId();
  const queryClient = useQueryClient();
  const { client } = useEnvironment();
  const [overlap, setOverlap] = useState<Overlap>('PT24H');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const rotate = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const { new_key: created } = await callOperation(client, apiKeyRotate, {
        id: apiKey.id,
        overlap,
      });
      const { secret, ...key } = created;
      await invalidateKeys(queryClient);
      onRotated({ key, token: secret ?? key.token ?? '' });
    } catch (error) {
      setProblem(problemOf(error, apiKey.kind as KeyKind).problem);
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title={t(m.rotate.title, { name: apiKey.name })}
      description={t(m.rotate.body)}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>
            {t(m.actions.cancel)}
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => void rotate()}>
            {t(m.rotate.confirm)}
          </Button>
        </>
      }
    >
      <SettingsField
        id={id}
        label={t(m.rotate.overlap)}
        error={problem ? t(problem.message, problem.params) : undefined}
      >
        {(control) => (
          <Select
            {...control}
            value={overlap}
            onValueChange={(next) => {
              setOverlap(next as Overlap);
            }}
            options={OVERLAPS.map((value) => ({ value, label: t(m.rotate.options[value]) }))}
          />
        )}
      </SettingsField>
    </Dialog>
  );
}
