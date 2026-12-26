import {
  ApiError,
  decodePublicId,
  encodePublicId,
  type StaffNotification,
  type staffNotificationArchive,
  type staffNotificationCountUnread,
  type staffNotificationList,
  type staffNotificationMarkRead,
  type staffNotificationMarkUnread,
  type staffNotificationUnarchive,
} from '@commerce/contracts';
import { db, schema, sql, type SQL } from '@commerce/db';
import type { OperationContext, OperationHandler } from '../gateway/handlers.js';
import { buildPage, keysetWhere, orderBy, type SortColumns } from '../lists/index.js';
import { selfOf } from './support.js';

// F25 §9.4 the inbox: everything here is about the caller's own notifications in the environment.

const table = schema.staffNotification;
const SORT: SortColumns = {
  last_occurred_at: sql`date_trunc('milliseconds', ${table.last_occurred_at})`,
  id: sql`${table.id}`,
};
const LATEST_FIRST = [
  { field: 'last_occurred_at', direction: 'desc', nulls: 'last' },
  { field: 'id', direction: 'desc', nulls: 'last' },
] as const;

const UNREAD = sql`${table.read_at} is null and ${table.archived_at} is null`;
const STATES = {
  all: sql`${table.archived_at} is null`,
  unread: UNREAD,
  read: sql`${table.read_at} is not null and ${table.archived_at} is null`,
  archived: sql`${table.archived_at} is not null`,
} as const;

const iso = (value: Date | null) => (value === null ? null : value.toISOString());
const present = (row: schema.StaffNotificationRow): StaffNotification => ({
  id: encodePublicId('snt', row.id),
  alert_type: row.alert_type,
  severity: row.severity,
  title: row.title,
  body: row.body,
  link: row.link,
  occurrence_count: row.occurrence_count,
  last_occurred_at: row.last_occurred_at.toISOString(),
  read_at: iso(row.read_at),
  archived_at: iso(row.archived_at),
  created_at: row.created_at.toISOString(),
});

export function inboxHandlers() {
  const mine = (context: OperationContext) => {
    if (!context.environment) throw new ApiError({ code: 'ENVIRONMENT_REQUIRED' });
    return sql`${table.environment_id} = ${context.environment.id}::uuid
      and ${table.recipient_user_id} = ${selfOf(context)}::uuid and ${table.in_app}
      and ${table.expires_at} > now()`;
  };

  /** Unknown ids (another person's included) are left alone; a malformed one is refused. */
  const chosen = (ids: readonly string[]): SQL =>
    sql`${table.id} in (${sql.join(
      ids.map((id, index) => {
        const uuid = decodePublicId('snt', id);
        if (!uuid) {
          throw new ApiError({ code: 'INVALID_REFERENCE', field: `ids.${String(index)}` });
        }
        return sql`${uuid}::uuid`;
      }),
      sql`, `,
    )})`;

  async function change(
    context: OperationContext,
    which: SQL,
    values: Partial<Pick<schema.StaffNotificationRow, 'read_at' | 'archived_at'>>,
  ) {
    const rows = await db
      .update(table)
      .set(values)
      .where(sql`${mine(context)} and ${which}`)
      .returning({ id: table.id });
    return { updated: rows.length };
  }

  const list: OperationHandler<typeof staffNotificationList> = async (input, context) => {
    const query = {
      op: 'staff_notification.list',
      filter: { state: input.state, severity: input.severity ?? null, user: selfOf(context) },
      sort: LATEST_FIRST,
    };
    const after = input.after ? context.cursors.verify(input.after, query) : undefined;
    const rows = await db
      .select()
      .from(table)
      .where(
        sql`${mine(context)} and ${STATES[input.state]}
          ${input.severity ? sql`and ${table.severity} = ${input.severity}` : sql``}
          ${after ? sql`and ${keysetWhere(LATEST_FIRST, after, SORT)}` : sql``}`,
      )
      .orderBy(orderBy(LATEST_FIRST, SORT))
      .limit(input.first + 1);
    const page = buildPage(
      rows,
      { first: input.first, sort: [...LATEST_FIRST], after: input.after },
      query,
      context.cursors,
    );
    return { ...page, items: page.items.map(present) };
  };

  const countUnread: OperationHandler<typeof staffNotificationCountUnread> = async (
    _input,
    context,
  ) => {
    const where = sql`${mine(context)} and ${UNREAD}`;
    const counted = await db
      .select({ severity: table.severity, count: sql<number>`count(*)::int` })
      .from(table)
      .where(where)
      .groupBy(table.severity);
    const by_severity = { info: 0, warning: 0, critical: 0 };
    for (const row of counted) by_severity[row.severity] = row.count;
    const count = by_severity.info + by_severity.warning + by_severity.critical;
    const [latest] =
      count === 0
        ? []
        : await db.select().from(table).where(where).orderBy(orderBy(LATEST_FIRST, SORT)).limit(1);
    return { count, by_severity, latest: latest ? present(latest) : null };
  };

  const markRead: OperationHandler<typeof staffNotificationMarkRead> = (input, context) => {
    if (input.ids === undefined && input.all !== true) {
      throw new ApiError({ code: 'REQUIRED', field: 'ids' });
    }
    const which = input.ids
      ? chosen(input.ids)
      : sql`${table.archived_at} is null${
          input.before ? sql` and ${table.last_occurred_at} <= ${new Date(input.before)}` : sql``
        }`;
    return change(context, sql`${table.read_at} is null and ${which}`, { read_at: new Date() });
  };
  const markUnread: OperationHandler<typeof staffNotificationMarkUnread> = (input, context) =>
    change(context, sql`${table.archived_at} is null and ${chosen(input.ids)}`, { read_at: null });

  const archive: OperationHandler<typeof staffNotificationArchive> = async (input, context) => {
    if (input.ids === undefined && input.all_read !== true) {
      throw new ApiError({ code: 'REQUIRED', field: 'ids' });
    }
    const which = input.ids ? chosen(input.ids) : sql`${table.read_at} is not null`;
    return change(context, sql`${table.archived_at} is null and ${which}`, {
      archived_at: new Date(),
    });
  };
  const unarchive: OperationHandler<typeof staffNotificationUnarchive> = (input, context) =>
    change(context, sql`${table.archived_at} is not null and ${chosen(input.ids)}`, {
      archived_at: null,
      read_at: new Date(),
    });

  return { list, countUnread, markRead, markUnread, archive, unarchive };
}
