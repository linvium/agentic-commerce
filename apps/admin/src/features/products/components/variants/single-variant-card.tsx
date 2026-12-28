import { Boxes } from 'lucide-react';
import { useState } from 'react';
import { get, useController, useFormContext, useWatch } from 'react-hook-form';
import { useReadOnly } from '../../../../shared/access';
import { Card } from '../../../../shared/form';
import { useT } from '../../../../shared/i18n';
import { Button, Input, Switch, cn } from '../../../../shared/ui';
import type { ProductStock } from '../../hooks/use-product-stock';
import { editorMessages as m } from '../../lib/editor-messages';
import { checkGtin } from '../../lib/gtin';
import { productMessages } from '../../lib/messages';
import { marginPercent, priceWarnings } from '../../lib/money';
import type { ListingValue } from '../../lib/product-form';
import { WEIGHT_UNITS } from '../../lib/units';
import type { PriceRow } from '../../lib/variant-form';
import { variantMessages as v } from '../../lib/variant-messages';
import { StockFigure } from '../detail/variants-table';
import { CheckboxField, SelectField, TextField } from '../editor/fields';
import { CELL, ChannelSwitch, GridCell, GridHead, TABLE, type GridChannel } from './grid-parts';

type SingleVariantCardProps = {
  /** Every channel of the store; the switch offers the ones the product is listed in. */
  channels: readonly GridChannel[];
  canReadCost: boolean;
  /** The price follows the items of the bundle (F11 BR-F11-20). */
  managed: boolean;
  /** The name of the one variant, and its id once it exists. */
  variant: { id: string; name: string };
  /** A saved product: changed cells show their old value. */
  saved: boolean;
  stock: ProductStock | null;
  onChangeType?: (() => void) | undefined;
};

/** An input bound to a form path, with the old value when it changed. */
function InputCell({
  name,
  label,
  disabled,
  saved,
  numeric = false,
  warning,
}: {
  name: string;
  label: string;
  disabled: boolean;
  saved: boolean;
  numeric?: boolean;
  warning?: string | undefined;
}) {
  const { control } = useFormContext();
  const { field, fieldState, formState } = useController({ name, control });
  const value = typeof field.value === 'string' ? field.value : '';
  const before: unknown = get(formState.defaultValues, name);
  const old = typeof before === 'string' ? before : '';
  return (
    <GridCell was={saved && value !== old ? old : undefined}>
      <Input
        {...field}
        value={value}
        aria-label={label}
        aria-invalid={fieldState.error ? true : undefined}
        inputMode={numeric ? 'decimal' : undefined}
        disabled={disabled}
        className={cn('num', numeric && 'w-24 text-right')}
      />
      {fieldState.error?.message ? (
        <span role="alert" className="text-bad-fg block text-xs">
          {fieldState.error.message}
        </span>
      ) : null}
      {warning ? (
        <span role="status" className="text-warn-fg block text-xs">
          {warning}
        </span>
      ) : null}
    </GridCell>
  );
}

/**
 * The Variants section of a product without variants: the grid with one row, saved with the
 * product. What does not fit a row is under the table (§12.3.4).
 */
export function SingleVariantCard({
  channels,
  canReadCost,
  managed,
  variant,
  saved,
  stock,
  onChangeType,
}: SingleVariantCardProps) {
  const t = useT();
  const readOnly = useReadOnly();
  const { control } = useFormContext();
  const listings = useWatch({ control, name: 'channel_listings' }) as ListingValue[];
  const listed = channels.filter((channel) => listings.some((item) => item.channel === channel.id));
  const [channel, setChannel] = useState('');
  const selected = listed.find((item) => item.id === channel) ?? listed[0];
  const { field, formState } = useController({ name: 'variant.prices', control });
  const rows = (useWatch({ control, name: 'variant.prices' }) as PriceRow[] | undefined) ?? [];
  const index = rows.findIndex((row) => row.channel === selected?.id);
  const row = rows[index];
  const gtin = useWatch({ control, name: 'variant.gtin' }) as string;
  const check = checkGtin(gtin);

  const channelLabel = selected
    ? t(productMessages.channelLabel, { name: selected.name, code: selected.code })
    : '';
  const cellLabel = (column: string) => `${column}: ${channelLabel}`;
  const warnings = row ? priceWarnings(row) : undefined;
  const margin = row ? marginPercent(row.price, row.cost) : null;
  const missing = new Set(
    listed
      .filter((item) => !rows.find((price) => price.channel === item.id)?.price)
      .map((item) => item.id),
  );
  // An error in a channel that is not shown must not stay hidden.
  const errors: unknown = get(formState.errors, 'variant.prices');
  const failing = listed.find((item) => {
    const at = rows.findIndex((price) => price.channel === item.id);
    return item.id !== selected?.id && at >= 0 && Array.isArray(errors) && errors[at] !== undefined;
  });
  const before: unknown = get(formState.defaultValues, 'variant.prices');
  const wasForSale = Array.isArray(before)
    ? (before as PriceRow[]).find((item) => item.channel === row?.channel)
    : undefined;
  const columns = canReadCost ? 3 : 2;

  return (
    <Card
      id="variants"
      section={{ hue: 'items', icon: Boxes }}
      title={t(v.title)}
      count={1}
      control={control}
      fields={['variant']}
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
      {managed ? <p className="text-muted-fg text-xs">{t(m.pricingExtra.managed)}</p> : null}
      <div className="-mx-4 -mt-4 overflow-x-auto">
        <table className={TABLE}>
          <caption className="sr-only">{t(v.grid.label)}</caption>
          <GridHead canReadCost={canReadCost} withStock={stock !== null} />
          <tbody>
            <tr className="align-top">
              <th scope="row" className={`${CELL} font-medium`}>
                {variant.name || t(v.grid.defaultVariant)}
              </th>
              <InputCell
                name="variant.sku"
                label={t(m.variant.sku)}
                disabled={readOnly}
                saved={saved}
              />
              {!selected ? (
                <td className={`${CELL} text-muted-fg`} colSpan={columns}>
                  {t(m.pricing.addToChannel)}
                </td>
              ) : !row ? (
                <td className={CELL} colSpan={columns}>
                  <Button
                    disabled={readOnly}
                    onClick={() => {
                      field.onChange([
                        ...rows,
                        {
                          channel: selected.id,
                          currency: selected.currency,
                          price: '',
                          compare_at: '',
                          cost: '',
                          is_available_for_purchase: true,
                        } satisfies PriceRow,
                      ]);
                    }}
                  >
                    {t(m.pricingExtra.setPrice, { channel: channelLabel })}
                  </Button>
                </td>
              ) : (
                // Keyed by channel: each cell binds to the row of the chosen one.
                <>
                  <InputCell
                    key={`price-${row.channel}`}
                    name={`variant.prices.${String(index)}.price`}
                    label={cellLabel(t(v.grid.price))}
                    disabled={readOnly || managed}
                    saved={saved}
                    numeric
                    warning={warnings?.belowCost ? t(v.grid.belowCost) : undefined}
                  />
                  <InputCell
                    key={`compare-${row.channel}`}
                    name={`variant.prices.${String(index)}.compare_at`}
                    label={cellLabel(t(v.grid.compareAt))}
                    disabled={readOnly || managed}
                    saved={saved}
                    numeric
                    warning={warnings?.compareLow ? t(v.grid.compareLow) : undefined}
                  />
                  {canReadCost ? (
                    <InputCell
                      key={`cost-${row.channel}`}
                      name={`variant.prices.${String(index)}.cost`}
                      label={cellLabel(t(v.grid.cost))}
                      disabled={readOnly}
                      saved={saved}
                      numeric
                    />
                  ) : null}
                </>
              )}
              {stock ? (
                <td className={`${CELL} text-right`}>
                  <StockFigure stock={stock.byVariant.get(variant.id)} />
                </td>
              ) : null}
              <GridCell
                was={
                  saved &&
                  row &&
                  wasForSale &&
                  wasForSale.is_available_for_purchase !== row.is_available_for_purchase
                    ? t(wasForSale.is_available_for_purchase ? v.grid.yes : v.grid.no)
                    : undefined
                }
              >
                {row ? (
                  <Switch
                    aria-label={cellLabel(t(v.grid.forSale))}
                    checked={row.is_available_for_purchase}
                    disabled={readOnly}
                    onCheckedChange={(checked) => {
                      field.onChange(
                        rows.map((item, at) =>
                          at === index ? { ...item, is_available_for_purchase: checked } : item,
                        ),
                      );
                    }}
                  />
                ) : null}
              </GridCell>
            </tr>
          </tbody>
        </table>
      </div>
      {failing ? (
        <p role="alert" className="text-bad-fg text-xs">
          {t(v.grid.checkChannel, { channel: failing.name })}
        </p>
      ) : null}
      {canReadCost && row ? (
        <p className="text-muted-fg num flex gap-1 text-xs">
          <span>{t(m.pricing.margin)}</span>
          <span>
            {margin === null ? t(m.pricingExtra.noMargin) : t(m.pricingExtra.margin, { margin })}
          </span>
        </p>
      ) : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <TextField
          name="variant.gtin"
          label={t(m.variant.gtin)}
          mono
          inputMode="numeric"
          hint={
            check === null
              ? undefined
              : check.valid
                ? t(m.variant.gtinValid)
                : t(m.variant.gtinInvalid, { expected: check.expected })
          }
        />
        <TextField name="variant.weight_value" label={t(m.variant.weight)} inputMode="decimal" />
        <SelectField
          name="variant.weight_unit"
          label={t(m.variant.weightUnit)}
          options={WEIGHT_UNITS.map((unit) => ({ value: unit, label: unit }))}
        />
      </div>
      <CheckboxField name="variant.track_inventory" label={t(m.variant.trackInventory)} />
      {onChangeType ? (
        <div className="border-border -mx-4 -mb-4 border-t px-4 py-2.5">
          <Button size="sm" onClick={onChangeType}>
            {t(m.pickers.changeType)}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
