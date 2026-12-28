import type { ApiClientOptions } from '@commerce/api-client';
import type { Product } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { productStockQuery } from '../api/queries';

export type VariantStock = { available: number; low: boolean };

export type ProductStock = {
  total: number;
  out: number;
  low: number;
  warehouses: number;
  /** Only variants that track inventory. */
  byVariant: ReadonlyMap<string, VariantStock>;
};

/**
 * The real stock of a product, summed over its warehouses. `stock` is null when it cannot be
 * shown: no permission, nothing tracked, a failed request, or more rows than one page holds (a
 * partial sum would be wrong).
 */
export function useProductStock(
  client: ApiClientOptions,
  environmentId: string,
  product: Product,
  canRead: boolean,
): { stock: ProductStock | null; pending: boolean } {
  const tracked = product.variants.filter((variant) => variant.track_inventory);
  const enabled = canRead && product.id !== '' && tracked.length > 0;
  const query = useQuery({
    ...productStockQuery(client, environmentId, product.id),
    enabled,
    retry: false,
  });
  if (!enabled) return { stock: null, pending: false };
  if (!query.data) return { stock: null, pending: query.isPending };
  if (query.data.page_info.has_next_page) return { stock: null, pending: false };
  const rows = query.data.items;
  const byVariant = new Map(
    tracked.map((variant) => {
      const own = rows.filter((row) => row.variant.id === variant.id);
      return [
        variant.id,
        {
          available: own.reduce((sum, row) => sum + row.quantity_available, 0),
          low: own.some((row) => row.low_stock_alert_state === 'alerted'),
        },
      ] as const;
    }),
  );
  const list = [...byVariant.values()];
  return {
    stock: {
      total: list.reduce((sum, item) => sum + item.available, 0),
      out: list.filter((item) => item.available <= 0).length,
      low: list.filter((item) => item.available > 0 && item.low).length,
      warehouses: new Set(rows.map((row) => row.warehouse.id)).size,
      byVariant,
    },
    pending: false,
  };
}
