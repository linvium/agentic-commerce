import type { CustomerDuplicatePair } from '@commerce/contracts';
import { useInfiniteQuery, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, Link, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { TableSkeleton } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { DataTable, DataTableBar, DataTablePage, RowActions } from '../../../shared/list';
import { Button, EmptyPanel, ErrorPanel, PageHeader } from '../../../shared/ui';
import { can, dashboardContextQuery } from '../../dashboard';
import { duplicatePairsQuery } from '../api/queries';
import { CustomerFacts } from '../components/customer-facts';
import { MergeWizard } from '../components/merge-wizard';
import { SignalChips } from '../components/signal-chips';
import { mergeMessages as m } from '../lib/merge-messages';
import { customersMessages } from '../lib/messages';

const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

/** Customers › Possible duplicates (F14 §12.3). */
export function DuplicatesPage() {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const params = storeRoute.useParams();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const client = { ...api, environmentId };
  const { data: dashboard } = useSuspenseQuery(dashboardContextQuery(api, environmentId));
  const canMerge =
    can(dashboard.permissions, 'customers:write') && can(dashboard.permissions, 'customers:merge');
  const query = useInfiniteQuery(duplicatePairsQuery(client));
  const pairs = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [merging, setMerging] = useState<CustomerDuplicatePair | null>(null);
  const listHref = router.history.location.pathname.replace(/\/[^/]+$/, '');

  return (
    <DataTablePage>
      <PageHeader
        title={t(m.page.title)}
        back={{
          label: t(customersMessages.title),
          href: listHref,
          onBack: () => {
            void router.navigate({ href: listHref });
          },
        }}
      />
      <DataTableBar>
        <p>{t(m.page.help)}</p>
      </DataTableBar>
      {query.isPending ? <TableSkeleton headers={4} rows={6} /> : null}
      {query.isError ? (
        <div className="p-4">
          <ErrorPanel error={query.error} onRetry={() => void query.refetch()} />
        </div>
      ) : null}
      {query.data ? (
        <DataTable
          label={t(m.page.title)}
          count={pairs.length}
          empty={<EmptyPanel title={t(m.page.empty)} body={t(m.page.emptyBody)} />}
        >
          <thead>
            <tr>
              <th scope="col" colSpan={2}>
                {t(m.page.pair)}
              </th>
              <th scope="col">{t(m.page.why)}</th>
              <th scope="col" className="text-right">
                {t(m.page.score)}
              </th>
              {canMerge ? <th scope="col" /> : null}
            </tr>
          </thead>
          <tbody>
            {pairs.map((pair) => (
              <tr key={pair.customers.map((customer) => customer.id).join(':')}>
                {pair.customers.map((customer) => (
                  <td key={customer.id} className="py-2">
                    <Link
                      to="/$orgSlug/$storeSlug/$envSlug/customers/$customerId"
                      params={{ ...params, customerId: customer.id }}
                      className="hover:underline"
                    >
                      <CustomerFacts customer={customer} />
                    </Link>
                  </td>
                ))}
                <td>
                  <SignalChips signals={pair.signals} />
                </td>
                <td className="num text-right">
                  {format.number(pair.score, { style: 'percent' })}
                </td>
                {canMerge ? (
                  <td>
                    <RowActions>
                      <Button
                        size="sm"
                        onClick={() => {
                          setMerging(pair);
                        }}
                      >
                        {t(m.review)}
                      </Button>
                    </RowActions>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </DataTable>
      ) : null}
      {query.hasNextPage ? (
        <DataTableBar>
          <Button
            disabled={query.isFetchingNextPage}
            onClick={() => {
              void query.fetchNextPage();
            }}
          >
            {t(m.page.more)}
          </Button>
        </DataTableBar>
      ) : null}
      {merging === null ? null : (
        <MergeWizard
          client={client}
          pair={merging.customers}
          onClose={() => {
            setMerging(null);
          }}
        />
      )}
    </DataTablePage>
  );
}
