import type { ApiClientOptions } from '@commerce/api-client';
import type { Order } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { Package, ShoppingBag } from 'lucide-react';
import { Chip, QuantityBadge, SectionCard, thumbnailsQuery } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { cn, Skeleton, StatusBadge, type StatusTone } from '../../../shared/ui';
import { workLines } from '../lib/bundles';
import { orderMessages as m } from '../messages';
import { BundleHint } from './bundle-hint';

type Line = Order['lines'][number];
type Client = ApiClientOptions & { environmentId: string };

/** Where the units of a line stand, from its quantities. */
function lineState(line: Line): {
  message: (typeof m.lineState)[keyof typeof m.lineState];
  tone: StatusTone;
} {
  const open = line.quantity - line.quantity_cancelled;
  if (open <= 0) return { message: m.lineState.cancelled, tone: 'neutral' };
  if (line.quantity_returned >= open) return { message: m.lineState.returned, tone: 'neutral' };
  if (line.quantity_fulfilled >= open) return { message: m.lineState.fulfilled, tone: 'ok' };
  if (line.quantity_fulfilled > 0) return { message: m.lineState.partly, tone: 'info' };
  if (line.quantity_to_fulfill === 0 && line.quantity_in_pending_fulfillments > 0) {
    return { message: m.lineState.inFulfillment, tone: 'info' };
  }
  return { message: m.lineState.toFulfill, tone: 'warn' };
}

/** The items of the order: picture, names, quantity, where each line stands, and the totals. */
export function OrderItems({ client, order }: { client: Client; order: Order }) {
  const t = useT();
  const format = useFormat();
  const money = (amount: string) => format.money(amount, order.currency);
  const gross = order.display_gross_prices;
  const work = workLines(order);
  const workIds = new Set(work.map((line) => line.id));
  const total = work.reduce((sum, line) => sum + line.quantity - line.quantity_cancelled, 0);
  const fulfilled = work.reduce((sum, line) => sum + line.quantity_fulfilled, 0);
  const thumbnails = useQuery(
    thumbnailsQuery(
      client,
      client.environmentId,
      order.lines.flatMap((line) => line.thumbnail_asset_id ?? []),
    ),
  );

  return (
    <SectionCard
      hue="items"
      icon={ShoppingBag}
      title={t(m.detail.items)}
      count={t(m.detail.itemsCount, {
        products: order.lines_count,
        units: order.items_quantity,
      })}
      aside={
        total > 0 ? (
          <StatusBadge tone={fulfilled >= total ? 'ok' : fulfilled > 0 ? 'info' : 'warn'}>
            {t(m.detail.fulfilledProgress, { fulfilled, total })}
          </StatusBadge>
        ) : null
      }
    >
      <div className="overflow-x-auto">
        <table aria-label={t(m.detail.items)} className="w-full min-w-150 text-left">
          <thead>
            <tr className="text-muted-fg border-border border-b text-xs">
              <th scope="col" className="px-4 py-2 font-medium">
                {t(m.detail.product)}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t(m.detail.unitPrice)}
              </th>
              <th scope="col" className="px-3 py-2 text-center font-medium">
                {t(m.detail.qty)}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {t(m.detail.lineFulfillment)}
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                {t(m.detail.total)}
              </th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line) => {
              const state = workIds.has(line.id) ? lineState(line) : null;
              const url = line.thumbnail_asset_id
                ? thumbnails.data?.get(line.thumbnail_asset_id)
                : undefined;
              return (
                <tr key={line.id} className="border-border border-b align-middle last:border-b-0">
                  <th scope="row" className="px-4 py-3 text-left font-normal">
                    <div
                      className={cn(
                        'flex items-center gap-3',
                        line.bundle_parent_line_id !== null && 'pl-6',
                      )}
                    >
                      {url ? (
                        <img
                          src={url}
                          alt=""
                          className="bg-subtle size-12 shrink-0 rounded-md object-cover"
                        />
                      ) : line.thumbnail_asset_id && thumbnails.isLoading ? (
                        <Skeleton className="size-12 shrink-0 rounded-md" />
                      ) : (
                        <span className="bg-subtle text-muted-fg flex size-12 shrink-0 items-center justify-center rounded-md">
                          <Package aria-hidden="true" className="size-5" />
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold">{line.product_name}</p>
                        <BundleHint order={order} line={line} />
                        {line.sku || line.variant_name ? (
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {line.sku ? <Chip mono>{line.sku}</Chip> : null}
                            {line.variant_name ? (
                              <Chip className="bg-info-bg text-info-fg">{line.variant_name}</Chip>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </th>
                  <td className="num px-3 py-3 text-right whitespace-nowrap">
                    {money(gross ? line.unit_price.gross : line.unit_price.net)}
                  </td>
                  <td className="px-3 py-3 text-center">
                    <QuantityBadge>
                      {t(m.detail.quantityBadge, { quantity: line.quantity })}
                    </QuantityBadge>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {state ? (
                      <StatusBadge tone={state.tone}>
                        {t(state.message, {
                          fulfilled: line.quantity_fulfilled,
                          total: line.quantity - line.quantity_cancelled,
                        })}
                      </StatusBadge>
                    ) : null}
                  </td>
                  <td className="num px-4 py-3 text-right font-semibold whitespace-nowrap">
                    {money(gross ? line.total_price.gross : line.total_price.net)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
