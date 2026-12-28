import type { Order } from '@commerce/contracts';
import { Copy, Truck } from 'lucide-react';
import { SectionCard } from '../../../shared/detail';
import { useI18n, useT } from '../../../shared/i18n';
import { Button, StatusBadge, Tooltip, useToast } from '../../../shared/ui';
import { orderStatusTones } from '../lib/orders-list';
import { orderMessages as m } from '../messages';

type Address = NonNullable<Order['shipping_address']>;

const FIELDS = [
  'first_name',
  'last_name',
  'company_name',
  'street_address_1',
  'street_address_2',
  'city',
  'city_area',
  'postal_code',
  'country',
  'country_area',
  'phone',
  'vat_id',
] as const satisfies readonly (keyof Address)[];

const sameAddress = (a: Address, b: Address) => FIELDS.every((field) => a[field] === b[field]);

/** The lines of an address, with the country by its name in the dashboard language. */
function useAddressLines() {
  const { language } = useI18n();
  const countries = new Intl.DisplayNames([language], { type: 'region' });
  return (address: Address) =>
    [
      [address.first_name, address.last_name].filter(Boolean).join(' '),
      address.company_name,
      address.street_address_1,
      address.street_address_2,
      [address.postal_code, address.city].filter(Boolean).join(' '),
      countries.of(address.country) ?? address.country,
      address.phone,
    ].filter((line): line is string => !!line);
}

function AddressBlock({ label, lines }: { label: string; lines: readonly string[] }) {
  return (
    <div className="min-w-0 flex-1">
      <h3 className="text-section-delivery-fg mb-1 text-xs font-medium">{label}</h3>
      <address className="not-italic">
        {lines.map((line, index) => (
          <p key={line} className={index === 0 ? 'font-semibold' : undefined}>
            {line}
          </p>
        ))}
      </address>
    </div>
  );
}

/** Where the order goes: the shipping address, and the billing one when it differs. */
export function OrderDelivery({ order }: { order: Order }) {
  const t = useT();
  const { show } = useToast();
  const linesOf = useAddressLines();
  const shipment = orderStatusTones.shipment[order.shipment_status];
  const shipping = order.shipping_address;
  const billing = order.billing_address;
  const copy = (lines: readonly string[]) => {
    void navigator.clipboard.writeText(lines.join('\n')).then(() => {
      show({ message: t(m.detail.addressCopied) });
    });
  };
  return (
    <SectionCard
      hue="delivery"
      icon={Truck}
      title={t(m.detail.delivery)}
      aside={shipment ? <StatusBadge tone={shipment.tone}>{t(shipment.label)}</StatusBadge> : null}
    >
      {order.delivery.method?.name ? (
        <p className="px-4 pt-3 font-medium">{order.delivery.method.name}</p>
      ) : null}
      {shipping ? (
        <div className="flex items-start gap-3 px-4 py-3">
          <AddressBlock label={t(m.detail.shipTo)} lines={linesOf(shipping)} />
          <Tooltip content={t(m.detail.copyAddress)}>
            <Button
              size="icon"
              aria-label={t(m.detail.copyAddress)}
              onClick={() => {
                copy(linesOf(shipping));
              }}
            >
              <Copy aria-hidden="true" className="size-3.5" />
            </Button>
          </Tooltip>
        </div>
      ) : (
        <p className="text-muted-fg px-4 py-3">{t(m.detail.noAddress)}</p>
      )}
      {billing && shipping && sameAddress(billing, shipping) ? (
        <p className="border-border bg-panel text-muted-fg border-t px-4 py-2.5">
          {t(m.detail.billingSame)}
        </p>
      ) : (
        <div className="border-border flex border-t px-4 py-3">
          <AddressBlock
            label={t(billing ? m.detail.billTo : m.detail.billingAddress)}
            lines={billing ? linesOf(billing) : [t(m.detail.noAddress)]}
          />
        </div>
      )}
    </SectionCard>
  );
}
