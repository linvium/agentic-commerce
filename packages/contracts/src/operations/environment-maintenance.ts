// F02 BR-F02-57: maintenance as `environment.*` and `dashboard.context` return it.
import { z } from 'zod';

/** Why shoppers find the shop closed, and until when (BR-F02-57). */
export const EnvironmentMaintenanceSchema = z.object({
  /** What shoppers read; null for the storefront's own text. */
  message: z.string().nullable(),
  started_at: z.iso.datetime(),
  /** A hint for shoppers and clients: the shop never opens by itself at this time. */
  expected_end_at: z.iso.datetime().nullable(),
  /** When it ends by itself; null for maintenance of the platform. */
  auto_ends_at: z.iso.datetime().nullable(),
});
export type EnvironmentMaintenance = z.infer<typeof EnvironmentMaintenanceSchema>;

/** The latest expected end `environment.set_maintenance` accepts. */
export const MAINTENANCE_MAX_DAYS = 30;
