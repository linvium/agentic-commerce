// F24 addendum, ERP push sync (slices F24.19–F24.24): the three calls an ERP makes, the key
// bindings and the run log. Handlers: apps/api/src/erp-sync.
import { z } from 'zod';
import { eventRegistry } from '../events.js';
import { listInput, listOutput } from '../list.js';
import { registry } from './registry.js';

export const ERP_SYNC_DIRECTIONS = ['push', 'pull'] as const;

const Timestamp = z.iso.datetime();
const Reference = z.string().min(1).max(100);

export const ErpSyncRecordResultSchema = z.object({
  index: z.number().int(),
  key: z.string(),
  status: z.enum(['rejected', 'warning']),
  code: z.string(),
  field: z.string().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type ErpSyncRecordResult = z.infer<typeof ErpSyncRecordResultSchema>;

/** §7.1: the same shape for every ERP profile. */
export const ErpSyncPushResultSchema = z.object({
  run_id: z.string(),
  dataset: z.string(),
  received: z.number().int(),
  applied: z.number().int(),
  unchanged: z.number().int(),
  rejected: z.number().int(),
  results: z.array(ErpSyncRecordResultSchema),
});
export type ErpSyncPushResult = z.infer<typeof ErpSyncPushResultSchema>;

export const erpSyncPush = registry.define({
  name: 'erp_sync.push',
  surface: 'admin',
  kind: 'action',
  title: 'Push data from an ERP',
  summary:
    'For an ERP that calls the platform (F24 addendum): the body is the ERP’s own JSON, translated by the profile of the connection the API key is bound to. Every record is applied on its own; refused records are listed in `results`.',
  input: z.looseObject({}),
  output: ErpSyncPushResultSchema,
  permissions: ['erp_sync:push'],
  destructive: true,
  mcp: { exclude: true },
  cost: { base: 50 },
  http: { method: 'POST', path: '/erp-sync/push', success: 200 },
});

/** §7.3: orders of one pull. */
export const ERP_SYNC_MAX_ORDERS = 200;
export const ERP_SYNC_DEFAULT_ORDERS = 50;

export const erpSyncPullOrders = registry.define({
  name: 'erp_sync.pull_orders',
  surface: 'admin',
  kind: 'read_action',
  title: 'Read the orders the ERP has not taken over',
  summary:
    'The oldest orders without an external reference, rendered by the profile of the connection the calling key is bound to. An order is returned on every call until the ERP acknowledges it.',
  input: z.object({
    limit: z.coerce.number().int().min(1).max(ERP_SYNC_MAX_ORDERS).optional(),
  }),
  output: z.looseObject({}),
  permissions: ['erp_sync:read'],
  mcp: { exclude: true },
  http: { method: 'GET', path: '/erp-sync/orders' },
});

export const erpSyncInfo = registry.define({
  name: 'erp_sync.info',
  surface: 'admin',
  kind: 'read_action',
  title: 'Check the ERP connection of a key',
  summary: 'The connection, profile, datasets and limits of the calling API key.',
  input: z.object({}),
  output: z.object({
    connection_id: z.string(),
    connection_name: z.string(),
    profile: z.string(),
    datasets: z.array(z.string()),
    max_records: z.record(z.string(), z.number().int()),
    server_time: Timestamp,
  }),
  permissions: ['erp_sync:read'],
  http: { method: 'GET', path: '/erp-sync/info', success: 200 },
});

export const ErpSyncBindingSchema = z.object({
  id: z.string(),
  connection_id: z.string(),
  api_key_id: z.string(),
  note: z.string().nullable(),
  version: z.number().int(),
  created_at: Timestamp,
  updated_at: Timestamp,
});
export type ErpSyncBinding = z.infer<typeof ErpSyncBindingSchema>;

export const erpSyncBindingList = registry.define({
  name: 'erp_sync_binding.list',
  surface: 'admin',
  kind: 'list',
  title: 'List ERP key bindings',
  summary: 'Which API key speaks for which ERP connection.',
  input: listInput({ connection_id: Reference.optional() }),
  output: listOutput(ErpSyncBindingSchema),
  permissions: ['erp_sync:manage'],
});

export const erpSyncBindingCreate = registry.define({
  name: 'erp_sync_binding.create',
  surface: 'admin',
  kind: 'create',
  title: 'Bind an API key to an ERP connection',
  summary:
    'Lets a restricted or secret key of this environment speak for an ERP connection. A key is bound to at most one connection.',
  input: z.object({
    connection_id: Reference,
    api_key_id: Reference,
    note: z.string().max(200).optional(),
  }),
  output: ErpSyncBindingSchema,
  permissions: ['erp_sync:manage'],
});

export const erpSyncBindingDelete = registry.define({
  name: 'erp_sync_binding.delete',
  surface: 'admin',
  kind: 'delete',
  title: 'Unbind an API key from an ERP connection',
  summary: 'The key can no longer push or read orders.',
  input: z.object({ id: Reference }),
  output: z.object({}),
  permissions: ['erp_sync:manage'],
  destructive: true,
});

export const ErpSyncRunSchema = z.object({
  id: z.string(),
  connection_id: z.string(),
  profile: z.string(),
  direction: z.enum(ERP_SYNC_DIRECTIONS),
  dataset: z.string(),
  as_of: Timestamp.nullable(),
  received: z.number().int(),
  applied: z.number().int(),
  unchanged: z.number().int(),
  rejected: z.number().int(),
  duration_ms: z.number().int(),
  request_id: z.string(),
  created_at: Timestamp,
});
export type ErpSyncRun = z.infer<typeof ErpSyncRunSchema>;

export const erpSyncRunList = registry.define({
  name: 'erp_sync_run.list',
  surface: 'admin',
  kind: 'list',
  title: 'List ERP sync runs',
  summary:
    'Pushes and order pulls, newest first. Filter by connection_id, dataset, direction or created_at; `has_rejected` keeps runs with refused records.',
  input: listInput({ has_rejected: z.union([z.boolean(), z.stringbool()]).optional() }),
  output: listOutput(ErpSyncRunSchema),
  permissions: ['erp_sync:manage'],
});

export const erpSyncRunGet = registry.define({
  name: 'erp_sync_run.get',
  surface: 'admin',
  kind: 'get',
  title: 'Get an ERP sync run',
  summary: 'One run with the first 100 refused records.',
  input: z.object({ id: Reference }),
  output: ErpSyncRunSchema.extend({
    rejected_sample: z.array(
      z.object({
        index: z.number().int(),
        key: z.string(),
        code: z.string(),
        field: z.string().optional(),
      }),
    ),
  }),
  permissions: ['erp_sync:manage'],
});

export const erpSyncPushCompleted = eventRegistry.define({
  type: 'erp_sync.push_completed',
  emitterModule: 'F24',
  subjectType: 'erp_sync_run',
  description: 'An ERP pushed a dataset (one event per call).',
  data: z.object({
    connection_id: z.string(),
    run_id: z.string(),
    dataset: z.string(),
    received: z.number().int(),
    applied: z.number().int(),
    unchanged: z.number().int(),
    rejected: z.number().int(),
  }),
  sample: {
    connection_id: 'con_2KqX7mQ2nWc9RtYb1KzLpE',
    run_id: 'esr_2KqX7mQ2nWc9RtYb1KzLpE',
    dataset: 'stock',
    received: 120,
    applied: 40,
    unchanged: 78,
    rejected: 2,
  },
  requiredPermission: 'erp_sync:manage',
});
