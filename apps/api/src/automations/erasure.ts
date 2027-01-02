import { encodePublicId } from '@commerce/contracts';
import { and, db, eq, inArray, isNull, schema, sql } from '@commerce/db';

// F19 §8.1.5 GDPR erasure of the F19 data of one customer (slice F19.35). Consent keeps its
// status and time as proof but loses the address hash, IP and browser; messages keep what
// reporting counts but no address, subject or body. Suppression entries stay: an erased address
// must still be blocked.

async function eraseMessages(which: ReturnType<typeof and>): Promise<number> {
  const messages = db.select({ id: schema.message.id }).from(schema.message).where(which);
  await db.delete(schema.messageContent).where(inArray(schema.messageContent.message_id, messages));
  await db
    .update(schema.messageEvent)
    .set({ url: null, ip_hash: null, user_agent_hash: null, detail: {} })
    .where(inArray(schema.messageEvent.message_id, messages));
  const { rowCount } = await db
    .update(schema.message)
    .set({
      to_address: null,
      to_address_hash: null,
      recipient_domain_group: null,
      subject: null,
      tracked_links: [],
      render_data: {},
      send_options: {},
      error_message: null,
    })
    .where(which);
  return rowCount ?? 0;
}

/** Messages to an address without a customer, and the stored events that carry it. */
export async function eraseGuestMessages(email: string, hash: string | null): Promise<number> {
  const messages =
    hash === null
      ? 0
      : await eraseMessages(
          and(isNull(schema.message.customer_id), eq(schema.message.to_address_hash, hash)),
        );
  await db
    .update(schema.notificationTrigger)
    .set({ data: sql`'{}'::jsonb` })
    .where(
      sql`lower(${email}) in (lower(${schema.notificationTrigger.data}->>'email'),
        lower(${schema.notificationTrigger.data}->>'customer_email'))`,
    );
  return messages;
}

/** Runs in the environment scope. Idempotent: a second run finds nothing left to clear. */
export async function eraseCustomerData(customerId: string): Promise<void> {
  await eraseMessages(eq(schema.message.customer_id, customerId));
  await db
    .update(schema.messagingConsent)
    .set({ address_hash: null, ip_address: null, user_agent: null })
    .where(eq(schema.messagingConsent.customer_id, customerId));
  await db
    .update(schema.messagingConsentEvent)
    .set({ address_hash: null, ip_address: null, user_agent: null })
    .where(eq(schema.messagingConsentEvent.customer_id, customerId));
  // Stored domain events still waiting for (or done with) a notification hold the address.
  await db
    .update(schema.notificationTrigger)
    .set({ data: sql`'{}'::jsonb` })
    .where(
      inArray(schema.notificationTrigger.subject_id, [
        customerId,
        encodePublicId('cus', customerId),
      ]),
    );
  await db.delete(schema.customerProfile).where(eq(schema.customerProfile.customer_id, customerId));
}
