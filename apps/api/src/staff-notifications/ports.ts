import type { EmailMessage } from '@commerce/auth';
import type { Redis } from 'ioredis';
import type { AuditWriter } from '../audit/ports.js';
import { DatabaseAuditWriter } from '../audit/writer.js';
import {
  DbStaffMemberDirectory,
  type StaffMemberDirectory,
} from '../automations/notification-ports.js';

// Ports of the staff alerts (slices F05.13 and F25.9). Tests pass fakes.

export type WaitingOrder = { id: string; number: string; channelId: string; hours: number };

/** What the alerts need to know about orders; F18 answers (`orders/staff-alert-facts.ts`). */
export interface OrderAlertFacts {
  order(orderId: string): Promise<{ number: string; channelId: string } | null>;
  isFirstOrder(orderId: string): Promise<boolean>;
  /** The usual order total in a currency, or null while there are too few orders to tell. */
  averageTotal(currency: string): Promise<string | null>;
  /** Orders ready to be packed for at least `hours`. */
  waiting(hours: number, now: Date): Promise<WaitingOrder[]>;
}
export class NoOrderFacts implements OrderAlertFacts {
  order = () => Promise.resolve(null);
  isFirstOrder = () => Promise.resolve(false);
  averageTotal = () => Promise.resolve(null);
  waiting = () => Promise.resolve([]);
}

/**
 * F19 mails some staff alerts itself, with the merchant's templates (F19 §8.16 `staff.*`). The
 * router asks, so nobody gets the same alert twice.
 */
export interface MerchantStaffMail {
  mails(alertType: string, channelId: string | null): Promise<boolean>;
}
export class NoMerchantStaffMail implements MerchantStaffMail {
  mails = () => Promise.resolve(false);
}

/** The platform mailer (`PlatformMailer` of @commerce/auth), when one is configured. */
export type StaffAlertMailer = { send(message: EmailMessage): Promise<void> };

export type StaffNotificationsDependencies = {
  audit: AuditWriter;
  members: StaffMemberDirectory;
  orders: OrderAlertFacts;
  merchantMail: MerchantStaffMail;
  /** Without one no alert is emailed from here, and digests are not offered to F19 either. */
  mailer: StaffAlertMailer | null;
  dashboardBaseUrl: string;
  now: () => Date;
  jobsConnection?: Redis | undefined;
};

export function resolveStaffNotifications(
  options: Partial<StaffNotificationsDependencies> = {},
): StaffNotificationsDependencies {
  return {
    audit: options.audit ?? new DatabaseAuditWriter(),
    members: options.members ?? new DbStaffMemberDirectory(),
    orders: options.orders ?? new NoOrderFacts(),
    merchantMail: options.merchantMail ?? new NoMerchantStaffMail(),
    mailer: options.mailer ?? null,
    dashboardBaseUrl: options.dashboardBaseUrl ?? 'http://localhost:5173',
    now: options.now ?? (() => new Date()),
    jobsConnection: options.jobsConnection,
  };
}
