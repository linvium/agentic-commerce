import type { WebhookDelivery } from '@commerce/contracts';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useAccess } from '../../../shared/access';
import { TableSkeleton } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import {
  Button,
  DatePicker,
  EmptyPanel,
  ErrorPanel,
  Select,
  StatusBadge,
} from '../../../shared/ui';
import { deliveriesQuery } from '../api/queries';
import { useEnvironment } from '../hooks/use-environment';
import { webhookMessages as m } from '../lib/messages';
import { deliveryError, DELIVERY_TONE } from '../lib/present';
import { DELIVERY_STATUSES, type WebhookSearch } from '../lib/search';
import { DeliverySheet } from './delivery-sheet';
import { EventSelect } from './event-select';
import { ReplayDialog } from './replay-dialog';

type DeliveriesTabProps = {
  endpointId: string;
  search: WebhookSearch;
  onSearch: (patch: WebhookSearch) => void;
};

/** §12.3 what was sent to an endpoint, newest first; a row opens the delivery. */
export function DeliveriesTab({ endpointId, search, onSearch }: DeliveriesTabProps) {
  const t = useT();
  const { can } = useAccess();
  const { client } = useEnvironment();
  const deliveries = useInfiniteQuery(deliveriesQuery(client, endpointId, search));
  const rows = deliveries.data?.pages.flatMap((page) => page.items) ?? [];
  const [replaying, setReplaying] = useState(false);
  const columns = [
    m.deliveries.time,
    m.deliveries.event,
    m.deliveries.status,
    m.deliveries.kind,
    m.deliveries.attempts,
    m.deliveries.response,
    m.deliveries.duration,
    m.deliveries.next,
  ];
  const filtered = [search.status, search.event, search.from, search.to].some(
    (value) => value !== undefined,
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-44">
          <Select
            aria-label={t(m.deliveries.status)}
            value={search.status ?? ''}
            onValueChange={(status) => {
              onSearch({ status: DELIVERY_STATUSES.find((known) => known === status) });
            }}
            options={[
              { value: '', label: t(m.deliveries.anyStatus) },
              ...DELIVERY_STATUSES.map((status) => ({
                value: status,
                label: t(m.deliveries.statuses[status]),
              })),
            ]}
          />
        </div>
        <div className="w-64">
          <EventSelect
            label={t(m.deliveries.event)}
            noneLabel={t(m.deliveries.anyEvent)}
            value={search.event ?? ''}
            onChange={(event) => {
              onSearch({ event: event || undefined });
            }}
          />
        </div>
        {(['from', 'to'] as const).map((edge) => (
          <div key={edge} className="w-40">
            <DatePicker
              aria-label={t(m.deliveries[edge])}
              placeholder={t(m.deliveries[edge])}
              value={search[edge] ?? ''}
              onChange={(value) => {
                onSearch({ [edge]: value || undefined });
              }}
            />
          </div>
        ))}
        {filtered ? (
          <Button
            variant="ghost"
            onClick={() => {
              onSearch({ status: undefined, event: undefined, from: undefined, to: undefined });
            }}
          >
            {t(m.deliveries.clear)}
          </Button>
        ) : null}
        {can('webhooks:replay') ? (
          <Button
            className="ml-auto"
            onClick={() => {
              setReplaying(true);
            }}
          >
            {t(m.replay.open)}
          </Button>
        ) : null}
      </div>
      {deliveries.isError ? (
        <ErrorPanel error={deliveries.error} onRetry={() => void deliveries.refetch()} />
      ) : deliveries.isPending ? (
        <TableSkeleton headers={columns.map((column) => t(column))} />
      ) : rows.length === 0 ? (
        <EmptyPanel title={t(m.deliveries.empty)} body={t(m.deliveries.emptyBody)} />
      ) : (
        <div className="surface-card overflow-x-auto">
          <table className="data-table" aria-label={t(m.tabs.deliveries)}>
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column.key} scope="col">
                    {t(column)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <DeliveryRow
                  key={row.id}
                  delivery={row}
                  onOpen={() => {
                    onSearch({ delivery: row.id });
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {deliveries.hasNextPage ? (
        <div>
          <Button
            disabled={deliveries.isFetchingNextPage}
            onClick={() => void deliveries.fetchNextPage()}
          >
            {t(m.actions.loadMore)}
          </Button>
        </div>
      ) : null}
      {search.delivery === undefined ? null : (
        <DeliverySheet
          key={search.delivery}
          id={search.delivery}
          onClose={() => {
            onSearch({ delivery: undefined });
          }}
        />
      )}
      {replaying ? (
        <ReplayDialog
          endpointId={endpointId}
          onClose={() => {
            setReplaying(false);
          }}
          onStarted={() => {
            onSearch({ tab: 'replays' });
          }}
        />
      ) : null}
    </div>
  );
}

function DeliveryRow({ delivery, onOpen }: { delivery: WebhookDelivery; onOpen: () => void }) {
  const t = useT();
  const format = useFormat();
  const error = deliveryError(delivery.last_error_kind);
  return (
    <tr>
      <td>{format.dateTime(delivery.created_at)}</td>
      <td>
        <Button variant="ghost" size="sm" className="-ml-2 px-2" onClick={onOpen}>
          <code className="text-xs">{delivery.event_type}</code>
        </Button>
      </td>
      <td>
        <StatusBadge tone={DELIVERY_TONE[delivery.status]}>
          {t(m.deliveries.statuses[delivery.status])}
        </StatusBadge>
      </td>
      <td>{t(m.deliveries.kinds[delivery.kind])}</td>
      <td className="num">{format.number(delivery.attempt_count)}</td>
      <td>
        {delivery.last_response_status === null ? (
          <span className="text-muted-fg">{error ? t(error) : ''}</span>
        ) : (
          <span className="num">{delivery.last_response_status}</span>
        )}
      </td>
      <td className="num">
        {delivery.duration_ms === null ? '' : t(m.ms, { ms: delivery.duration_ms })}
      </td>
      <td>{delivery.next_attempt_at ? format.relative(delivery.next_attempt_at) : ''}</td>
    </tr>
  );
}
