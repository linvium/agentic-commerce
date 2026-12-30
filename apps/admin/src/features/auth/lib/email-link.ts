import { z } from 'zod';

/** Emailed links carry their one-time token as `?token=` (F01 §5.6); without one the link is not valid. */
export const emailLinkSearchSchema = z.object({ token: z.string().max(256).catch('') });
