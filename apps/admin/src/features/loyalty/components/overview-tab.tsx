import type { LoyaltyOverview, LoyaltyProgram } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { useFormat, useT } from '../../../shared/i18n';
import { BarCell, ErrorPanel, Select } from '../../../shared/ui';
import { Award, Bell, Coins, Gift, Sparkles, UsersRound } from 'lucide-react';
import { SectionCard, SectionCardSkeleton, StatTilesSkeleton } from '../../../shared/detail';
import {
  loyaltyBreakdownQuery,
  loyaltyOverviewQuery,
  loyaltyTierDistributionQuery,
  type LoyaltyGranularity,
  type LoyaltyOverviewPeriod,
} from '../api/queries';
import { loyaltyMessages } from '../lib/messages';
import { PointsFlowChart } from './points-charts';

const m = loyaltyMessages;
const PERIODS = ['7d', '30d', '90d', '12m'] as const;
const MEMBER_STATUSES = ['active', 'suspended', 'opted_out', 'closed'] as const;
const ALERTS = [
  'referrals_on_hold',
  'custom_rewards_pending',
  'members_with_debt',
  'rules_budget_exhausted',
] as const;
const FUNNEL = ['clicks', 'signups', 'qualified', 'rewarded'] as const;
const RULE_TYPES = Object.keys(m.rules.type) as (keyof typeof m.rules.type)[];

/** One column per day, week or month, so that a period has 7 to 14 of them. */
const GRANULARITY: Record<LoyaltyOverviewPeriod, LoyaltyGranularity> = {
  '7d': 'day',
  '30d': 'week',
  '90d': 'week',
  '12m': 'month',
};

/** A stat tile: label, value and an optional second line. */
export function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="border-border rounded border p-3">
      <div className="text-muted-fg text-xs">{label}</div>
      <div className="num text-xl font-semibold">{value}</div>
      {hint === undefined ? null : <div className="text-muted-fg text-xs">{hint}</div>}
    </div>
  );
}

/**
 * F20 §12.2 overview: KPI tiles for a period with the period before, outstanding liability, the
 * alerts strip, points in and out, top earn rules and rewards, the referral funnel and the members
 * per tier.
 */
export function OverviewTab({
  environmentId,
  program,
}: {
  environmentId: string;
  program: LoyaltyProgram;
}) {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const { api } = router.options.context;
  const [period, setPeriod] = useState<LoyaltyOverviewPeriod>('30d');
  const overview = useQuery(loyaltyOverviewQuery(api, environmentId, period));
  const tiers = useQuery(loyaltyTierDistributionQuery(api, environmentId));
  const flow = useQuery({
    ...loyaltyBreakdownQuery(
      api,
      environmentId,
      overview.data?.current.from ?? '',
      overview.data?.current.to ?? '',
      GRANULARITY[period],
    ),
    enabled: overview.data !== undefined,
  });
  const total = MEMBER_STATUSES.reduce((sum, status) => sum + program.member_counts[status], 0);

  const topTier = Math.max(
    tiers.data?.members_without_tier ?? 0,
    ...(tiers.data?.tiers.map((tier) => tier.members) ?? []),
  );

  const rate = (value: string | null) =>
    value === null ? t(m.overview.none) : format.percent(Number(value) / 100);
  const ruleLabel = (row: LoyaltyOverview['top_rules'][number]) => {
    if (row.name !== null) return row.name;
    const type = RULE_TYPES.find((key) => key === row.rule_type);
    return type === undefined ? t(m.overview.otherRule) : t(m.rules.type[type]);
  };

  return (
    <div className="flex flex-col gap-4" data-testid="loyalty-overview">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-fg flex gap-3 text-sm">
          <span>
            {program.launched_at === null
              ? t(m.overview.notLaunched)
              : t(m.overview.launched, { date: format.dateTime(program.launched_at) })}
          </span>
          <span>
            {t(m.overview.channels, {
              count: program.channels.filter((c) => c.is_enabled).length,
            })}
          </span>
        </p>
        <div className="w-48">
          <Select
            aria-label={t(m.overview.period)}
            value={period}
            onValueChange={(value) => {
              setPeriod(value as LoyaltyOverviewPeriod);
            }}
            options={PERIODS.map((value) => ({ value, label: t(m.overview.periods[value]) }))}
          />
        </div>
      </div>
      {overview.isError ? (
        <ErrorPanel
          error={overview.error}
          onRetry={() => {
            void overview.refetch();
          }}
        />
      ) : null}
      {overview.isPending ? (
        <>
          <StatTilesSkeleton tiles={8} />
          <div className="grid gap-4 md:grid-cols-2">
            <SectionCardSkeleton hue="payment" icon={Sparkles} title={t(m.overview.topRules)} />
            <SectionCardSkeleton hue="payment" icon={Gift} title={t(m.overview.topRewards)} />
          </div>
        </>
      ) : null}
      {overview.data === undefined ? null : (
        <OverviewNumbers
          overview={overview.data}
          rate={rate}
          ruleLabel={ruleLabel}
          chart={
            flow.isError ? null : (
              <div data-testid="loyalty-overview-flow">
                <SectionCard
                  hue="payment"
                  icon={Coins}
                  title={t(m.overview.flow)}
                  loading={flow.isPending}
                >
                  {flow.data === undefined ? null : (
                    <div className="px-4 py-3">
                      <PointsFlowChart report={flow.data} />
                    </div>
                  )}
                </SectionCard>
              </div>
            )
          }
        />
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatTile label={t(m.overview.members)} value={format.number(total)} />
        {MEMBER_STATUSES.map((status) => (
          <StatTile
            key={status}
            label={t(m.overview.memberStatus[status])}
            value={format.number(program.member_counts[status])}
          />
        ))}
      </div>
      {tiers.isPending ? (
        <SectionCardSkeleton hue="customer" icon={Award} title={t(m.overview.tiers)} />
      ) : null}
      {tiers.data === undefined || tiers.data.tiers.length === 0 ? null : (
        <div data-testid="loyalty-overview-tiers">
          <SectionCard hue="customer" icon={Award} title={t(m.overview.tiers)}>
            <div className="overflow-x-auto px-4 py-2">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-muted-fg text-left">
                    <th className="py-1 font-normal">{t(m.overview.column.tier)}</th>
                    <td aria-hidden />
                    <th className="py-1 text-right font-normal">{t(m.overview.column.members)}</th>
                  </tr>
                </thead>
                <tbody>
                  {tiers.data.tiers.map((tier) => (
                    <tr key={tier.tier_id} className="border-border border-t">
                      <td className="py-1.5">{tier.name}</td>
                      <BarCell value={tier.members} max={topTier} />
                      <td className="num py-1.5 text-right">{format.number(tier.members)}</td>
                    </tr>
                  ))}
                  {tiers.data.members_without_tier === 0 ? null : (
                    <tr className="border-border border-t">
                      <td className="text-muted-fg py-1.5">{t(m.overview.noTier)}</td>
                      <BarCell value={tiers.data.members_without_tier} max={topTier} />
                      <td className="num py-1.5 text-right">
                        {format.number(tiers.data.members_without_tier)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>
      )}
    </div>
  );
}

function OverviewNumbers({
  overview,
  rate,
  ruleLabel,
  chart,
}: {
  overview: LoyaltyOverview;
  chart: ReactNode;
  rate: (value: string | null) => string;
  ruleLabel: (row: LoyaltyOverview['top_rules'][number]) => string;
}) {
  const t = useT();
  const format = useFormat();
  const { current, previous } = overview;
  const before = (value: string) => t(m.overview.previous, { value });
  const money = (value: { amount: string; currency: string }) =>
    format.money(value.amount, value.currency);
  const topPoints = Math.max(0, ...overview.top_rules.map((row) => row.points));
  const topRedemptions = Math.max(0, ...overview.top_rewards.map((row) => row.redemptions));
  const alerts = ALERTS.filter((key) => overview.alerts[key] > 0);
  return (
    <>
      {overview.is_test_data ? (
        <p className="text-muted-fg text-xs" data-testid="loyalty-sandbox">
          {t(m.overview.sandbox)}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="loyalty-kpis">
        <StatTile
          label={t(m.overview.kpi.members)}
          value={format.number(current.members_total)}
          hint={t(m.overview.kpi.membersNew, { count: current.members_new })}
        />
        <StatTile
          label={t(m.overview.kpi.active)}
          value={format.number(current.active_members)}
          hint={before(format.number(previous.active_members))}
        />
        <StatTile
          label={t(m.overview.kpi.earned)}
          value={format.number(current.points_earned)}
          hint={before(format.number(previous.points_earned))}
        />
        <StatTile
          label={t(m.overview.kpi.redeemed)}
          value={format.number(current.points_redeemed)}
          hint={before(format.number(previous.points_redeemed))}
        />
        <StatTile
          label={t(m.overview.kpi.redemptionRate)}
          value={rate(current.redemption_rate)}
          hint={before(rate(previous.redemption_rate))}
        />
        <StatTile
          label={t(m.overview.kpi.breakageRate)}
          value={rate(current.breakage_rate)}
          hint={before(rate(previous.breakage_rate))}
        />
        <StatTile
          label={t(m.overview.kpi.memberRevenue)}
          value={money(current.member_revenue)}
          hint={t(m.overview.kpiShare, {
            share: rate(current.member_revenue_share),
            before: money(previous.member_revenue),
          })}
        />
        <StatTile
          label={t(m.overview.kpi.repeatRate)}
          value={rate(current.repeat_rate_members)}
          hint={t(m.overview.kpiOthers, {
            others: rate(current.repeat_rate_others),
            before: rate(previous.repeat_rate_members),
          })}
        />
        <StatTile
          label={t(m.overview.kpi.pointsCost)}
          value={money(current.points_cost)}
          hint={before(money(previous.points_cost))}
        />
        {overview.liability === null ? null : (
          <StatTile
            label={t(m.overview.kpi.liability)}
            value={format.money(
              overview.liability.liability.amount,
              overview.liability.liability.currency,
            )}
            {...(overview.liability.expected_liability === null
              ? {}
              : {
                  hint: t(m.overview.kpi.expected, {
                    amount: format.money(
                      overview.liability.expected_liability.amount,
                      overview.liability.expected_liability.currency,
                    ),
                  }),
                })}
          />
        )}
      </div>
      {current.currencies_without_rate.length === 0 ? null : (
        <p className="text-muted-fg text-xs">
          {t(m.overview.noRate, {
            currencies: format.list(current.currencies_without_rate),
            target: current.total_revenue.currency,
          })}
        </p>
      )}
      {alerts.length === 0 ? null : (
        <div data-testid="loyalty-alerts">
          <SectionCard hue="risk" icon={Bell} title={t(m.overview.alerts)}>
            <ul className="px-4 py-3 text-sm">
              {alerts.map((key) => (
                <li key={key}>{t(m.overview.alert[key], { count: overview.alerts[key] })}</li>
              ))}
            </ul>
          </SectionCard>
        </div>
      )}
      {chart}
      <div className="grid gap-4 md:grid-cols-2">
        <div data-testid="loyalty-top-rules">
          <SectionCard hue="payment" icon={Sparkles} title={t(m.overview.topRules)}>
            <div className="overflow-x-auto px-4 py-2">
              {overview.top_rules.length === 0 ? (
                <p className="text-muted-fg text-sm">{t(m.overview.noData)}</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-muted-fg text-left">
                      <th className="py-1 font-normal">{t(m.overview.column.name)}</th>
                      <td aria-hidden />
                      <th className="py-1 text-right font-normal">{t(m.overview.column.points)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.top_rules.map((row) => (
                      <tr
                        key={row.rule_id ?? row.rule_type ?? ''}
                        className="border-border border-t"
                      >
                        <td className="py-1.5">{ruleLabel(row)}</td>
                        <BarCell value={row.points} max={topPoints} />
                        <td className="num py-1.5 text-right">{format.number(row.points)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </SectionCard>
        </div>
        <div data-testid="loyalty-top-rewards">
          <SectionCard hue="payment" icon={Gift} title={t(m.overview.topRewards)}>
            <div className="overflow-x-auto px-4 py-2">
              {overview.top_rewards.length === 0 ? (
                <p className="text-muted-fg text-sm">{t(m.overview.noData)}</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-muted-fg text-left">
                      <th className="py-1 font-normal">{t(m.overview.column.name)}</th>
                      <td aria-hidden />
                      <th className="py-1 text-right font-normal">
                        {t(m.overview.column.redemptions)}
                      </th>
                      <th className="py-1 text-right font-normal">{t(m.overview.column.points)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.top_rewards.map((row) => (
                      <tr key={row.reward_id} className="border-border border-t">
                        <td className="py-1.5">{row.name}</td>
                        <BarCell value={row.redemptions} max={topRedemptions} />
                        <td className="num py-1.5 text-right">{format.number(row.redemptions)}</td>
                        <td className="num py-1.5 text-right">{format.number(row.points)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </SectionCard>
        </div>
      </div>
      {overview.referral_funnel === null ? null : (
        <div data-testid="loyalty-funnel">
          <SectionCard hue="customer" icon={UsersRound} title={t(m.overview.funnel)}>
            <div className="overflow-x-auto px-4 py-2">
              <table className="w-full text-sm">
                <tbody>
                  {FUNNEL.map((step) => (
                    <tr key={step} className="border-border border-t">
                      <td className="py-1.5">{t(m.overview.funnelStep[step])}</td>
                      <BarCell
                        value={overview.referral_funnel?.[step] ?? 0}
                        max={Math.max(...FUNNEL.map((key) => overview.referral_funnel?.[key] ?? 0))}
                      />
                      <td className="num py-1.5 text-right">
                        {format.number(overview.referral_funnel?.[step] ?? 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>
      )}
    </>
  );
}
