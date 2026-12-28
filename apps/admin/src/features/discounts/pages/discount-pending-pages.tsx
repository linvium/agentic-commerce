import { getRouteApi } from '@tanstack/react-router';
import { Gauge, Layers, Receipt, Ticket } from 'lucide-react';
import { DetailPageSkeleton, type SectionSkeletonProps } from '../../../shared/detail';
import { useT } from '../../../shared/i18n';
import { builderMessages as b } from '../lib/builder-messages';
import { voucherMessages as m } from '../lib/voucher-messages';

const voucherRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug/vouchers/$voucherId');

const FORM: readonly SectionSkeletonProps[] = [{ shape: 'form' }, { shape: 'form' }];

/** The promotion while it loads: the builder's cards and the limits card beside them. */
export function PromotionPendingPage() {
  const t = useT();
  return (
    <DetailPageSkeleton
      main={FORM}
      rail={[{ hue: 'payment', icon: Gauge, title: t(b.sections.limits), rows: 3 }]}
    />
  );
}

/** The voucher while it loads, shaped by the tab the URL opens. */
export function VoucherPendingPage() {
  const t = useT();
  const { tab = 'details' } = voucherRoute.useSearch();
  const cards: Record<typeof tab, readonly SectionSkeletonProps[]> = {
    details: FORM,
    codes: [{ hue: 'items', icon: Ticket, title: t(m.codes.title), rows: 5 }],
    batches: [{ hue: 'neutral', icon: Layers, title: t(m.detail.tabs.batches), rows: 3 }],
    redemptions: [{ hue: 'payment', icon: Receipt, title: t(m.detail.tabs.redemptions), rows: 5 }],
  };
  return (
    <DetailPageSkeleton
      main={cards[tab]}
      rail={tab === 'details' ? [{ hue: 'payment', icon: Gauge, title: t(m.sections.usage) }] : []}
    />
  );
}
