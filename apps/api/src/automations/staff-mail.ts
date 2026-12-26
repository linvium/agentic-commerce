import { NOTIFICATION_CATALOG } from '@commerce/contracts';
import type { MerchantStaffMail } from '../staff-notifications/ports.js';
import { effectiveSetting } from './notifications.js';

/** F19's answer to the F25 router: does it mail this alert itself (`staff.*`, email switched on)? */
export class F19StaffMail implements MerchantStaffMail {
  async mails(alertType: string, channelId: string | null): Promise<boolean> {
    for (const entry of NOTIFICATION_CATALOG) {
      if (entry.staffAlertType !== alertType || entry.triggers.length === 0) continue;
      if ((await effectiveSetting(entry, 'email', channelId)).isEnabled) return true;
    }
    return false;
  }
}
