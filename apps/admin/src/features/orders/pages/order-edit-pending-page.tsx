import { CreditCard, ListChecks, Percent, ShoppingBag, Truck, UserRound } from 'lucide-react';
import { DetailPageSkeleton } from '../../../shared/detail';
import { useT } from '../../../shared/i18n';
import { draftMessages as dm } from '../lib/draft-messages';
import { editMessages as m } from '../lib/edit-messages';

/** The order edit page while it loads: its own cards, with skeletons for their bodies (FE-52). */
export function OrderEditPendingPage() {
  const t = useT();
  return (
    <DetailPageSkeleton
      main={[
        { hue: 'items', icon: ShoppingBag, title: t(m.items), shape: 'media', rows: 3 },
        { hue: 'invoice', icon: Percent, title: t(m.discounts.title), rows: 2 },
        { hue: 'delivery', icon: Truck, title: t(dm.delivery.title), rows: 3 },
        { hue: 'customer', icon: UserRound, title: t(m.contact.title), shape: 'form', rows: 3 },
      ]}
      rail={[
        { hue: 'payment', icon: CreditCard, title: t(m.totals.currentTitle), rows: 6 },
        { hue: 'neutral', icon: ListChecks, rows: 2 },
      ]}
    />
  );
}
