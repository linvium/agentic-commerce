import { sql } from '@commerce/db';
import {
  belongsTo,
  records,
  repoint,
  touched,
  type PersonalDataSection,
} from '../customers/privacy/personal-data.js';
import { moveAssignments } from '../price-lists/support.js';

/**
 * F14 §8.16, §8.17 the tax exemptions of a person (F12): they justify the tax of past orders. A
 * merge also moves the price lists given to the customer.
 */
export const taxExemptionData: PersonalDataSection = {
  section: 'tax_exemptions',
  module: 'F12',
  async export(subject) {
    return [
      {
        name: 'tax_exemptions',
        records: await records(sql`
          select kind, reason, certificate_number, issuing_country, valid_from, valid_until, status
          from tax_exemption where ${belongsTo(subject, sql`customer_id`)} order by created_at`),
      },
    ];
  },
  async erase(subject) {
    const kept = await touched(sql`
      update tax_exemption set reason_note = null
      where ${belongsTo(subject, sql`customer_id`)}`);
    return kept === 0
      ? { records: 0 }
      : { records: 0, retained: { records: kept, reason: 'accounting' } };
  },
  async merge(move, run) {
    return {
      moved: {
        tax_exemptions: await repoint('tax_exemption', move),
        price_lists: await moveAssignments(run.context, move.sourceId, move.targetId),
      },
    };
  },
};
