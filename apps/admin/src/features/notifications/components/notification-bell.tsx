import type { StaffNotification } from '@commerce/contracts';
import { hashKey, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { Bell } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';
import { useFormat, useT } from '../../../shared/i18n';
import { cn, useToast } from '../../../shared/ui';
import { refreshInbox, unreadQuery, type Client } from '../api/queries';
import { inboxMessages as m } from '../lib/messages';
import { InboxSheet } from './inbox-sheet';

const MAX_BADGE = 99;

/** The bell with the number of unread notifications; opens the inbox (F25 §12.13). */
export function NotificationBell({
  client,
  base,
  collapsed,
  className,
}: {
  client: Client;
  /** `/org/store/environment`, in front of every link. */
  base: string;
  /** Only the icon, in the folded sidebar. */
  collapsed: boolean;
  className: string;
}) {
  const t = useT();
  const format = useFormat();
  const [open, setOpen] = useState(false);
  const { data } = useQuery(unreadQuery(client));
  const arrived = useArrival(client, base);
  const count = data?.count ?? 0;
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={t(m.open, { count })}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
      >
        <span className="relative">
          <Bell aria-hidden="true" className="size-4" strokeWidth={1.75} />
          {collapsed && count > 0 ? (
            <span
              aria-hidden="true"
              className="bg-bad-dot absolute -top-0.5 -right-0.5 size-2 rounded-full"
            />
          ) : null}
        </span>
        {collapsed ? null : (
          <>
            <span className="flex-1 text-left">{t(m.title)}</span>
            {count === 0 ? null : (
              <span
                className={cn(
                  'num rounded-full px-1.5 text-xs font-medium',
                  (data?.by_severity.critical ?? 0) > 0
                    ? 'bg-bad-bg text-bad-fg'
                    : 'bg-info-bg text-info-fg',
                )}
              >
                {count > MAX_BADGE ? `${format.number(MAX_BADGE)}+` : format.number(count)}
              </span>
            )}
          </>
        )}
      </button>
      <span aria-live="polite" className="sr-only">
        {arrived}
      </span>
      <InboxSheet client={client} base={base} open={open} onOpenChange={setOpen} />
    </>
  );
}

/**
 * What to announce when a notification arrives while the dashboard is open; a critical one also
 * raises a toast. What was there when the dashboard opened is not news.
 */
function useArrival(client: Client, base: string) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [arrived, setArrived] = useState('');

  const onArrival = useEffectEvent(({ title, severity, link }: StaffNotification) => {
    const message = t(m.arrived, { title });
    if (severity !== 'critical') {
      setArrived(message);
      return;
    }
    toast.show({
      message,
      durationMs: 15_000,
      ...(link === null
        ? {}
        : {
            action: {
              label: t(m.show),
              onSelect: () => void router.navigate({ href: `${base}${link.route}` }),
            },
          }),
    });
  });

  // Synchronizes with the answers of the poll, which live in the query cache outside React.
  useEffect(() => {
    const { queryKey } = unreadQuery(client);
    const key = hashKey(queryKey);
    let last: { id: string | null; at: string } | null = null;
    const look = () => {
      const data = queryClient.getQueryData(queryKey);
      if (data === undefined) return;
      const { latest } = data;
      if (last === null) {
        last = { id: latest?.id ?? null, at: latest?.last_occurred_at ?? new Date().toISOString() };
        return;
      }
      // Reading the latest one leaves an older one on top: not an arrival.
      if (latest === null || latest.last_occurred_at <= last.at) return;
      const known = latest.id === last.id;
      last = { id: latest.id, at: latest.last_occurred_at };
      void refreshInbox(queryClient);
      if (!known) onArrival(latest);
    };
    look();
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return;
      if (event.query.queryHash === key) look();
    });
  }, [queryClient, client]);
  return arrived;
}
