import { Boxes, MoreHorizontal, Plus } from 'lucide-react';
import { callOperation, ApiRequestError, type ApiClientOptions } from '@commerce/api-client';
import {
  productGet,
  productReorderVariants,
  productSetDefaultVariant,
  variantDelete,
  type Product,
  type Variant,
} from '@commerce/contracts';
import { useMutation } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { variantBulkUpdate, variantChannelListingBulkUpdate } from '../../api/catalog-contracts';
import { WasValue } from '../../../../shared/edit';
import { Card } from '../../../../shared/form';
import { useT } from '../../../../shared/i18n';
import {
  Button,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  StatusBadge,
  Switch,
  cn,
  Input,
} from '../../../../shared/ui';
import { isPrice, priceWarnings } from '../../lib/money';
import { editorMessages as m } from '../../lib/editor-messages';
import { variantMessages as v } from '../../lib/variant-messages';
import type { ProductStock } from '../../hooks/use-product-stock';
import { StockFigure } from '../detail/variants-table';
import { GeneratorDialog } from './generator-dialog';
import { CELL, ChannelSwitch, GridCell, GridHead, TABLE, type GridChannel } from './grid-parts';

type VariantsCardProps = {
  client: ApiClientOptions;
  product: Product;
  channels: readonly GridChannel[];
  canReadCost: boolean;
  canWrite: boolean;
  /** The price follows the items of the bundle (F11 BR-F11-20). */
  priceManaged: boolean;
  base: string;
  onChanged: (product: Product) => void;
  onOpen: (href: string) => void;
  /** Null hides the stock column (no `inventory:read`). */
  stock: ProductStock | null;
  /** Opens the attributes of the product type ("Add option"); left out without the permission. */
  onEditType?: (() => void) | undefined;
};

type TextCell = 'name' | 'sku' | 'gtin';
type MoneyCell = 'price' | 'compare_at' | 'cost';
/** Prices and "for sale" are per channel; name, SKU and barcode are the variant's own. */
type ListingDraft = Partial<Record<MoneyCell, string>> & { available?: boolean };
type Draft = Partial<Record<TextCell, string>> & { listings?: Record<string, ListingDraft> };

const MONEY: readonly MoneyCell[] = ['price', 'compare_at', 'cost'];

const sorted = (variants: readonly Variant[]) =>
  [...variants].sort((a, b) => a.sort_order - b.sort_order);

const listingOf = (variant: Variant, channel: string) =>
  variant.channel_listings.find((item) => item.channel === channel);

const savedMoney = (variant: Variant, channel: string, cell: MoneyCell) =>
  listingOf(variant, channel)?.[cell] ?? '';

const savedForSale = (variant: Variant, channel: string) =>
  listingOf(variant, channel)?.is_available_for_purchase ?? true;

const cellCount = (draft: Draft) =>
  Object.keys(draft).filter((key) => key !== 'listings').length +
  Object.values(draft.listings ?? {}).reduce((sum, item) => sum + Object.keys(item).length, 0);

/** The options that tell the variants apart, with the values the variants hold. */
function optionsOf(variants: readonly Variant[]) {
  const options = new Map<string, { name: string; values: Map<string, string> }>();
  for (const variant of variants) {
    for (const held of variant.attributes) {
      if (!held.attribute.is_variant_selection) continue;
      const option = options.get(held.attribute.id) ?? {
        name: held.attribute.name,
        values: new Map<string, string>(),
      };
      for (const value of held.values) option.values.set(value.id, value.name);
      options.set(held.attribute.id, option);
    }
  }
  return [...options].map(([id, option]) => ({ id, ...option }));
}

/** The variants datagrid of a multi-variant product (§12.3.4): edits pile up, one save sends them. */
export function VariantsCard({
  client,
  product,
  channels,
  canReadCost,
  canWrite,
  priceManaged,
  base,
  onChanged,
  onOpen,
  stock,
  onEditType,
}: VariantsCardProps) {
  const t = useT();
  const variants = sorted(product.variants);
  const listed = channels.filter((channel) =>
    product.channel_listings.some((listing) => listing.channel === channel.id),
  );
  const [channel, setChannel] = useState(listed[0]?.id ?? '');
  const selected = listed.find((item) => item.id === channel) ?? listed[0];
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generating, setGenerating] = useState(false);
  const [deleting, setDeleting] = useState<Variant | null>(null);
  const [announce, setAnnounce] = useState('');
  const [summary, setSummary] = useState('');
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const count = Object.values(drafts).reduce((total, draft) => total + cellCount(draft), 0);

  const setText = (id: string, cell: TextCell, value: string) => {
    setDrafts((previous) => ({ ...previous, [id]: { ...previous[id], [cell]: value } }));
  };
  const setListing = (id: string, channelId: string, patch: ListingDraft) => {
    setDrafts((previous) => {
      const listings = previous[id]?.listings;
      return {
        ...previous,
        [id]: {
          ...previous[id],
          listings: { ...listings, [channelId]: { ...listings?.[channelId], ...patch } },
        },
      };
    });
  };
  const current = (variant: Variant, channelId: string, cell: MoneyCell) =>
    drafts[variant.id]?.listings?.[channelId]?.[cell] ?? savedMoney(variant, channelId, cell);

  const invalid = (value: string) => (isPrice(value) ? '' : t(v.grid.invalidPrice));
  const badChannels = listed.filter((item) =>
    variants.some((variant) =>
      MONEY.some((cell) => invalid(current(variant, item.id, cell)) !== ''),
    ),
  );
  const blocked = badChannels.length > 0;
  const missing = new Set(
    listed
      .filter((item) => variants.some((variant) => current(variant, item.id, 'price') === ''))
      .map((item) => item.id),
  );

  const save = useMutation({
    mutationFn: async () => {
      const updates = variants.flatMap((variant) => {
        const draft = drafts[variant.id];
        const patch: Record<string, string | null> = {};
        for (const cell of ['name', 'sku', 'gtin'] as const) {
          const value = draft?.[cell];
          if (value !== undefined) patch[cell] = value.trim() === '' ? null : value.trim();
        }
        return Object.keys(patch).length === 0
          ? []
          : [{ id: variant.id, expected_version: variant.version, ...patch }];
      });
      const prices = variants.flatMap((variant) =>
        Object.entries(drafts[variant.id]?.listings ?? {}).map(([channelId, draft]) => {
          const text = (cell: MoneyCell) => {
            const value = (draft[cell] ?? savedMoney(variant, channelId, cell)).trim();
            return value === '' ? null : value;
          };
          return {
            variant: variant.id,
            channel: channelId,
            price: text('price'),
            compare_at: text('compare_at'),
            ...(canReadCost ? { cost: text('cost') } : {}),
            is_available_for_purchase: draft.available ?? savedForSale(variant, channelId),
          };
        }),
      );
      const failed: Record<string, string> = {};
      const collect = (
        result: {
          results: readonly {
            status: string;
            error: { message?: string | undefined; code: string } | null;
          }[];
        },
        ids: string[],
      ) => {
        result.results.forEach((item, index) => {
          const id = ids[index];
          if (!id) return;
          if (item.status === 'failed') failed[id] = item.error?.message ?? item.error?.code ?? '';
        });
      };
      if (updates.length > 0) {
        const result = await callOperation(client, variantBulkUpdate, {
          items: updates,
          error_policy: 'reject_failed_rows',
        });
        collect(
          result,
          updates.map((item) => item.id),
        );
      }
      if (prices.length > 0) {
        const result = await callOperation(client, variantChannelListingBulkUpdate, {
          items: prices,
          source: 'manual',
          error_policy: 'reject_failed_rows',
        });
        collect(
          result,
          prices.map((item) => item.variant),
        );
      }
      const touched = new Set([
        ...updates.map((item) => item.id),
        ...prices.map((item) => item.variant),
      ]);
      const ok = touched.size - Object.keys(failed).length;
      return { failed, ok, touched };
    },
    onSuccess: async ({ failed, ok, touched }) => {
      setErrors(failed);
      setSummary(t(v.grid.savedSummary, { ok, failed: Object.keys(failed).length }));
      // Rows that saved are no longer drafts; failed rows keep their edits.
      setDrafts((previous) =>
        Object.fromEntries(
          Object.entries(previous).filter(([id]) => failed[id] !== undefined || !touched.has(id)),
        ),
      );
      onChanged(await callOperation(client, productGet, { id: product.id }));
    },
  });

  const reorder = useMutation({
    mutationFn: (ids: string[]) =>
      callOperation(client, productReorderVariants, { id: product.id, variant_ids: ids }),
    onSuccess: onChanged,
  });
  const setDefault = useMutation({
    mutationFn: (id: string) =>
      callOperation(client, productSetDefaultVariant, { id: product.id, variant: id }),
    onSuccess: onChanged,
  });
  const remove = useMutation({
    mutationFn: (id: string) => callOperation(client, variantDelete, { id }),
    onSuccess: async () => {
      setDeleting(null);
      onChanged(await callOperation(client, productGet, { id: product.id }));
    },
  });

  const move = (index: number, delta: -1 | 1) => {
    const variant = variants[index];
    const target = index + delta;
    if (!variant || target < 0 || target >= variants.length) return;
    const order = variants.map((item) => item.id);
    order.splice(index, 1);
    order.splice(target, 0, variant.id);
    setAnnounce(t(v.grid.moved, { name: variant.display_name, position: target + 1 }));
    reorder.mutate(order);
  };

  const purchasable = selected
    ? variants.filter((variant) =>
        variant.channel_listings.some((item) => item.channel === selected.id && item.purchasable),
      ).length
    : 0;
  const failure = [save, reorder, setDefault, remove].find((mutation) => mutation.isError)?.error;

  const selectedId = selected?.id ?? '';
  const options = optionsOf(variants);
  const columns = 6 + (canReadCost ? 1 : 0) + (stock ? 1 : 0);
  const variantHref = (id: string) => `${base}/products/${product.id}/variants/${id}`;

  const textInput = (variant: Variant, cell: TextCell, label: string) => (
    <Input
      value={drafts[variant.id]?.[cell] ?? variant[cell] ?? ''}
      disabled={!canWrite}
      aria-label={t(v.grid.cellLabel, { column: label, name: variant.display_name })}
      className={cn(cell !== 'name' && 'num')}
      onChange={(event) => {
        setText(variant.id, cell, event.target.value);
      }}
    />
  );
  const textWas = (variant: Variant, cell: TextCell) => {
    const value = drafts[variant.id]?.[cell];
    const old = variant[cell] ?? '';
    return value !== undefined && value !== old ? old : undefined;
  };
  const moneyCell = (variant: Variant, cell: MoneyCell, label: string, warning?: string) => {
    const value = current(variant, selectedId, cell);
    const old = savedMoney(variant, selectedId, cell);
    const problem = invalid(value);
    return (
      <GridCell was={value === old ? undefined : old} className="text-right">
        {selected ? (
          <Input
            value={value}
            disabled={!canWrite || (priceManaged && cell !== 'cost')}
            aria-label={t(v.grid.cellLabel, { column: label, name: variant.display_name })}
            aria-invalid={problem ? true : undefined}
            inputMode="decimal"
            className={cn('num ml-auto w-24 text-right', problem && 'border-bad-dot')}
            onChange={(event) => {
              setListing(variant.id, selectedId, { [cell]: event.target.value });
            }}
          />
        ) : null}
        {problem ? (
          <span role="alert" className="text-bad-fg block text-xs">
            {problem}
          </span>
        ) : warning ? (
          <span role="status" className="text-warn-fg block text-xs">
            {warning}
          </span>
        ) : null}
      </GridCell>
    );
  };

  return (
    <Card
      id="variants"
      section={{ hue: 'items', icon: Boxes }}
      title={t(v.title)}
      count={product.variants_count}
      actions={
        selected ? (
          <ChannelSwitch
            channels={listed}
            value={selected.id}
            onChange={setChannel}
            missing={missing}
          />
        ) : null
      }
    >
      {options.length > 0 || onEditType ? (
        <ul aria-label={t(v.grid.options)} className="flex flex-col gap-2">
          {options.map((option) => (
            <li key={option.id} className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{option.name}</span>
              {[...option.values].map(([id, name]) => (
                <span key={id} className="bg-subtle rounded-md px-2 py-0.5 text-xs">
                  {name}
                </span>
              ))}
              {canWrite ? (
                <Button
                  size="sm"
                  aria-label={t(v.grid.cellLabel, {
                    column: t(v.grid.addValue),
                    name: option.name,
                  })}
                  onClick={() => {
                    setGenerating(true);
                  }}
                >
                  <Plus aria-hidden="true" className="size-3" />
                  {t(v.grid.addValue)}
                </Button>
              ) : null}
            </li>
          ))}
          {onEditType ? (
            <li className="flex justify-end">
              <Button size="sm" onClick={onEditType}>
                <Plus aria-hidden="true" className="size-3" />
                {t(v.grid.addOption)}
              </Button>
            </li>
          ) : null}
        </ul>
      ) : null}
      {listed.length === 0 ? <p className="text-muted-fg text-sm">{t(v.grid.noChannels)}</p> : null}
      {priceManaged ? <p className="text-muted-fg text-xs">{t(m.pricingExtra.managed)}</p> : null}
      <div role="status" aria-live="polite" className="sr-only">
        {announce}
      </div>
      <div className="-mx-4 overflow-x-auto">
        <table className={TABLE}>
          <caption className="sr-only">{t(v.grid.label)}</caption>
          <GridHead canReadCost={canReadCost} withStock={stock !== null} withActions />
          <tbody>
            {variants.map((variant, index) => {
              const draft = drafts[variant.id];
              const listing = draft?.listings?.[selectedId];
              const warnings = priceWarnings({
                price: current(variant, selectedId, 'price'),
                compare_at: current(variant, selectedId, 'compare_at'),
                cost: current(variant, selectedId, 'cost'),
              });
              const forSale = listing?.available ?? savedForSale(variant, selectedId);
              const open = expanded.has(variant.id);
              return (
                <Fragment key={variant.id}>
                  <tr className={cn('align-top', errors[variant.id] && 'bg-bad-bg')}>
                    <th scope="row" className={`${CELL} font-medium`}>
                      <a
                        href={variantHref(variant.id)}
                        aria-label={t(v.page.openVariant, { name: variant.display_name })}
                        className="hover:underline"
                        onClick={(event) => {
                          if (event.button !== 0 || event.metaKey || event.ctrlKey) return;
                          event.preventDefault();
                          onOpen(variantHref(variant.id));
                        }}
                      >
                        {variant.display_name}
                      </a>
                      {variant.is_default ? (
                        <span className="ml-2">
                          <StatusBadge tone="neutral">{t(v.grid.default)}</StatusBadge>
                        </span>
                      ) : null}
                      {errors[variant.id] ? (
                        <span role="alert" className="text-bad-fg block text-xs">
                          {t(v.grid.rowError, { message: errors[variant.id] ?? '' })}
                        </span>
                      ) : null}
                    </th>
                    <GridCell was={textWas(variant, 'sku')}>
                      {textInput(variant, 'sku', t(v.grid.sku))}
                    </GridCell>
                    {moneyCell(
                      variant,
                      'price',
                      t(v.grid.price),
                      warnings.belowCost ? t(v.grid.belowCost) : undefined,
                    )}
                    {moneyCell(
                      variant,
                      'compare_at',
                      t(v.grid.compareAt),
                      warnings.compareLow ? t(v.grid.compareLow) : undefined,
                    )}
                    {canReadCost ? moneyCell(variant, 'cost', t(v.grid.cost)) : null}
                    {stock ? (
                      <td className={`${CELL} text-right`}>
                        <StockFigure stock={stock.byVariant.get(variant.id)} />
                      </td>
                    ) : null}
                    <GridCell
                      was={
                        forSale === savedForSale(variant, selectedId)
                          ? undefined
                          : t(forSale ? v.grid.no : v.grid.yes)
                      }
                    >
                      {selected ? (
                        <Switch
                          aria-label={t(v.grid.cellLabel, {
                            column: t(v.grid.forSale),
                            name: variant.display_name,
                          })}
                          checked={forSale}
                          disabled={!canWrite}
                          onCheckedChange={(checked) => {
                            setListing(variant.id, selected.id, { available: checked });
                          }}
                        />
                      ) : null}
                    </GridCell>
                    <td className={`${CELL} pr-4 text-right`}>
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t(v.grid.rowMenu, { name: variant.display_name })}
                          >
                            <MoreHorizontal aria-hidden="true" className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onSelect={() => {
                              setExpanded((previous) => {
                                const next = new Set(previous);
                                if (!next.delete(variant.id)) next.add(variant.id);
                                return next;
                              });
                            }}
                          >
                            {t(open ? v.grid.hideDetails : v.grid.editDetails)}
                          </DropdownMenuItem>
                          {canWrite ? (
                            <>
                              <DropdownMenuItem
                                disabled={variant.is_default || setDefault.isPending}
                                onSelect={() => {
                                  setDefault.mutate(variant.id);
                                }}
                              >
                                {t(v.grid.setDefault, { name: variant.display_name })}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={index === 0 || reorder.isPending}
                                onSelect={() => {
                                  move(index, -1);
                                }}
                              >
                                {t(v.grid.moveUp, { name: variant.display_name })}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                disabled={index === variants.length - 1 || reorder.isPending}
                                onSelect={() => {
                                  move(index, 1);
                                }}
                              >
                                {t(v.grid.moveDown, { name: variant.display_name })}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                destructive
                                disabled={variants.length <= 1}
                                onSelect={() => {
                                  setDeleting(variant);
                                }}
                              >
                                {t(v.grid.deleteTitle, { name: variant.display_name })}
                              </DropdownMenuItem>
                              {variants.length <= 1 ? (
                                <p className="text-muted-fg max-w-56 px-2 py-1 text-xs">
                                  {t(v.grid.lastVariant)}
                                </p>
                              ) : null}
                            </>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                  {open ? (
                    <tr>
                      <td className={CELL} colSpan={columns}>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {(['name', 'gtin'] as const).map((cell) => (
                            <label key={cell} className="flex flex-col gap-1 text-xs font-medium">
                              {t(v.grid[cell])}
                              {textInput(variant, cell, t(v.grid[cell]))}
                              {textWas(variant, cell) === undefined ? null : (
                                <WasValue value={textWas(variant, cell) || '—'} />
                              )}
                            </label>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-muted-fg text-xs">
        {selected
          ? t(v.grid.footer, {
              count: product.variants_count,
              purchasable,
              channel: selected.name,
            })
          : t(v.grid.footerNoChannel, { count: product.variants_count })}
      </p>
      {badChannels
        .filter((item) => item.id !== selectedId)
        .map((item) => (
          <p key={item.id} role="alert" className="text-bad-fg text-xs">
            {t(v.grid.checkChannel, { channel: item.name })}
          </p>
        ))}
      {summary ? (
        <p role="status" className="text-sm">
          {summary}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="text-bad-fg text-sm">
          {failure instanceof ApiRequestError ? failure.message : t(v.grid.failed)}
        </p>
      ) : null}
      {count > 0 ? (
        <div className="flex items-center gap-3">
          <StatusBadge tone="warn">{t(v.grid.cellsChanged, { count })}</StatusBadge>
          <Button
            type="button"
            variant="primary"
            disabled={save.isPending || blocked}
            onClick={() => {
              setSummary('');
              save.mutate();
            }}
          >
            {save.isPending ? t(v.grid.saving) : t(v.grid.saveChanges)}
          </Button>
          <Button
            type="button"
            disabled={save.isPending}
            onClick={() => {
              setDrafts({});
              setErrors({});
            }}
          >
            {t(v.grid.discard)}
          </Button>
        </div>
      ) : null}
      {canWrite || stock ? (
        <div className="border-border -mx-4 -mb-4 flex flex-wrap gap-2 border-t px-4 py-2.5">
          {canWrite ? (
            <Button
              size="sm"
              onClick={() => {
                setGenerating(true);
              }}
            >
              {t(v.grid.generate)}
            </Button>
          ) : null}
          {stock ? (
            <Button
              size="sm"
              className="ml-auto"
              onClick={() => {
                onOpen(`${base}/inventory`);
              }}
            >
              {t(v.grid.adjustStock)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {generating ? (
        <GeneratorDialog
          client={client}
          product={product}
          channels={listed}
          onClose={() => {
            setGenerating(false);
          }}
          onGenerated={onChanged}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t(v.grid.deleteTitle, { name: deleting?.display_name ?? '' })}
        body={t(v.grid.deleteBody)}
        confirmLabel={t(v.grid.delete)}
        destructive
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id);
        }}
      />
    </Card>
  );
}
