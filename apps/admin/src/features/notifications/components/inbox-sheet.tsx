import type { StaffNotification } from '@commerce/contracts';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { Settings } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../../shared/i18n';
import { Button, ErrorPanel, Select, Sheet, Tabs, TabsList, TabsTrigger } from '../../../shared/ui';
import { inboxQuery, type Client, type InboxView, type Severity } from '../api/queries';
import { useInboxChange } from '../hooks/use-inbox-change';
import { inboxMessages as m } from '../lib/messages';
import { NotificationItem } from './notification-item';
import { SkeletonRegion, TimelineRowsShape } from '../../../shared/detail';

const VIEWS: readonly InboxView[] = ['unread', 'all', 'archived'];
const SEVERITIES: readonly Severity[] = ['critical', 'warning', 'info'];

type InboxProps = {
  client: Client;
  /** `/org/store/environment`, in front of every link. */
  base: string;
  onClose: () => void;
};

/** The notification drawer (F25 §12.13). */
export function InboxSheet({
  open,
  onOpenChange,
  ...props
}: Omit<InboxProps, 'onClose'> & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT();
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t(m.title)}>
      <Inbox
        {...props}
        onClose={() => {
          onOpenChange(false);
        }}
      />
    </Sheet>
  );
}

function Inbox({ client, base, onClose }: InboxProps) {
  const t = useT();
  const router = useRouter();
  const [view, setView] = useState<InboxView>('unread');
  const [severity, setSeverity] = useState<Severity | null>(null);
  const inbox = useInfiniteQuery(inboxQuery(client, view, severity));
  const change = useInboxChange(client);
  const items = inbox.data?.pages.flatMap((page) => page.items) ?? [];
  const [latest] = items;

  const go = (route: string) => {
    onClose();
    void router.navigate({ href: `${base}${route}` });
  };
  const openItem = (item: StaffNotification) => {
    if (item.read_at === null) change.mutate({ do: 'read', id: item.id });
    if (item.link) go(item.link.route);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Tabs
          value={view}
          onValueChange={(next) => {
            setView(next as InboxView);
          }}
        >
          <TabsList aria-label={t(m.views)}>
            {VIEWS.map((key) => (
              <TabsTrigger key={key} value={key} className="max-sm:h-9!">
                {t(m.view[key])}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto max-sm:size-11!"
          aria-label={t(m.settings)}
          onClick={() => {
            go('/account/notifications');
          }}
        >
          <Settings aria-hidden="true" className="size-4" strokeWidth={1.75} />
        </Button>
      </div>
      <div className="flex items-center justify-between gap-2">
        <Select
          aria-label={t(m.importance)}
          className="w-40! shrink-0 max-sm:h-11!"
          value={severity ?? 'any'}
          onValueChange={(next) => {
            setSeverity(next === 'any' ? null : (next as Severity));
          }}
          options={[
            { value: 'any', label: t(m.anyImportance) },
            ...SEVERITIES.map((key) => ({ value: key, label: t(m.severity[key]) })),
          ]}
        />
        {view === 'unread' && severity === null && latest ? (
          <Button
            className="max-sm:h-11!"
            disabled={change.isPending}
            onClick={() => {
              change.mutate({ do: 'read_all', before: latest.last_occurred_at });
            }}
          >
            {t(m.markAllRead)}
          </Button>
        ) : null}
        {view === 'all' && items.some((item) => item.read_at !== null) ? (
          <Button
            className="max-sm:h-11!"
            disabled={change.isPending}
            onClick={() => {
              change.mutate({ do: 'archive_read' });
            }}
          >
            {t(m.archiveRead)}
          </Button>
        ) : null}
      </div>
      {inbox.isError ? (
        <ErrorPanel error={inbox.error} onRetry={() => void inbox.refetch()} />
      ) : null}
      {inbox.isPending ? (
        <SkeletonRegion>
          <TimelineRowsShape rows={5} />
        </SkeletonRegion>
      ) : null}
      {inbox.isSuccess && items.length === 0 ? (
        <p className="text-muted-fg py-10 text-center text-sm">
          {t(view === 'unread' && severity === null ? m.caughtUp : m.none)}
        </p>
      ) : null}
      <ul aria-label={t(m.title)} className="flex flex-col">
        {items.map((item) => (
          <NotificationItem
            key={item.id}
            item={item}
            onOpen={openItem}
            onChange={(next) => {
              change.mutate(next);
            }}
          />
        ))}
      </ul>
      {inbox.hasNextPage ? (
        <Button disabled={inbox.isFetchingNextPage} onClick={() => void inbox.fetchNextPage()}>
          {t(m.loadMore)}
        </Button>
      ) : null}
    </div>
  );
}
