import type { StorefrontLayoutSummary } from '@commerce/contracts';
import { useFormat, useT } from '../../../shared/i18n';
import { StatusBadge } from '../../../shared/ui';
import { layoutsMessages as m } from '../lib/messages';

const TONE = { draft: 'neutral', published: 'ok', changed: 'info' } as const;

/** The computed state of a layout (§7.1), and whether it needs attention. */
export function LayoutState({
  layout,
  timeZone,
}: {
  layout: Pick<StorefrontLayoutSummary, 'state' | 'attention_state' | 'schedule'>;
  timeZone: string;
}) {
  const t = useT();
  const format = useFormat();
  const next = layout.schedule?.publish_at ?? layout.schedule?.return_at;
  return (
    <span className="flex flex-wrap gap-1.5">
      {layout.attention_state === 'needs_attention' ? (
        <StatusBadge tone="warn">{t(m.states.attention)}</StatusBadge>
      ) : null}
      <StatusBadge tone={TONE[layout.state]}>{t(m.states[layout.state])}</StatusBadge>
      {next ? (
        <StatusBadge tone="info">
          {t(m.schedule.badge, { time: format.dateTime(next, undefined, timeZone) })}
        </StatusBadge>
      ) : null}
    </span>
  );
}
