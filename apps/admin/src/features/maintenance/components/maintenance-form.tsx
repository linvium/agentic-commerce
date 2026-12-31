import { MAINTENANCE_MAX_DAYS, type EnvironmentMaintenance } from '@commerce/contracts';
import { useState } from 'react';
import { UnsavedChangesDialog, useUnsavedGuard } from '../../../shared/form';
import { useFormat, useT } from '../../../shared/i18n';
import { DateTimeInput } from '../../../shared/inputs';
import { SettingsField, SettingsRow, SettingsSection } from '../../../shared/settings';
import { Button, ConfirmDialog, StatusBadge, Textarea } from '../../../shared/ui';
import { maintenanceMessages as m } from '../lib/messages';

const MESSAGE_MAX = 500;
const DAY_MS = 24 * 60 * 60 * 1000;

export type Notice = { message: string | null; expected_end_at: string | null };

type MaintenanceFormProps = {
  storeName: string;
  timeZone: string;
  maintenance: EnvironmentMaintenance | null;
  writable: boolean;
  saving: boolean;
  onClose: (notice: Notice) => void;
  onOpen: () => void;
};

type EndProblem = 'past' | 'tooFar';

function endProblem(end: string): EndProblem | null {
  if (end === '') return null;
  const left = Date.parse(end) - Date.now();
  if (left <= 0) return 'past';
  return left > MAINTENANCE_MAX_DAYS * DAY_MS ? 'tooFar' : null;
}

export function MaintenanceForm({
  storeName,
  timeZone,
  maintenance,
  writable,
  saving,
  onClose,
  onOpen,
}: MaintenanceFormProps) {
  const t = useT();
  const format = useFormat();
  const [message, setMessage] = useState(maintenance?.message ?? '');
  const [end, setEnd] = useState(maintenance?.expected_end_at ?? '');
  const [problem, setProblem] = useState<EndProblem | null>(null);
  const [confirming, setConfirming] = useState(false);
  const closed = maintenance !== null;
  const dirty =
    message.trim() !== (maintenance?.message ?? '') || end !== (maintenance?.expected_end_at ?? '');
  const guard = useUnsavedGuard(dirty && writable && !saving);
  const shown = (time: string) => format.dateTime(time, undefined, timeZone);
  const disabled = !writable || saving;

  const submit = () => {
    const found = endProblem(end);
    setProblem(found);
    if (found !== null) return;
    if (closed) save();
    else setConfirming(true);
  };
  const save = () => {
    onClose({
      message: message.trim() === '' ? null : message.trim(),
      expected_end_at: end === '' ? null : end,
    });
  };

  return (
    <>
      <SettingsSection title={t(m.status.title)} description={t(m.status.help)}>
        <SettingsRow>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
              <StatusBadge tone={closed ? 'bad' : 'ok'}>
                {t(closed ? m.status.closed : m.status.open)}
              </StatusBadge>
              <p className="text-sm">
                {closed
                  ? t(m.status.since, { time: shown(maintenance.started_at) })
                  : t(m.status.openText)}
              </p>
              {closed && maintenance.auto_ends_at !== null ? (
                <p className="text-muted-fg text-xs leading-relaxed">
                  {t(m.status.autoEnd, { time: shown(maintenance.auto_ends_at) })}
                </p>
              ) : null}
            </div>
            {closed && writable ? (
              <Button variant="primary" disabled={saving} onClick={onOpen}>
                {t(m.actions.open)}
              </Button>
            ) : null}
          </div>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title={t(m.notice.title)} description={t(m.notice.help)}>
        <SettingsRow>
          <SettingsField
            id="maintenance-message"
            label={t(m.notice.message)}
            help={
              <>
                {t(m.notice.messageHelp)}
                <span className="num ml-1">
                  {t(m.notice.messageLength, { length: message.length, max: MESSAGE_MAX })}
                </span>
              </>
            }
          >
            {(control) => (
              <Textarea
                {...control}
                rows={3}
                maxLength={MESSAGE_MAX}
                disabled={disabled}
                value={message}
                onChange={(event) => {
                  setMessage(event.target.value);
                }}
              />
            )}
          </SettingsField>
        </SettingsRow>
        <SettingsRow>
          <SettingsField
            id="maintenance-end"
            label={t(m.notice.end)}
            help={t(m.notice.endHelp, { days: MAINTENANCE_MAX_DAYS })}
            error={
              problem === null
                ? undefined
                : t(problem === 'past' ? m.notice.past : m.notice.tooFar, {
                    days: MAINTENANCE_MAX_DAYS,
                  })
            }
          >
            {() => (
              <DateTimeInput
                mode="datetime"
                label={t(m.notice.end)}
                value={end}
                timeZone={timeZone}
                disabled={disabled}
                invalid={problem !== null}
                onChange={(next) => {
                  setEnd(next);
                  setProblem(null);
                }}
              />
            )}
          </SettingsField>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title={t(m.effects.title)}>
        <SettingsRow>
          <ul className="flex list-disc flex-col gap-1.5 pl-4 text-sm">
            <li>{t(m.effects.customers)}</li>
            <li>{t(m.effects.staff)}</li>
            <li>{t(m.effects.systems)}</li>
            <li>{t(m.effects.waits)}</li>
            <li>{t(m.effects.paid)}</li>
          </ul>
        </SettingsRow>
      </SettingsSection>

      {writable ? (
        <div className="flex justify-end">
          <Button variant={closed ? 'secondary' : 'danger'} disabled={saving} onClick={submit}>
            {t(closed ? m.actions.save : m.actions.close)}
          </Button>
        </div>
      ) : null}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        destructive
        title={t(m.actions.confirmTitle, { store: storeName })}
        body={t(m.actions.confirmBody)}
        confirmLabel={t(m.actions.close)}
        onConfirm={save}
      />
      <UnsavedChangesDialog guard={guard} />
    </>
  );
}
