import type { ApiClientOptions } from '@commerce/api-client';
import type { Product } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { brandQuery } from '../../brands';
import { categoryQuery } from '../../categories';
import { can } from '../../dashboard';
import { taxClassesQuery } from '../../taxes';

export type Named =
  | { state: 'none' }
  | { state: 'loading' }
  /** No permission, or the record is gone: the ID is never shown instead. */
  | { state: 'unavailable' }
  | { state: 'named'; name: string };

function named(id: string | null, enabled: boolean, name: string | undefined, pending: boolean) {
  if (id === null) return { state: 'none' } as const;
  if (name !== undefined) return { state: 'named', name } as const;
  return enabled && pending ? ({ state: 'loading' } as const) : ({ state: 'unavailable' } as const);
}

/** The category (with its path), brand and tax class of a product by name. */
export function useOrganizationNames(
  client: ApiClientOptions,
  environmentId: string,
  product: Product,
  permissions: readonly string[],
): { category: Named; brand: Named; taxClass: Named } {
  const categoryId = product.primary_category;
  const brandId = product.brand;
  const taxId = product.tax_class;
  const readCategory = categoryId !== null && can(permissions, 'categories:read');
  const readBrand = brandId !== null && can(permissions, 'brands:read');
  const readTax = taxId !== null && can(permissions, 'taxes:read');
  const category = useQuery({
    ...categoryQuery(client, environmentId, categoryId ?? ''),
    enabled: readCategory,
    retry: false,
  });
  const brand = useQuery({
    ...brandQuery(client, environmentId, brandId ?? ''),
    enabled: readBrand,
    retry: false,
  });
  const taxes = useQuery({
    ...taxClassesQuery(client, environmentId),
    enabled: readTax,
    retry: false,
  });
  const path = category.data
    ? [...category.data.ancestors.map((item) => item.name), category.data.name].join(' › ')
    : undefined;
  return {
    category: named(categoryId, readCategory, path, category.isPending),
    brand: named(brandId, readBrand, brand.data?.name, brand.isPending),
    taxClass: named(
      taxId,
      readTax,
      taxes.data?.items.find((item) => item.id === taxId)?.name,
      taxes.isPending,
    ),
  };
}
