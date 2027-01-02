import type { ApiKey } from '@commerce/contracts';
import { useChannelFilter } from '../../../shared/channel-filter';
import { useFormat, useT } from '../../../shared/i18n';
import { StatusBadge } from '../../../shared/ui';
import { apiKeyMessages as m } from '../lib/messages';
import { accessLabel, creatorLabel, KEY_STATUS, tokenOf } from '../lib/present';

type CellProps = { apiKey: ApiKey };

export function TokenCell({ apiKey }: CellProps) {
  return (
    <code className="num block max-w-64 truncate text-xs" title={tokenOf(apiKey)}>
      {tokenOf(apiKey)}
    </code>
  );
}

export function AccessCell({ apiKey }: CellProps) {
  const t = useT();
  return <>{accessLabel(t, apiKey)}</>;
}

export function ChannelsCell({ apiKey }: CellProps) {
  const channels = useChannelFilter()?.channels ?? [];
  return (
    <>
      {(apiKey.channel_ids ?? [])
        .map((id) => channels.find((channel) => channel.id === id)?.code ?? id)
        .join(', ')}
    </>
  );
}

export function StatusCell({ apiKey }: CellProps) {
  const t = useT();
  const format = useFormat();
  const status = KEY_STATUS[apiKey.status];
  return (
    <span className="flex flex-wrap items-center gap-x-2">
      <StatusBadge tone={status.tone}>{t(status.label)}</StatusBadge>
      {apiKey.status === 'rolling_expiry' && apiKey.overlap_ends_at ? (
        <span className="text-muted-fg text-xs">
          {t(m.worksUntil, { date: format.dateTime(apiKey.overlap_ends_at) })}
        </span>
      ) : null}
    </span>
  );
}

export function LastUsedCell({ apiKey }: CellProps) {
  const t = useT();
  const format = useFormat();
  if (apiKey.last_used_at === null) {
    return <span className="text-muted-fg">{t(m.neverUsed)}</span>;
  }
  return <span title={apiKey.last_used_ip ?? ''}>{format.relative(apiKey.last_used_at)}</span>;
}

export function ExpiresCell({ apiKey }: CellProps) {
  const t = useT();
  const format = useFormat();
  return apiKey.expires_at === null ? (
    <span className="text-muted-fg">{t(m.never)}</span>
  ) : (
    <span className="num">{format.date(apiKey.expires_at)}</span>
  );
}

export function CreatorCell({ apiKey }: CellProps) {
  const t = useT();
  return <>{creatorLabel(t, apiKey)}</>;
}
