import { getRouteApi, useRouter } from '@tanstack/react-router';
import { Award, Coins, Gift, History, Layers, Users } from 'lucide-react';
import { DetailPageSkeleton } from '../../../shared/detail';
import { useT } from '../../../shared/i18n';
import { PageHeader, Skeleton } from '../../../shared/ui';
import { loyaltyMessages as m } from '../lib/messages';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/loyalty/members/$memberId');

/** The member detail while it loads: the way back, and the cards as skeletons. */
export function LoyaltyMemberPendingPage() {
  const t = useT();
  const router = useRouter();
  const { orgSlug, storeSlug, envSlug } = route.useParams();
  const listHref = `/${orgSlug}/${storeSlug}/${envSlug}/loyalty?tab=members`;

  return (
    <DetailPageSkeleton
      header={
        <PageHeader
          title=""
          back={{
            label: t(m.member.back),
            href: listHref,
            onBack: () => {
              void router.navigate({ href: listHref });
            },
          }}
          actions={<Skeleton className="h-8 w-24 rounded-md" />}
        >
          <Skeleton className="h-4 w-40" />
        </PageHeader>
      }
      main={[
        { hue: 'payment', icon: History, title: t(m.member.ledger), rows: 6 },
        { hue: 'payment', icon: Gift, title: t(m.member.redemptions), rows: 3 },
        { hue: 'payment', icon: Layers, title: t(m.member.lots), rows: 0 },
      ]}
      rail={[
        { hue: 'payment', icon: Coins, title: t(m.member.balance), rows: 4 },
        { hue: 'customer', icon: Award, title: t(m.member.tier), rows: 3 },
        { hue: 'customer', icon: Users, title: t(m.member.referrals), rows: 3 },
      ]}
    />
  );
}
