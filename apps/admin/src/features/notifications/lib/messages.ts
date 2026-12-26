import { defineMessage } from '../../../shared/i18n';

const m = (key: string, source: string) =>
  defineMessage({ key: `notifications.inbox.${key}`, source });

/** Texts of the notification inbox (F25 §12.13). */
export const inboxMessages = {
  title: m('title', 'Notifications'),
  open: m(
    'open',
    '{count, plural, =0 {Notifications} one {Notifications, # unread} other {Notifications, # unread}}',
  ),
  views: m('views', 'Which notifications'),
  view: {
    unread: m('view.unread', 'Unread'),
    all: m('view.all', 'All'),
    archived: m('view.archived', 'Archived'),
  },
  importance: m('importance', 'Importance'),
  anyImportance: m('any_importance', 'Any importance'),
  severity: {
    info: m('severity.info', 'Info'),
    warning: m('severity.warning', 'Warning'),
    critical: m('severity.critical', 'Critical'),
  },
  settings: m('settings', 'Choose what you are told about'),
  markAllRead: m('mark_all_read', 'Mark all as read'),
  archiveRead: m('archive_read', 'Archive read'),
  markRead: m('mark_read', 'Mark as read: {title}'),
  markUnread: m('mark_unread', 'Mark as unread: {title}'),
  archive: m('archive', 'Archive: {title}'),
  unarchive: m('unarchive', 'Take out of the archive: {title}'),
  unread: m('unread', 'Unread'),
  times: m('times', '×{count}'),
  caughtUp: m('caught_up', 'You’re all caught up.'),
  none: m('none', 'Nothing here.'),
  loading: m('loading', 'Loading notifications'),
  loadMore: m('load_more', 'Show more'),
  arrived: m('arrived', 'New notification: {title}'),
  show: m('show', 'Open'),
};
