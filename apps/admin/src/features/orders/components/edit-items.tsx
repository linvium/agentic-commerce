import { callOperation, type ApiClientOptions } from '@commerce/api-client';
import { variantList, type Order, type OrderEditPreview } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { Package, Pencil, ShoppingBag, Trash2, Undo2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Chip, SectionCard, thumbnailsQuery } from '../../../shared/detail';
import { CHANGED_TINT, OldValue, QuantityStepper, WasValue } from '../../../shared/edit';
import { useFormat, useT } from '../../../shared/i18n';
import { EntityPicker, type PickerOption } from '../../../shared/inputs';
import { Button, cn, Skeleton, StatusBadge, Tooltip } from '../../../shared/ui';
import { draftMessages as dm } from '../lib/draft-messages';
import { editMessages as m } from '../lib/edit-messages';
import { BundleHint } from './bundle-hint';
import { PriceDialog } from './draft-adjustments';
import type { EditExtras } from './edit-adjustments';

type Line = Order['lines'][number];
type PreviewLine = OrderEditPreview['lines'][number];

export type AddedLine = {
  variant_id: string;
  name: string;
  quantity: number;
  /** Known only for products added on this visit; a resumed edit shows the placeholder. */
  thumbnail?: string | null;
  sku?: string | null;
};

export const openQuantity = (line: Line) => line.quantity - line.quantity_cancelled;

const differs = (a: string, b: string) => Number(a) !== Number(b);

function Thumbnail({ url, loading }: { url: string | undefined; loading: boolean }) {
  if (url) {
    return <img src={url} alt="" className="bg-subtle size-12 shrink-0 rounded-md object-cover" />;
  }
  if (loading) return <Skeleton className="size-12 shrink-0 rounded-md" />;
  return (
    <span className="bg-subtle text-muted-fg flex size-12 shrink-0 items-center justify-center rounded-md">
      <Package aria-hidden="true" className="size-5" />
    </span>
  );
}

function IconAction({
  label,
  danger = false,
  disabled,
  onClick,
  children,
}: {
  label: string;
  danger?: boolean;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip content={label}>
      <Button
        size="icon"
        className={danger ? 'text-bad-fg' : undefined}
        aria-label={label}
        disabled={disabled}
        onClick={onClick}
      >
        {children}
      </Button>
    </Tooltip>
  );
}

/**
 * §12.7 the lines of the edit: search to add, a price and a quantity per line, the line total
 * against the old one, removal and its undo. Prices and totals are the server's preview.
 */
export function EditItems({
  client,
  order,
  preview,
  quantities,
  added,
  extras,
  busy,
  canOverride,
  onQuantity,
  onAdded,
  onExtras,
}: {
  client: ApiClientOptions & { environmentId: string };
  order: Order;
  preview: OrderEditPreview | null;
  quantities: Record<string, number>;
  added: readonly AddedLine[];
  extras: EditExtras;
  busy: boolean;
  canOverride: boolean;
  onQuantity: (lineId: string, quantity: number) => void;
  onAdded: (next: AddedLine[]) => void;
  onExtras: (next: EditExtras) => void;
}) {
  const t = useT();
  const format = useFormat();
  const [pricing, setPricing] = useState<Line | null>(null);
  const money = (amount: string) => format.money(amount, order.currency);
  const views = new Map((preview?.lines ?? []).map((line) => [line.order_line_id, line]));
  // The preview lists the added lines in the order they were staged.
  const addedViews = (preview?.lines ?? []).filter((line) => line.change === 'added');
  const thumbnails = useQuery(
    thumbnailsQuery(client, client.environmentId, [
      ...order.lines.flatMap((line) => line.thumbnail_asset_id ?? []),
      ...added.flatMap((line) => line.thumbnail ?? []),
    ]),
  );
  const image = (id: string | null | undefined) => (
    <Thumbnail
      url={id ? thumbnails.data?.get(id) : undefined}
      loading={!!id && thumbnails.isLoading}
    />
  );
  const isChanged = (line: Line) =>
    (quantities[line.id] ?? openQuantity(line)) !== openQuantity(line) ||
    line.id in extras.prices ||
    (views.get(line.id)?.change ?? 'unchanged') !== 'unchanged';
  const kept = order.lines.filter((line) => (quantities[line.id] ?? openQuantity(line)) > 0);
  const units =
    kept.reduce((sum, line) => sum + (quantities[line.id] ?? openQuantity(line)), 0) +
    added.reduce((sum, line) => sum + line.quantity, 0);
  const changed = order.lines.filter(isChanged).length + added.length;

  const total = (after: string, before: string | null | undefined) => (
    <>
      <p className="num font-semibold">{money(after)}</p>
      {typeof before === 'string' && differs(before, after) ? (
        <p>
          <OldValue>{money(before)}</OldValue>
        </p>
      ) : null}
    </>
  );
  const names = (name: string, sku: string | null, variant: string, hint?: ReactNode) => (
    <div className="min-w-0">
      <p className="font-semibold">{name}</p>
      {hint}
      {sku || variant ? (
        <div className="mt-1 flex flex-wrap gap-1.5">
          {sku ? <Chip mono>{sku}</Chip> : null}
          {variant ? <Chip className="bg-info-bg text-info-fg">{variant}</Chip> : null}
        </div>
      ) : null}
    </div>
  );
  const unitPrice = (line: Line, view: PreviewLine | undefined, removed: boolean) => {
    const current = view && !removed ? view.unit_price_after : line.unit_price.gross;
    return (
      <div className="flex flex-col items-start gap-1">
        {canOverride && !removed ? (
          <Button
            className="num"
            aria-label={t(m.changePrice, { name: line.product_name })}
            disabled={busy}
            onClick={() => {
              setPricing(line);
            }}
          >
            {money(current)}
            <Pencil aria-hidden="true" className="text-muted-fg size-3.5" />
          </Button>
        ) : (
          <span className={cn('num', removed && 'text-muted-fg')}>{money(current)}</span>
        )}
        {differs(current, line.unit_price.gross) ? (
          <WasValue value={money(line.unit_price.gross)} className="num" />
        ) : null}
      </div>
    );
  };

  return (
    <SectionCard
      hue="items"
      icon={ShoppingBag}
      title={t(m.items)}
      count={t(m.itemsCount, { products: kept.length + added.length, units })}
      aside={changed > 0 ? <Chip hue="items">{t(m.changedCount, { count: changed })}</Chip> : null}
    >
      <div className="border-border border-b px-4 py-3">
        <EntityPicker
          label={t(m.add)}
          placeholder={t(m.search)}
          value={[]}
          queryKey={['order-edit-variant-picker']}
          disabled={busy}
          search={async (search) => {
            const page = await callOperation(client, variantList, { first: 20, search });
            return page.items.map((item) => ({
              id: item.id,
              label: item.display_name,
              secondary: item.sku ?? undefined,
              thumbnail: item.thumbnail,
            }));
          }}
          onChange={(picked) => {
            const variant: (PickerOption & { thumbnail?: string | null }) | undefined = picked[0];
            if (!variant) return;
            onAdded([
              ...added,
              {
                variant_id: variant.id,
                name: variant.label,
                quantity: 1,
                sku: variant.secondary ?? null,
                thumbnail: variant.thumbnail ?? null,
              },
            ]);
          }}
        />
      </div>
      <div className="overflow-x-auto">
        <table aria-label={t(m.items)} className="w-full min-w-160 text-left">
          <thead>
            <tr className="text-muted-fg border-border border-b text-xs">
              <th scope="col" className="px-4 py-2 font-medium">
                {t(m.product)}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {t(m.unitPrice)}
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {t(m.quantityColumn)}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t(m.lineTotal)}
              </th>
              <th scope="col" className="px-4 py-2">
                <span className="sr-only">{t(m.itemActions)}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line) => {
              const view = views.get(line.id);
              const locked = view?.quantity_locked ?? line.quantity_fulfilled;
              const quantity = quantities[line.id] ?? openQuantity(line);
              const removed = quantity === 0;
              return (
                <tr
                  key={line.id}
                  className={cn(
                    'border-border border-b align-middle last:border-b-0',
                    isChanged(line) && CHANGED_TINT,
                  )}
                >
                  <th scope="row" className="px-4 py-3 text-left font-normal">
                    <div className="flex items-center gap-3">
                      {image(line.thumbnail_asset_id)}
                      <div className={cn('min-w-0', removed && 'text-muted-fg line-through')}>
                        {names(
                          line.product_name,
                          line.sku,
                          line.variant_name,
                          <BundleHint order={order} line={line} />,
                        )}
                      </div>
                    </div>
                    {removed ? (
                      <StatusBadge tone="bad" className="mt-1">
                        {t(m.change.removed)}
                      </StatusBadge>
                    ) : null}
                    {locked > 0 ? (
                      <p className="text-muted-fg mt-1 text-xs">{t(m.locked, { count: locked })}</p>
                    ) : null}
                  </th>
                  <td className="px-3 py-3 whitespace-nowrap">{unitPrice(line, view, removed)}</td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <div className="flex flex-col items-start gap-1">
                      <QuantityStepper
                        label={t(m.quantity, { name: line.product_name })}
                        name={line.product_name}
                        value={quantity}
                        min={locked}
                        changed={quantity !== openQuantity(line)}
                        disabled={busy}
                        onChange={(next) => {
                          onQuantity(line.id, next);
                        }}
                      />
                      {quantity !== openQuantity(line) ? (
                        <WasValue value={String(openQuantity(line))} />
                      ) : null}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right whitespace-nowrap">
                    {view
                      ? total(view.total_after, view.total_before)
                      : total(line.total_price.gross, null)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {removed ? (
                      <IconAction
                        label={t(m.restoreItem, { name: line.product_name })}
                        disabled={busy}
                        onClick={() => {
                          onQuantity(line.id, openQuantity(line));
                        }}
                      >
                        <Undo2 aria-hidden="true" className="size-4" />
                      </IconAction>
                    ) : locked === 0 ? (
                      <IconAction
                        danger
                        label={t(m.removeItem, { name: line.product_name })}
                        disabled={busy}
                        onClick={() => {
                          onQuantity(line.id, 0);
                        }}
                      >
                        <Trash2 aria-hidden="true" className="size-4" />
                      </IconAction>
                    ) : null}
                  </td>
                </tr>
              );
            })}
            {added.map((line, index) => {
              const view =
                addedViews[index]?.variant_id === line.variant_id ? addedViews[index] : undefined;
              const name = view?.product_name || line.name;
              return (
                <tr
                  key={`${line.variant_id}-${String(index)}`}
                  className={cn(
                    'border-border border-b align-middle last:border-b-0',
                    CHANGED_TINT,
                  )}
                >
                  <th scope="row" className="px-4 py-3 text-left font-normal">
                    <div className="flex items-center gap-3">
                      {image(line.thumbnail)}
                      {names(name, view?.sku ?? line.sku ?? null, view?.variant_name ?? '')}
                    </div>
                    <StatusBadge tone="ok" className="mt-1">
                      {t(m.change.added)}
                    </StatusBadge>
                  </th>
                  <td className="num px-3 py-3 whitespace-nowrap">
                    {view ? money(view.unit_price_after) : null}
                  </td>
                  <td className="px-3 py-3">
                    <QuantityStepper
                      label={t(m.quantity, { name })}
                      name={name}
                      value={line.quantity}
                      min={1}
                      disabled={busy}
                      onChange={(quantity) => {
                        onAdded(
                          added.map((entry, position) =>
                            position === index ? { ...entry, quantity } : entry,
                          ),
                        );
                      }}
                    />
                  </td>
                  <td className="px-3 py-3 text-right whitespace-nowrap">
                    {view ? total(view.total_after, null) : null}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <IconAction
                      danger
                      label={t(m.removeItem, { name })}
                      disabled={busy}
                      onClick={() => {
                        onAdded(added.filter((_, position) => position !== index));
                      }}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </IconAction>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pricing ? (
        <PriceDialog
          title={t(dm.adjust.priceTitle, { name: pricing.product_name })}
          initial={extras.prices[pricing.id]?.unit_price ?? pricing.unit_price.gross}
          initialReason={extras.prices[pricing.id]?.reason ?? ''}
          busy={busy}
          onSave={(price, reason) => {
            onExtras({
              ...extras,
              prices: { ...extras.prices, [pricing.id]: { unit_price: price, reason } },
            });
            setPricing(null);
          }}
          onReset={
            pricing.id in extras.prices
              ? () => {
                  const prices = Object.fromEntries(
                    Object.entries(extras.prices).filter(([key]) => key !== pricing.id),
                  );
                  onExtras({ ...extras, prices });
                  setPricing(null);
                }
              : undefined
          }
          onClose={() => {
            setPricing(null);
          }}
        />
      ) : null}
    </SectionCard>
  );
}
