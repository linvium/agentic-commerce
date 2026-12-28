import { operationQueryOptions, type ApiClientOptions } from '@commerce/api-client';
import {
  orderEditDeliveryOptions,
  type Address,
  type Order,
  type OrderEditOperation,
} from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { Percent, Plus, Truck, UserRound } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Chip, SectionCard } from '../../../shared/detail';
import { CHANGED_TINT } from '../../../shared/edit';
import { useFormat, useI18n, useT } from '../../../shared/i18n';
import { AddressForm } from '../../../shared/inputs';
import { Button, cn, Dialog, Input, Skeleton, SkeletonRegion, Switch } from '../../../shared/ui';
import { draftMessages as dm } from '../lib/draft-messages';
import { editMessages as m } from '../lib/edit-messages';
import { DeliveryOptions, deliveryOf, type ChosenDelivery } from './delivery-options';
import { DiscountDialog, PriceDialog, type ManualDiscount } from './draft-adjustments';
import { toForm, toInput } from './draft-cards';

type EditAddressInput = ReturnType<typeof toInput>;

/** The staged changes besides quantities and added lines (§5.16.1 operations). */
export type EditExtras = {
  prices: Record<string, { unit_price: string; reason: string }>;
  discount: ManualDiscount | null;
  removedDiscounts: string[];
  shipping: EditAddressInput | null;
  billing: EditAddressInput | null;
  email: string | null;
  delivery: (ChosenDelivery & { price?: { amount: string; reason: string } }) | null;
};

/** The extras a resumed edit staged before. */
export function extrasOf(operations: readonly OrderEditOperation[]): EditExtras {
  const extras: EditExtras = {
    prices: {},
    discount: null,
    removedDiscounts: [],
    shipping: null,
    billing: null,
    email: null,
    delivery: null,
  };
  for (const operation of operations) {
    switch (operation.op) {
      case 'override_price':
        extras.prices[operation.order_line_id] = {
          unit_price: operation.unit_price,
          reason: operation.reason,
        };
        break;
      case 'add_manual_discount':
        extras.discount = {
          value_type: operation.value_type,
          value: operation.value,
          reason: operation.reason,
        };
        break;
      case 'remove_discount':
        extras.removedDiscounts.push(operation.order_discount_id);
        break;
      case 'set_shipping_address':
        extras.shipping = toInput(operation.address);
        break;
      case 'set_billing_address':
        extras.billing = toInput(operation.address);
        break;
      case 'set_customer_email':
        extras.email = operation.email;
        break;
      case 'set_delivery':
        extras.delivery = {
          optionId: operation.option_id,
          pickupPointId: operation.pickup_point_id ?? null,
          pickupPointName: operation.pickup_point_id ?? null,
          ...(operation.price_override
            ? { price: { amount: operation.price_override, reason: operation.reason ?? '' } }
            : {}),
        };
        break;
      case 'add_line':
      case 'update_quantity':
      case 'remove_line':
        break;
    }
  }
  return extras;
}

/** The operations of the extras, staged after the line changes. */
export function extraOperations(extras: EditExtras): OrderEditOperation[] {
  return [
    ...Object.entries(extras.prices).map(([lineId, price]): OrderEditOperation => ({
      op: 'override_price',
      order_line_id: lineId,
      unit_price: price.unit_price,
      reason: price.reason,
    })),
    ...extras.removedDiscounts.map((id): OrderEditOperation => ({
      op: 'remove_discount',
      order_discount_id: id,
    })),
    ...(extras.discount
      ? [{ op: 'add_manual_discount', scope: 'order', ...extras.discount } as OrderEditOperation]
      : []),
    ...(extras.shipping
      ? [{ op: 'set_shipping_address', address: extras.shipping } as OrderEditOperation]
      : []),
    ...(extras.billing
      ? [{ op: 'set_billing_address', address: extras.billing } as OrderEditOperation]
      : []),
    ...(extras.delivery
      ? [
          {
            op: 'set_delivery',
            option_id: extras.delivery.optionId,
            ...(extras.delivery.pickupPointId
              ? { pickup_point_id: extras.delivery.pickupPointId }
              : {}),
            ...(extras.delivery.price
              ? {
                  price_override: extras.delivery.price.amount,
                  reason: extras.delivery.price.reason,
                }
              : {}),
          } as OrderEditOperation,
        ]
      : []),
    ...(extras.email
      ? [{ op: 'set_customer_email', email: extras.email } as OrderEditOperation]
      : []),
  ];
}

/** "10 %" or the amount, as a discount is written. */
export function useDiscountValue(currency: string) {
  const format = useFormat();
  return (type: string, value: string, amount: string) =>
    type === 'percentage' ? `${value} %` : format.money(amount, currency);
}

/** A switch with what it does in one line under its name. */
function OptionSwitch({
  label,
  hint,
  checked,
  disabled,
  onCheckedChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{label}</p>
        <p id={id} className="text-muted-fg">
          {hint}
        </p>
      </div>
      <Switch
        aria-label={label}
        aria-describedby={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
      />
    </div>
  );
}

/** §12.7 the order discounts: remove one, or add a manual discount (`discounts:apply_manual`). */
export function EditDiscounts({
  order,
  extras,
  busy,
  canDiscount,
  reevaluate,
  onReevaluate,
  onChange,
}: {
  order: Order;
  extras: EditExtras;
  busy: boolean;
  canDiscount: boolean;
  reevaluate: boolean;
  onReevaluate: (checked: boolean) => void;
  onChange: (next: EditExtras) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const discounts = order.discounts.filter((discount) => discount.scope === 'order');
  const valueOf = useDiscountValue(order.currency);
  const none = discounts.length === 0 && !extras.discount;
  return (
    <SectionCard
      hue="invoice"
      icon={Percent}
      title={t(m.discounts.title)}
      count={none ? t(m.discounts.none) : null}
      aside={
        !extras.discount && canDiscount ? (
          <Button
            size="sm"
            disabled={busy}
            onClick={() => {
              setOpen(true);
            }}
          >
            <Plus aria-hidden="true" className="size-3.5" />
            {t(dm.adjust.orderDiscount)}
          </Button>
        ) : null
      }
    >
      {discounts.map((discount) => {
        const removed = extras.removedDiscounts.includes(discount.id);
        return (
          <div
            key={discount.id}
            className={cn(
              'border-border flex items-center justify-between gap-3 border-b px-4 py-2.5',
              removed && CHANGED_TINT,
            )}
          >
            <div className="min-w-0">
              <p className={removed ? 'text-muted-fg line-through' : 'font-medium'}>
                {discount.voucher_code ?? discount.name}
              </p>
              <p className="text-muted-fg num text-xs">
                {valueOf(discount.value_type, discount.value, discount.amount)}
              </p>
            </div>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                onChange({
                  ...extras,
                  removedDiscounts: removed
                    ? extras.removedDiscounts.filter((id) => id !== discount.id)
                    : [...extras.removedDiscounts, discount.id],
                });
              }}
            >
              {t(removed ? m.discounts.restore : m.discounts.remove)}
            </Button>
          </div>
        );
      })}
      {extras.discount ? (
        <p className={cn('border-border border-b px-4 py-2.5 font-medium', CHANGED_TINT)}>
          {t(m.discounts.staged, {
            value: valueOf(
              extras.discount.value_type,
              extras.discount.value,
              extras.discount.value,
            ),
            reason: extras.discount.reason,
          })}
        </p>
      ) : null}
      <OptionSwitch
        label={t(m.reevaluate)}
        hint={t(m.reevaluateHint)}
        checked={reevaluate}
        disabled={busy}
        onCheckedChange={onReevaluate}
      />
      {open ? (
        <DiscountDialog
          title={t(dm.adjust.orderDiscountTitle)}
          busy={busy}
          onSave={(discount) => {
            onChange({ ...extras, discount });
            setOpen(false);
          }}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </SectionCard>
  );
}

type AddressLike = {
  first_name?: string | null | undefined;
  last_name?: string | null | undefined;
  company_name?: string | null | undefined;
  street_address_1?: string | null | undefined;
  street_address_2?: string | null | undefined;
  city?: string | null | undefined;
  city_area?: string | null | undefined;
  postal_code?: string | null | undefined;
  country: string;
  country_area?: string | null | undefined;
  phone?: string | null | undefined;
  vat_id?: string | null | undefined;
};

const ADDRESS_FIELDS = [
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
] as const satisfies readonly (keyof AddressLike)[];

const sameAddress = (a: AddressLike, b: AddressLike) =>
  ADDRESS_FIELDS.every((field) => (a[field] ?? '') === (b[field] ?? ''));

/** An address block with the country by its name in the dashboard language. */
function EditAddressLines({ address }: { address: AddressLike | null }) {
  const t = useT();
  const { language } = useI18n();
  if (!address) return <p className="text-muted-fg">{t(dm.address.none)}</p>;
  const lines = [
    [address.first_name, address.last_name].filter(Boolean).join(' '),
    address.company_name,
    address.street_address_1,
    address.street_address_2,
    [address.postal_code, address.city].filter(Boolean).join(' '),
    new Intl.DisplayNames([language], { type: 'region' }).of(address.country) ?? address.country,
    address.phone,
  ].filter((line): line is string => !!line);
  return (
    <address className="not-italic">
      {lines.map((line, index) => (
        <p key={`${String(index)}-${line}`} className={index === 0 ? 'font-semibold' : undefined}>
          {line}
        </p>
      ))}
    </address>
  );
}

function AddressColumn({
  title,
  hue,
  changed,
  action,
  children,
}: {
  title: string;
  hue: string;
  changed: boolean;
  action: ReactNode;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <div className={cn('flex min-w-0 items-start gap-3 px-4 py-3', changed && CHANGED_TINT)}>
      <div className="min-w-0 flex-1">
        <h3 className={cn('mb-1 text-xs font-medium', hue)}>{title}</h3>
        {children}
        {changed ? (
          <p className="text-section-items-fg mt-1 text-xs">{t(m.contact.changed)}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

/** The email is typed freely and staged with its button or Enter; remounted when the edit undoes it. */
function EmailField({
  initial,
  changed,
  busy,
  onUse,
}: {
  initial: string;
  changed: boolean;
  busy: boolean;
  onUse: (email: string) => void;
}) {
  const t = useT();
  const id = useId();
  const [email, setEmail] = useState(initial);
  const trimmed = email.trim();
  const dirty = trimmed !== '' && trimmed !== initial;
  return (
    <div
      className={cn(
        'border-border flex flex-col gap-1.5 border-b px-4 py-3',
        changed && CHANGED_TINT,
      )}
    >
      <label htmlFor={id} className="text-muted-fg text-xs font-medium">
        {t(m.contact.email)}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={id}
          type="email"
          className="max-w-md"
          disabled={busy}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && dirty) onUse(trimmed);
          }}
        />
        {dirty ? (
          <Button
            size="sm"
            disabled={busy}
            onClick={() => {
              onUse(trimmed);
            }}
          >
            {t(m.contact.useEmail)}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** §12.7 the customer email and the addresses, changed in the edit. */
export function EditContact({
  order,
  client,
  extras,
  busy,
  onChange,
}: {
  order: Order;
  client: ApiClientOptions & { environmentId: string };
  extras: EditExtras;
  busy: boolean;
  onChange: (next: EditExtras) => void;
}) {
  const t = useT();
  const [editing, setEditing] = useState<'shipping' | 'billing' | null>(null);
  const [form, setForm] = useState<Address | null>(null);
  const country = order.shipping_address?.country ?? order.billing_address?.country ?? 'BA';
  const shipping = extras.shipping ?? order.shipping_address;
  const billing = extras.billing ?? order.billing_address;
  const billingSame = !!billing && !!shipping && sameAddress(billing, shipping);
  const edit = (field: 'shipping' | 'billing', label: string) => (
    <Button
      size="sm"
      disabled={busy}
      aria-label={`${t(dm.address.edit)} ${t(field === 'shipping' ? dm.address.shipping : dm.address.billing)}`}
      onClick={() => {
        setForm(toForm(field === 'shipping' ? shipping : billing, country));
        setEditing(field);
      }}
    >
      {label}
    </Button>
  );
  return (
    <SectionCard hue="customer" icon={UserRound} title={t(m.contact.title)}>
      <EmailField
        key={extras.email ?? ''}
        initial={extras.email ?? order.customer_email ?? ''}
        changed={extras.email !== null}
        busy={busy}
        onUse={(email) => {
          onChange({ ...extras, email: email === order.customer_email ? null : email });
        }}
      />
      <div className="divide-border grid grid-cols-1 max-sm:divide-y sm:grid-cols-2 sm:divide-x">
        <AddressColumn
          title={t(dm.address.shipping)}
          hue="text-section-delivery-fg"
          changed={extras.shipping !== null}
          action={edit('shipping', t(dm.address.edit))}
        >
          <EditAddressLines address={shipping} />
        </AddressColumn>
        <AddressColumn
          title={t(dm.address.billing)}
          hue="text-section-invoice-fg"
          changed={extras.billing !== null}
          action={edit('billing', t(billingSame ? m.contact.useAnother : dm.address.edit))}
        >
          {billingSame ? (
            <p className="text-muted-fg">{t(m.contact.sameAsShipping)}</p>
          ) : (
            <EditAddressLines address={billing} />
          )}
        </AddressColumn>
      </div>
      <Dialog
        open={editing !== null}
        onOpenChange={(next) => {
          if (!next) setEditing(null);
        }}
        title={t(editing === 'billing' ? dm.address.billing : dm.address.shipping)}
        footer={
          <Button
            variant="primary"
            disabled={busy || !form}
            onClick={() => {
              if (!editing || !form) return;
              onChange({ ...extras, [editing]: toInput(form) });
              setEditing(null);
            }}
          >
            {t(dm.address.save)}
          </Button>
        }
      >
        {form ? (
          <AddressForm api={client} value={form} onChange={setForm} channelId={order.channel.id} />
        ) : null}
      </Dialog>
    </SectionCard>
  );
}

/** The method the order has now: its snapshot, else its shipping method. */
function currentDelivery(order: Order): ChosenDelivery | null {
  const fromSnapshot = deliveryOf(order.delivery.snapshot);
  if (fromSnapshot) return fromSnapshot;
  const id = order.delivery.method?.id;
  return id ? { optionId: id, pickupPointId: null, pickupPointName: null } : null;
}

/**
 * §12.7 the delivery: the options for the order as it stands on the screen, so a new address and a
 * delivery that reaches it can be chosen one after the other. The order's own method is shown as
 * chosen even while the options load, or when F17 no longer offers it.
 */
export function EditDelivery({
  order,
  client,
  editId,
  operations,
  extras,
  busy,
  canOverride,
  recompute,
  onRecompute,
  onChange,
}: {
  order: Order;
  client: ApiClientOptions & { environmentId: string };
  /** `draft_orders:override_price`: a staff price for the delivery. */
  canOverride: boolean;
  editId: string;
  operations: OrderEditOperation[];
  extras: EditExtras;
  busy: boolean;
  recompute: boolean;
  onRecompute: (checked: boolean) => void;
  onChange: (next: EditExtras) => void;
}) {
  const t = useT();
  const format = useFormat();
  // Options exist only for something to ship to an address.
  const shippable = !!(extras.shipping ?? order.shipping_address);
  const { data, isPending } = useQuery({
    ...operationQueryOptions(client, orderEditDeliveryOptions, { edit_id: editId, operations }),
    placeholderData: (previous) => previous,
    retry: false,
    enabled: shippable,
  });
  const options = data?.options ?? [];
  const [pricing, setPricing] = useState(false);
  const chosen = extras.delivery ?? currentDelivery(order);
  const option = options.find((entry) => entry.id === chosen?.optionId);
  const price = extras.delivery?.price;
  const shipping = order.totals.shipping;
  const paid = order.display_gross_prices ? shipping.gross : shipping.net;
  // What the customer pays now, or the price of a delivery chosen in this edit.
  const currentPrice = extras.delivery ? (option?.price?.amount ?? '0') : paid;
  const methodName = order.delivery.method?.name;
  return (
    <SectionCard hue="delivery" icon={Truck} title={t(dm.delivery.title)}>
      <div className="flex flex-col gap-2 px-4 py-3">
        {!option && !extras.delivery && methodName ? (
          <div
            aria-current="true"
            className="border-accent bg-section-items-bg/50 flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5"
          >
            <span className="font-medium">{methodName}</span>
            {Number(paid) === 0 ? (
              <Chip hue="payment">{t(m.totals.free)}</Chip>
            ) : (
              <span className="num">{format.money(paid, order.currency)}</span>
            )}
          </div>
        ) : null}
        {!extras.delivery && methodName && !currentDelivery(order) ? (
          <p className="text-warn-fg">{t(m.deliveryUnlinked)}</p>
        ) : null}
        {shippable && isPending ? (
          <SkeletonRegion>
            <Skeleton className="h-10 w-full rounded-lg" />
          </SkeletonRegion>
        ) : options.length === 0 ? (
          <p className="text-muted-fg">{t(dm.delivery.none)}</p>
        ) : (
          <DeliveryOptions
            cards
            options={options}
            chosen={chosen}
            country={(extras.shipping ?? order.shipping_address)?.country ?? 'BA'}
            disabled={busy}
            onChoose={(delivery) => {
              onChange({ ...extras, delivery });
            }}
          />
        )}
        {canOverride && chosen && option ? (
          <Button
            size="sm"
            variant="ghost"
            className="self-start"
            disabled={busy}
            onClick={() => {
              setPricing(true);
            }}
          >
            {t(dm.adjust.deliveryPrice)}
          </Button>
        ) : null}
      </div>
      <div className="border-border border-t">
        <OptionSwitch
          label={t(m.recompute)}
          hint={t(m.recomputeHint)}
          checked={recompute}
          disabled={busy}
          onCheckedChange={onRecompute}
        />
      </div>
      {pricing && chosen ? (
        <PriceDialog
          title={t(dm.adjust.deliveryPriceTitle, { name: option?.name ?? '' })}
          initial={price?.amount ?? currentPrice}
          initialReason={price?.reason ?? ''}
          busy={busy}
          onSave={(amount, reason) => {
            onChange({ ...extras, delivery: { ...chosen, price: { amount, reason } } });
            setPricing(false);
          }}
          onClose={() => {
            setPricing(false);
          }}
        />
      ) : null}
    </SectionCard>
  );
}
