import type { ReactNode } from 'react';
import { WasValue, CHANGED_TINT } from '../../../../shared/edit';
import { useT } from '../../../../shared/i18n';
import { Tabs, TabsList, TabsTrigger, cn } from '../../../../shared/ui';
import { variantMessages as v } from '../../lib/variant-messages';

export type GridChannel = { id: string; name: string; code: string; currency: string };

/** One segment per channel; prices in the grid are those of the chosen one. */
export function ChannelSwitch({
  channels,
  value,
  onChange,
  missing,
}: {
  channels: readonly GridChannel[];
  value: string;
  onChange: (channel: string) => void;
  /** Channels where a variant has no price (an amber dot). */
  missing: ReadonlySet<string>;
}) {
  const t = useT();
  return (
    <Tabs value={value} onValueChange={onChange}>
      <TabsList aria-label={t(v.grid.channelSwitch)}>
        {channels.map((channel) => (
          <TabsTrigger key={channel.id} value={channel.id}>
            {t(v.grid.channelTab, { name: channel.name, currency: channel.currency })}
            {missing.has(channel.id) ? (
              <span
                role="img"
                aria-label={t(v.grid.missingPrice)}
                className="bg-warn-dot size-1.5 rounded-full"
              />
            ) : null}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

export const HEAD = 'text-muted-fg border-border border-b px-2 py-2 text-xs font-medium first:pl-4';
export const CELL = 'border-border border-b px-2 py-2 first:pl-4';
export const TABLE = 'w-full min-w-[46rem] border-separate border-spacing-0 text-left text-sm';

export function GridHead({
  canReadCost,
  withStock,
  withActions = false,
}: {
  canReadCost: boolean;
  withStock: boolean;
  withActions?: boolean;
}) {
  const t = useT();
  return (
    <thead>
      <tr>
        <th scope="col" className={HEAD}>
          {t(v.grid.variant)}
        </th>
        <th scope="col" className={HEAD}>
          {t(v.grid.sku)}
        </th>
        <th scope="col" className={cn(HEAD, 'text-right')}>
          {t(v.grid.price)}
        </th>
        <th scope="col" className={cn(HEAD, 'text-right')}>
          {t(v.grid.compareAt)}
        </th>
        {canReadCost ? (
          <th scope="col" className={cn(HEAD, 'text-right')}>
            {t(v.grid.cost)}
          </th>
        ) : null}
        {withStock ? (
          <th scope="col" className={cn(HEAD, 'text-right')}>
            {t(v.grid.stock)}
          </th>
        ) : null}
        <th scope="col" className={HEAD}>
          {t(v.grid.forSale)}
        </th>
        {withActions ? (
          <th scope="col" className={HEAD}>
            <span className="sr-only">{t(v.grid.options)}</span>
          </th>
        ) : null}
      </tr>
    </thead>
  );
}

/** A grid cell: tinted and with the old value under it when what it holds changed. */
export function GridCell({
  was,
  className,
  children,
}: {
  /** The saved value of a changed cell. */
  was?: string | undefined;
  className?: string;
  children: ReactNode;
}) {
  return (
    <td className={cn(CELL, className, was !== undefined && CHANGED_TINT)}>
      {children}
      {was === undefined ? null : <WasValue value={was === '' ? '—' : was} className="block" />}
    </td>
  );
}
