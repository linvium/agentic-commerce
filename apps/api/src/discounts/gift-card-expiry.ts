import { discountError } from '@commerce/contracts';
import type { schema } from '@commerce/db';

// F13 §8.11.4 the default expiry of gift cards and its legal minimum (BR-F13-41).

function addPeriod(from: Date, value: number, unit: string): Date {
  const at = new Date(from);
  switch (unit) {
    case 'day':
      at.setUTCDate(at.getUTCDate() + value);
      break;
    case 'week':
      at.setUTCDate(at.getUTCDate() + 7 * value);
      break;
    case 'year':
      at.setUTCFullYear(at.getUTCFullYear() + value);
      break;
    default:
      at.setUTCMonth(at.getUTCMonth() + value);
  }
  return at;
}

/** The store default of a new card: promotional months, else never / period / fixed date (end of that day, UTC). */
export function defaultExpiry(
  settings: schema.DiscountSettingsRow,
  isPromotional: boolean,
  issuedAt: Date,
): Date | null {
  if (isPromotional && settings.promotional_gift_card_expiry_months) {
    return addPeriod(issuedAt, settings.promotional_gift_card_expiry_months, 'month');
  }
  switch (settings.gift_card_expiry_type) {
    case 'period':
      return settings.gift_card_expiry_period_value
        ? addPeriod(
            issuedAt,
            settings.gift_card_expiry_period_value,
            settings.gift_card_expiry_period_unit ?? 'month',
          )
        : null;
    case 'fixed_date':
      return settings.gift_card_expiry_fixed_date
        ? new Date(`${settings.gift_card_expiry_fixed_date}T23:59:59.999Z`)
        : null;
    case 'never':
      return null;
  }
}

/** BR-F13-41: a non-promotional card may not expire before `issued_at + gift_card_min_expiry_months`. */
export function checkExpiry(
  settings: schema.DiscountSettingsRow,
  card: { is_promotional: boolean },
  issuedAt: Date,
  expiresAt: Date | null,
  field = 'expires_at',
): void {
  if (expiresAt === null || card.is_promotional) return;
  const months = settings.gift_card_min_expiry_months;
  if (months && expiresAt < addPeriod(issuedAt, months, 'month')) {
    throw discountError('GIFT_CARD_EXPIRY_TOO_SHORT', field, {
      min_expiry_months: months,
      min_expires_at: addPeriod(issuedAt, months, 'month').toISOString(),
    });
  }
}
