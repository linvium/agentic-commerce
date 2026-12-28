import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, Link, useRouter } from '@tanstack/react-router';
import { History } from 'lucide-react';
import type { ReactNode } from 'react';
import { can, dashboardContextQuery } from '../../dashboard';
import { SectionCard, SectionCardSkeleton, StatTilesSkeleton } from '../../../shared/detail';
import { useFormat, useT, type MessageDescriptor } from '../../../shared/i18n';
import { Button, ErrorPanel, PageHeader, StatusBadge } from '../../../shared/ui';
import { overviewQuery } from '../api/overview-queries';
import { BundleOfferButton } from '../components/bundle-offer-button';
import { JOB_TONE } from '../components/jobs-tab';
import { HealthSkeleton, MerchandisingHealth } from '../components/merchandising-health';
import { NewRuleButton } from '../components/new-rule-button';
import { overviewMessages as m } from '../lib/overview-messages';
import { ruleMessages } from '../lib/rule-messages';

const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

/**
 * F11 §12.9 overview, the first tab of Merchandising: relations, suggestions, rules and placements
 * at a glance with links into each, coverage and opportunities, and the latest job runs. The AI
 * budget arrives with F11.11.
 */
export function MerchandisingOverviewPage() {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const params = storeRoute.useParams();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const { data: dashboard } = useSuspenseQuery(dashboardContextQuery(api, environmentId));
  const canWrite = can(dashboard.permissions, 'merchandising:write');
  const overview = useQuery(overviewQuery(api, environmentId));
  const data = overview.data;

  return (
    <>
      <PageHeader
        title={t(m.title)}
        actions={
          canWrite ? (
            <>
              <BundleOfferButton />
              <NewRuleButton variant="secondary" params={params}>
                {t(m.createRule)}
              </NewRuleButton>
              <Button variant="primary" asChild>
                <Link
                  to="/$orgSlug/$storeSlug/$envSlug/merchandising/placements/new"
                  params={params}
                >
                  {t(m.createPlacement)}
                </Link>
              </Button>
            </>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-4 p-4 md:p-6">
        {overview.isError ? (
          <ErrorPanel
            error={overview.error}
            onRetry={() => {
              void overview.refetch();
            }}
          />
        ) : data === undefined ? (
          <>
            <StatTilesSkeleton />
            <HealthSkeleton />
            <SectionCardSkeleton hue="neutral" icon={History} title={t(m.jobs)} />
          </>
        ) : (
          <>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label={t(m.title)}>
              <Tile
                label={m.activeRelations}
                value={format.number(data.activeRelations)}
                hint={t(m.activeRelationsHint)}
                link={
                  <Link to="/$orgSlug/$storeSlug/$envSlug/merchandising/relations" params={params}>
                    {t(m.relationsLink)}
                  </Link>
                }
              />
              <Tile
                label={m.suggested}
                value={format.number(data.suggestedRelations)}
                hint={t(m.suggestedHint)}
                link={
                  <Link
                    to="/$orgSlug/$storeSlug/$envSlug/merchandising/suggestions"
                    params={params}
                  >
                    {t(m.suggestionsLink)}
                  </Link>
                }
              />
              <Tile
                label={m.rules}
                value={format.number(data.rules.total)}
                hint={t(m.rulesHint, data.rules)}
                link={
                  <Link to="/$orgSlug/$storeSlug/$envSlug/merchandising/rules" params={params}>
                    {t(m.open, { name: t(m.rules) })}
                  </Link>
                }
              />
              <Tile
                label={m.placements}
                value={format.number(data.placements.total)}
                hint={t(m.placementsHint, data.placements)}
                link={
                  <Link to="/$orgSlug/$storeSlug/$envSlug/merchandising/placements" params={params}>
                    {t(m.open, { name: t(m.placements) })}
                  </Link>
                }
              />
            </ul>

            <MerchandisingHealth client={api} environmentId={environmentId} canWrite={canWrite} />

            <SectionCard
              hue="neutral"
              icon={History}
              title={t(m.jobs)}
              aside={
                <Link
                  className="text-xs underline"
                  to="/$orgSlug/$storeSlug/$envSlug/merchandising/rules"
                  params={params}
                  search={{ tab: 'jobs' }}
                >
                  {t(m.allJobs)}
                </Link>
              }
            >
              {data.jobs.length === 0 ? (
                <p className="text-muted-fg px-4 py-3 text-sm">{t(m.jobsEmpty)}</p>
              ) : (
                <ul className="flex flex-col">
                  {data.jobs.map((job) => (
                    <li
                      key={job.id}
                      className="border-border flex flex-wrap items-center gap-3 border-t px-4 py-2 text-sm first:border-t-0"
                    >
                      <span>{t(ruleMessages.jobs.type[job.job_type])}</span>
                      <StatusBadge tone={JOB_TONE[job.status]}>
                        {t(ruleMessages.jobs.status[job.status])}
                      </StatusBadge>
                      <span className="text-muted-fg num ml-auto text-xs">
                        {format.dateTime(job.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          </>
        )}
      </div>
    </>
  );
}

function Tile({
  label,
  value,
  hint,
  link,
}: {
  label: MessageDescriptor;
  value: string;
  hint: string;
  link: ReactNode;
}) {
  const t = useT();
  return (
    <li className="surface-card flex flex-col gap-1 p-4">
      <span className="text-muted-fg text-xs">{t(label)}</span>
      <span className="num text-2xl font-semibold">{value}</span>
      <span className="text-muted-fg text-xs">{hint}</span>
      <span className="text-xs underline">{link}</span>
    </li>
  );
}
