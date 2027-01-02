import type { ApiClientOptions } from '@commerce/api-client';
import type { Customer } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { useState } from 'react';
import { SectionCard } from '../../../shared/detail';
import { useT } from '../../../shared/i18n';
import { Button } from '../../../shared/ui';
import { customerDuplicatesQuery } from '../api/queries';
import { mergeMessages as m } from '../lib/merge-messages';
import { CustomerFacts } from './customer-facts';
import { MergeWizard } from './merge-wizard';
import { SignalChips } from './signal-chips';

const SHOWN = 3;

/** §12.3 Possible duplicates: the likeliest profiles of the same person. */
export function DuplicatesCard({
  client,
  customer,
  canMerge,
}: {
  client: ApiClientOptions & { environmentId: string };
  customer: Customer;
  canMerge: boolean;
}) {
  const t = useT();
  const found = useQuery(customerDuplicatesQuery(client, customer.id));
  const [merging, setMerging] = useState<Customer | null>(null);
  const items = (found.data?.items ?? []).slice(0, SHOWN);
  return (
    <>
      <SectionCard
        hue="customer"
        icon={Users}
        title={t(m.card.title)}
        loading={found.isPending}
        aside={
          found.data && items.length === 0 ? (
            <span className="text-muted-fg">{t(m.card.none)}</span>
          ) : null
        }
      >
        {found.isError ? (
          <p role="alert" className="text-bad-fg px-4 py-3">
            {t(m.card.failed)}
          </p>
        ) : items.length === 0 ? null : (
          <ul className="divide-border divide-y">
            {items.map((item) => (
              <li key={item.customer.id} className="flex flex-col items-start gap-2 px-4 py-3">
                <CustomerFacts customer={item.customer} />
                <SignalChips signals={item.signals} />
                {canMerge ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setMerging(item.customer);
                    }}
                  >
                    {t(m.review)}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      {merging === null ? null : (
        <MergeWizard
          client={client}
          pair={[customer, merging]}
          onClose={() => {
            setMerging(null);
          }}
        />
      )}
    </>
  );
}
