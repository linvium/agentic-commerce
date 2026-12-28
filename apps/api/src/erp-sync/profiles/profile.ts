import type { OrderExport, PushBatch } from '../canonical.js';
import type { ErpSyncSettings } from '../settings.js';

// F24 addendum §6: a profile is the code for one ERP. It only translates.

export type ErpProfile = {
  /** The integration definition key. */
  key: string;
  /** Throws `ApiError` (INVALID, ERP_SYNC_DATASET_UNKNOWN, ERP_SYNC_TOO_MANY_RECORDS) for a bad envelope. */
  parsePush(body: Record<string, unknown>): PushBatch;
  /** The document of a pull, in the ERP's own field names. */
  renderOrders(
    orders: OrderExport[],
    meta: { hasMore: boolean; now: Date; timeZone: string },
    settings: ErpSyncSettings,
  ): Record<string, unknown>;
  /** The profile's own dataset names and record limits, for `erp_sync.info`. */
  describe(): { datasets: string[]; maxRecords: Record<string, number> };
};
