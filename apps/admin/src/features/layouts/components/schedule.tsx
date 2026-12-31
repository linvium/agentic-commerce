import type { StorefrontLayout } from '@commerce/contracts';
import { useState } from 'react';
import { useFormat, useT } from '../../../shared/i18n';
import { DateTimeInput } from '../../../shared/inputs';
import { Button, Dialog } from '../../../shared/ui';
import type { LayoutEditor } from '../hooks/use-layout-editor';
import { layoutsMessages as m } from '../lib/messages';
import { FieldFrame } from './field-frame';

type Props = { layout: StorefrontLayout; editor: LayoutEditor; timeZone: string };

/** **Publish at a set time** (F27 §12.3): when the draft goes live and when it leaves again. */
export function ScheduleDialog({
  layout,
  editor,
  timeZone,
  onClose,
}: Props & { onClose: () => void }) {
  const t = useT();
  const [publishAt, setPublishAt] = useState(layout.schedule?.publish_at ?? '');
  const [returnAt, setReturnAt] = useState(layout.schedule?.return_at ?? '');
  const [past, setPast] = useState(false);
  const reversed =
    publishAt !== '' && returnAt !== '' && Date.parse(returnAt) <= Date.parse(publishAt);

  const submit = () => {
    if (Date.parse(publishAt) <= Date.now()) {
      setPast(true);
      return;
    }
    onClose();
    void editor.schedule({
      publish_at: publishAt,
      return_at: returnAt === '' ? null : returnAt,
    });
  };

  return (
    <Dialog
      open
      onOpenChange={onClose}
      title={t(m.schedule.title)}
      description={t(m.schedule.help)}
      footer={
        <>
          <Button onClick={onClose}>{t(m.schedule.cancel)}</Button>
          <Button variant="primary" disabled={publishAt === '' || reversed} onClick={submit}>
            {t(m.schedule.submit)}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <FieldFrame label={t(m.schedule.publishAt)} problem={past ? t(m.schedule.past) : undefined}>
          <DateTimeInput
            mode="datetime"
            label={t(m.schedule.publishAt)}
            value={publishAt}
            timeZone={timeZone}
            invalid={past}
            onChange={(next) => {
              setPublishAt(next);
              setPast(false);
            }}
          />
        </FieldFrame>
        {/* Only a published layout has a version to go back to. */}
        {layout.published_revision === null ? null : (
          <FieldFrame
            label={t(m.schedule.returnAt)}
            problem={reversed ? t(m.schedule.reversed) : undefined}
          >
            <DateTimeInput
              mode="datetime"
              label={t(m.schedule.returnAt)}
              value={returnAt}
              timeZone={timeZone}
              invalid={reversed}
              onChange={setReturnAt}
            />
          </FieldFrame>
        )}
      </div>
    </Dialog>
  );
}

/** What the shop will do by itself, and the way to stop it. */
export function ScheduleNote({
  layout,
  editor,
  timeZone,
  canPublish,
}: Props & { canPublish: boolean }) {
  const t = useT();
  const format = useFormat();
  if (layout.schedule === null) return null;
  const { publish_at: publishAt, return_at: returnAt } = layout.schedule;
  const shown = (time: string) => format.dateTime(time, undefined, timeZone);
  const text =
    publishAt === null
      ? t(m.schedule.returning, { time: shown(returnAt ?? '') })
      : returnAt === null
        ? t(m.schedule.waiting, { time: shown(publishAt) })
        : t(m.schedule.waitingReturn, { time: shown(publishAt), back: shown(returnAt) });
  return (
    <div
      role="status"
      className="bg-info-bg text-info-fg flex flex-wrap items-center justify-between gap-3 rounded-md p-3 text-sm"
    >
      <p>{text}</p>
      {canPublish ? (
        <Button
          size="sm"
          disabled={editor.busy}
          onClick={() => {
            void editor.cancelSchedule();
          }}
        >
          {t(publishAt === null ? m.schedule.keep : m.schedule.drop)}
        </Button>
      ) : null}
    </div>
  );
}
