import { round } from '../../appliers/amounts.js';
import type { ExportAddress, OrderExport } from '../../canonical.js';
import type { ErpSyncSettings } from '../../settings.js';

// F24 addendum §9.2: the orders document Pantheon reads.

/** A moment as ISO 8601 with the offset of the store's time zone. */
function localTime(date: Date, timeZone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'longOffset',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  ) as Record<Intl.DateTimeFormatPartTypes, string>;
  const offset = parts.timeZoneName.replace('GMT', '') || '+00:00';
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}`;
}

const address = (value: ExportAddress | null) =>
  value === null
    ? null
    : {
        ime: value.first_name,
        prezime: value.last_name,
        firma: value.company,
        ulica: value.street,
        postanski_broj: value.postal_code,
        grad: value.city,
        drzava: value.country,
        telefon: value.phone,
      };

/** The ERP's code of the customer's first mapped group; 0 when none. */
function groupCode(groupIds: readonly string[], settings: ErpSyncSettings): number | string {
  const code = settings.groups?.find((entry) => groupIds.includes(entry.customer_group))?.code;
  if (code === undefined) return 0;
  return /^\d+$/.test(code) ? Number(code) : code;
}

function order(value: OrderExport, timeZone: string, settings: ErpSyncSettings) {
  const { customer } = value;
  return {
    broj: value.number,
    id: value.id,
    datum: localTime(new Date(value.placed_at), timeZone),
    status: 'nova',
    valuta: value.currency,
    nacin_placanja:
      value.payment_method_key === null
        ? null
        : (settings.payment_codes?.[value.payment_method_key] ?? null),
    placeno: value.paid,
    napomena: value.customer_note,
    kupac: {
      id: customer.id,
      vrsta: customer.is_company ? 'pravno_lice' : 'fizicko_lice',
      ime: customer.first_name,
      prezime: customer.last_name,
      firma: customer.company,
      email: customer.email,
      telefon: customer.phone,
      pdv_broj: customer.vat_id,
      jib: customer.jib,
      pricelist_cid: groupCode(customer.group_ids, settings),
    },
    adresa_dostave: address(value.shipping_address),
    adresa_racuna: address(value.billing_address),
    stavke: value.lines.map((line) => ({
      rb: line.position,
      sifra: line.sku,
      naziv: line.name,
      kolicina: line.quantity,
      cijena_bez_pdv: line.unit_base_net,
      rabat_procenat: line.discount_percent,
      cijena_sa_rabatom_bez_pdv: line.unit_net,
      pdv_procenat: line.tax_percent,
      iznos_sa_pdv: round(line.total_gross, 2),
    })),
    postarina:
      Number(value.shipping.gross) === 0
        ? null
        : {
            sifra: settings.shipping_item_code,
            iznos_bez_pdv: value.shipping.net,
            iznos_sa_pdv: round(value.shipping.gross, 2),
          },
    ukupno_sa_pdv: round(value.total_gross, 2),
  };
}

export function renderPantheonOrders(
  orders: OrderExport[],
  meta: { hasMore: boolean; now: Date; timeZone: string },
  settings: ErpSyncSettings,
): Record<string, unknown> {
  return {
    dataset: 'narudzbe',
    izvezeno: localTime(meta.now, meta.timeZone),
    broj_zapisa: orders.length,
    ima_jos: meta.hasMore,
    podaci: orders.map((value) => order(value, meta.timeZone, settings)),
  };
}
