import { ApiError, erpSyncError } from '@commerce/contracts';
import { z } from 'zod';

// F24 addendum §5.3: `settings.erp_sync` of an ERP connection. References are an id or
// `ext:<external_reference>`. Nothing is required here: a push asks for what it needs.

const Reference = z.string().min(1).max(300);

export const ErpSyncSettingsSchema = z.object({
  channel: Reference.optional(),
  warehouse: Reference.optional(),
  product_type: Reference.optional(),
  tax_classes: z.record(z.string(), Reference).optional(),
  groups: z
    .array(z.object({ code: z.string().min(1), customer_group: Reference, price_list: Reference }))
    .optional(),
  payment_codes: z.record(z.string(), z.string()).optional(),
  shipping_item_code: z.string().min(1).max(16).default('TRO_POSTARINA'),
  product_update_fields: z
    .array(z.enum(['name', 'category', 'barcode', 'weight', 'tax_class', 'active']))
    .default(['name', 'category', 'barcode', 'weight', 'tax_class', 'active']),
  stock_quantity_meaning: z.enum(['on_hand', 'available']).default('on_hand'),
  order_export: z.enum(['placed', 'paid']).default('placed'),
});
export type ErpSyncSettings = z.infer<typeof ErpSyncSettingsSchema>;

export function parseSettings(connectionSettings: Record<string, unknown>): ErpSyncSettings {
  const parsed = ErpSyncSettingsSchema.safeParse(connectionSettings['erp_sync'] ?? {});
  if (parsed.success) return parsed.data;
  const setting = parsed.error.issues[0]?.path.map(String).join('.') ?? 'erp_sync';
  throw erpSyncError('ERP_SYNC_SETTINGS_INCOMPLETE', undefined, { setting });
}

/**
 * The owner's record behind a required reference setting, read with its own operation. Missing or
 * unknown fails the push (§5.3).
 */
export async function requiredReference<T>(
  setting: string,
  value: string | undefined,
  read: (reference: string) => Promise<T>,
): Promise<T> {
  const incomplete = () => erpSyncError('ERP_SYNC_SETTINGS_INCOMPLETE', undefined, { setting });
  if (value === undefined) throw incomplete();
  try {
    return await read(value);
  } catch (error) {
    if (error instanceof ApiError && error.items[0]?.code === 'NOT_FOUND') throw incomplete();
    throw error;
  }
}
