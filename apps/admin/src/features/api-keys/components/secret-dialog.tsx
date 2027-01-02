import { useState } from 'react';
import { useT } from '../../../shared/i18n';
import { Button, Checkbox, CopyButton, Dialog } from '../../../shared/ui';
import { apiKeyMessages as m } from '../lib/messages';

type SecretDialogProps = {
  token: string;
  /** A publishable key stays readable, so there is nothing to confirm. */
  readableLater: boolean;
  onClose: () => void;
};

/** §12.2 the new token; a secret is shown once, so the dialog waits for "I have stored it". */
export function SecretDialog({ token, readableLater, onClose }: SecretDialogProps) {
  const t = useT();
  const [stored, setStored] = useState(readableLater);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && stored) onClose();
      }}
      title={t(m.secret.title)}
      description={t(readableLater ? m.secret.publishableBody : m.secret.body)}
      footer={
        <Button variant="primary" disabled={!stored} onClick={onClose}>
          {t(m.actions.done)}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="bg-panel flex items-center gap-3 rounded-md p-3">
          <code className="num min-w-0 flex-1 text-sm break-all">{token}</code>
          <CopyButton text={token} label={t(m.actions.copyKey)} />
        </div>
        {readableLater ? null : (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={stored} onCheckedChange={setStored} />
            {t(m.secret.stored)}
          </label>
        )}
      </div>
    </Dialog>
  );
}
