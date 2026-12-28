import type { Order } from '@commerce/contracts';
import { Percent, ShoppingBag, Truck, UserRound } from 'lucide-react';
import type { EditChange } from '../../../shared/edit';
import { useFormat, useT } from '../../../shared/i18n';
import { editMessages as m } from '../lib/edit-messages';
import { useDiscountValue, type EditExtras } from './edit-adjustments';
import { openQuantity, type AddedLine } from './edit-items';

type Changed = {
  quantities: Record<string, number>;
  added: AddedLine[];
  extras: EditExtras;
};

/** The staged changes of an order edit, each with the state that undoes it. */
export function useEditChanges<T extends Changed>(
  order: Order,
  staged: T,
  apply: (next: T) => void,
): EditChange[] {
  const t = useT();
  const format = useFormat();
  const discountValue = useDiscountValue(order.currency);
  const money = (amount: string) => format.money(amount, order.currency);
  const { extras } = staged;
  const withExtras = (patch: Partial<EditExtras>) => () => {
    apply({ ...staged, extras: { ...extras, ...patch } });
  };
  const items = { icon: ShoppingBag, hue: 'items' } as const;
  const discounts = { icon: Percent, hue: 'invoice' } as const;
  const delivery = { icon: Truck, hue: 'delivery' } as const;
  const customer = { icon: UserRound, hue: 'customer' } as const;
  const changes: EditChange[] = [];

  for (const line of order.lines) {
    const quantity = staged.quantities[line.id] ?? openQuantity(line);
    const name = [line.product_name, line.variant_name].filter(Boolean).join(' · ');
    if (quantity !== openQuantity(line)) {
      changes.push({
        ...items,
        id: `quantity-${line.id}`,
        title:
          quantity === 0
            ? t(m.changes.removed)
            : t(m.changes.quantity, { before: openQuantity(line), after: quantity }),
        detail: name,
        onUndo: () => {
          apply({
            ...staged,
            quantities: { ...staged.quantities, [line.id]: openQuantity(line) },
          });
        },
      });
    }
    const price = extras.prices[line.id];
    if (price) {
      changes.push({
        ...items,
        id: `price-${line.id}`,
        title: t(m.priced, { price: money(price.unit_price), reason: price.reason }),
        detail: name,
        onUndo: withExtras({
          prices: Object.fromEntries(
            Object.entries(extras.prices).filter(([key]) => key !== line.id),
          ),
        }),
      });
    }
  }
  staged.added.forEach((line, index) => {
    changes.push({
      ...items,
      id: `added-${String(index)}`,
      title: t(m.changes.added, { quantity: line.quantity }),
      detail: line.name,
      onUndo: () => {
        apply({ ...staged, added: staged.added.filter((_, position) => position !== index) });
      },
    });
  });
  for (const id of extras.removedDiscounts) {
    const discount = order.discounts.find((entry) => entry.id === id);
    changes.push({
      ...discounts,
      id: `discount-${id}`,
      title: t(m.changes.discountRemoved),
      detail: discount?.voucher_code ?? discount?.name,
      onUndo: withExtras({
        removedDiscounts: extras.removedDiscounts.filter((entry) => entry !== id),
      }),
    });
  }
  if (extras.discount) {
    const { value_type: type, value, reason } = extras.discount;
    changes.push({
      ...discounts,
      id: 'manual-discount',
      title: t(m.changes.discountAdded, { value: discountValue(type, value, value), reason }),
      onUndo: withExtras({ discount: null }),
    });
  }
  if (extras.delivery) {
    const { price } = extras.delivery;
    changes.push({
      ...delivery,
      id: 'delivery',
      title: t(m.changes.delivery),
      detail: price ? t(m.priced, { price: money(price.amount), reason: price.reason }) : undefined,
      onUndo: withExtras({ delivery: null }),
    });
  }
  if (extras.shipping) {
    changes.push({
      ...delivery,
      id: 'shipping-address',
      title: t(m.changes.shipping),
      detail: extras.shipping.street_address_1,
      onUndo: withExtras({ shipping: null }),
    });
  }
  if (extras.billing) {
    changes.push({
      ...customer,
      id: 'billing-address',
      title: t(m.changes.billing),
      detail: extras.billing.street_address_1,
      onUndo: withExtras({ billing: null }),
    });
  }
  if (extras.email) {
    changes.push({
      ...customer,
      id: 'email',
      title: t(m.changes.email),
      detail: extras.email,
      onUndo: withExtras({ email: null }),
    });
  }
  return changes;
}
