import { sql } from '@commerce/db';
import {
  belongsTo,
  records,
  touched,
  type DataSubject,
  type PersonalDataSection,
} from '../customers/privacy/personal-data.js';
import { addressHash } from './consent-tokens.js';
import { normalizeAddress } from './consent.js';
import { eraseCustomerData, eraseGuestMessages } from './erasure.js';
import { mergeMessaging } from './merge.js';

// F14 §8.16, §8.17 the messages, consents and audiences of a person (F19).

/** Messages to a guest carry no customer, only the sealed address and its hash (§5.26). */
async function guestAddressHash(key: string, subject: DataSubject): Promise<string | null> {
  if (subject.email === null) return null;
  const [scope] = await records(sql`select current_setting('app.environment_id') as id`);
  return addressHash(key, String(scope?.['id']), normalizeAddress('email', subject.email));
}

/** `tokenKey` (`MESSAGING_TOKEN_KEY`) finds the messages of a guest. */
export const messagingData = (tokenKey: string): PersonalDataSection => ({
  section: 'messages',
  module: 'F19',
  async export(subject) {
    const hash = await guestAddressHash(tokenKey, subject);
    const mine = belongsTo(subject, sql`m.customer_id`);
    return [
      {
        name: 'consents',
        records: await records(sql`
          select m.channel, m.status, m.source, m.consented_at, m.revoked_at, m.consent_text,
            m.ip_address, m.user_agent
          from messaging_consent m where ${mine} order by m.created_at`),
      },
      {
        name: 'messages',
        records: await records(sql`
          select m.channel, m.message_class, m.to_address, m.subject, m.status, m.sent_at,
            m.delivered_at, m.first_opened_at, m.first_clicked_at
          from message m where ${mine} or (m.customer_id is null and m.to_address_hash = ${hash})
          order by m.queued_at`),
      },
      {
        name: 'audiences',
        records: await records(sql`
          select s.name, m.entered_at, m.exited_at
          from segment_membership m join segment s on s.id = m.segment_id
          where ${mine} order by m.entered_at`),
      },
    ];
  },
  async erase(subject) {
    const guest =
      subject.email === null
        ? 0
        : await eraseGuestMessages(subject.email, await guestAddressHash(tokenKey, subject));
    if (subject.customerId === null) return { records: guest };
    const mine = sql`customer_id = ${subject.customerId}::uuid`;
    const [found] = await records(sql`
      select (select count(*)::int from message where ${mine}) as messages,
        (select count(*)::int from messaging_consent where ${mine}) as consents`);
    await eraseCustomerData(subject.customerId);
    const audiences = await touched(sql`delete from segment_membership where ${mine}`);
    // The deletion ended their automations; what those remembered goes too.
    const automations = await touched(sql`
      update journey_enrollment set context = '{}' where ${mine} and context <> '{}'`);
    const consents = Number(found?.['consents'] ?? 0);
    return {
      records: guest + Number(found?.['messages'] ?? 0) + audiences + automations,
      ...(consents === 0
        ? {}
        : { retained: { records: consents, reason: 'consent_proof' as const } }),
    };
  },
  merge: mergeMessaging,
});
