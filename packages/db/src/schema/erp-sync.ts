// F24 addendum, ERP push sync (slice F24.19). Spec: spec/features/F24-erp-push-sync.md §5.
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { environmentId, standardColumns, tenantIsolation, timestamptz } from '../columns.js';
import { apiKey } from './api-keys.js';
import { integrationConnection } from './integrations.js';
import { environment } from './tenancy.js';

export const ERP_SYNC_DIRECTION_VALUES = ['push', 'pull'] as const;
export type ErpSyncRejection = { index: number; key: string; code: string; field?: string };

/** §5.1 `erp_sync_binding` (`esb`): the API key that speaks for a connection. */
export const erpSyncBinding = pgTable(
  'erp_sync_binding',
  {
    ...standardColumns(),
    environment_id: environmentId().references(() => environment.id, { onDelete: 'cascade' }),
    connection_id: uuid('connection_id')
      .notNull()
      .references(() => integrationConnection.id, { onDelete: 'cascade' }),
    api_key_id: uuid('api_key_id')
      .notNull()
      .references(() => apiKey.id, { onDelete: 'cascade' }),
    note: text('note'),
  },
  (t) => [
    tenantIsolation('environment'),
    uniqueIndex('ux_erp_sync_binding_key').on(t.environment_id, t.api_key_id),
    index('ix_erp_sync_binding_connection').on(t.environment_id, t.connection_id),
    check('erp_sync_binding_note_length', sql`char_length(${t.note}) <= 200`),
  ],
);
export type ErpSyncBindingRow = typeof erpSyncBinding.$inferSelect;

/** §5.2 `erp_sync_run` (`esr`): one push or pull. */
export const erpSyncRun = pgTable(
  'erp_sync_run',
  {
    ...standardColumns(),
    environment_id: environmentId().references(() => environment.id, { onDelete: 'cascade' }),
    connection_id: uuid('connection_id')
      .notNull()
      .references(() => integrationConnection.id, { onDelete: 'cascade' }),
    profile: text('profile').notNull(),
    direction: text('direction', { enum: ERP_SYNC_DIRECTION_VALUES }).notNull(),
    dataset: text('dataset').notNull(),
    as_of: timestamptz('as_of'),
    received: integer('received').notNull(),
    applied: integer('applied').notNull(),
    unchanged: integer('unchanged').notNull(),
    rejected: integer('rejected').notNull(),
    rejected_sample: jsonb('rejected_sample').$type<ErpSyncRejection[]>().notNull().default([]),
    duration_ms: integer('duration_ms').notNull(),
    request_id: text('request_id').notNull(),
  },
  (t) => [
    tenantIsolation('environment'),
    index('ix_erp_sync_run_connection').on(
      t.environment_id,
      t.connection_id,
      sql`${t.created_at} desc`,
    ),
    check('erp_sync_run_direction_enum', sql`${t.direction} IN ('push', 'pull')`),
  ],
);
export type ErpSyncRunRow = typeof erpSyncRun.$inferSelect;
