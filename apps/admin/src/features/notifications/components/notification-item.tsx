import type { StaffNotification } from '@commerce/contracts';
import {
  Archive,
  ArchiveRestore,
  CircleAlert,
  Info,
  Mail,
  MailOpen,
  TriangleAlert,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useFormat, useT } from '../../../shared/i18n';
import { cn } from '../../../shared/ui';
import type { InboxChange } from '../api/queries';
import { inboxMessages as m } from '../lib/messages';

const SEVERITY = {
  info: { Icon: Info, className: 'text-info-fg' },
  warning: { Icon: TriangleAlert, className: 'text-warn-fg' },
  critical: { Icon: CircleAlert, className: 'text-bad-fg' },
} as const;

/** The importance as an icon with its name for screen readers, never colour alone. */
export function SeverityIcon({ severity }: { severity: StaffNotification['severity'] }) {
  const t = useT();
  const { Icon, className } = SEVERITY[severity];
  return (
    <span className={cn('mt-0.5 shrink-0', className)}>
      <Icon aria-hidden="true" className="size-4" strokeWidth={1.75} />
      <span className="sr-only">{t(m.severity[severity])}</span>
    </span>
  );
}

/** How many events one notification stands for (F25 §8.6.3). */
export function Occurrences({ count }: { count: number }) {
  const t = useT();
  const format = useFormat();
  if (count < 2) return null;
  return (
    <span className="num bg-subtle text-muted-fg rounded-full px-1.5 text-xs">
      {t(m.times, { count: format.number(count) })}
    </span>
  );
}

function ItemAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      className="text-muted-fg hover:bg-subtle hover:text-fg flex size-8 items-center justify-center rounded-md max-sm:size-11"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** One notification of the drawer (F25 §12.13): a click opens what it is about. */
export function NotificationItem({
  item,
  onOpen,
  onChange,
}: {
  item: StaffNotification;
  onOpen: (item: StaffNotification) => void;
  onChange: (change: InboxChange) => void;
}) {
  const t = useT();
  const format = useFormat();
  const unread = item.read_at === null;
  const { id, title } = item;
  return (
    <li className="border-border flex items-start gap-1 border-b py-1 last:border-b-0">
      <button
        type="button"
        className="hover:bg-subtle flex min-w-0 flex-1 items-start gap-2.5 rounded-md px-2 py-2 text-left text-sm"
        onClick={() => {
          onOpen(item);
        }}
      >
        <SeverityIcon severity={item.severity} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <span className={cn('min-w-0 break-words', unread && 'font-medium')}>{title}</span>
            <Occurrences count={item.occurrence_count} />
          </span>
          {item.body === null ? null : (
            <span className="text-muted-fg line-clamp-2 break-words">{item.body}</span>
          )}
          <span className="text-muted-fg text-xs">{format.relative(item.last_occurred_at)}</span>
        </span>
        {unread ? (
          <span className="mt-1.5 shrink-0">
            <span aria-hidden="true" className="bg-info-dot block size-2 rounded-full" />
            <span className="sr-only">{t(m.unread)}</span>
          </span>
        ) : null}
      </button>
      <span className="flex shrink-0">
        {item.archived_at === null ? (
          <>
            <ItemAction
              label={t(unread ? m.markRead : m.markUnread, { title })}
              onClick={() => {
                onChange({ do: unread ? 'read' : 'unread', id });
              }}
            >
              {unread ? (
                <MailOpen aria-hidden="true" className="size-4" strokeWidth={1.75} />
              ) : (
                <Mail aria-hidden="true" className="size-4" strokeWidth={1.75} />
              )}
            </ItemAction>
            <ItemAction
              label={t(m.archive, { title })}
              onClick={() => {
                onChange({ do: 'archive', id });
              }}
            >
              <Archive aria-hidden="true" className="size-4" strokeWidth={1.75} />
            </ItemAction>
          </>
        ) : (
          <ItemAction
            label={t(m.unarchive, { title })}
            onClick={() => {
              onChange({ do: 'unarchive', id });
            }}
          >
            <ArchiveRestore aria-hidden="true" className="size-4" strokeWidth={1.75} />
          </ItemAction>
        )}
      </span>
    </li>
  );
}
