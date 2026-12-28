import { operationQueryOptions, type ApiClientOptions } from '@commerce/api-client';
import {
  attributeValueList,
  productGet,
  productTypeGet,
  productTypeList,
  stockList,
  variantGet,
} from '@commerce/contracts';
import { queryOptions } from '@tanstack/react-query';

const withEnvironment = (client: ApiClientOptions, environmentId: string) => ({
  ...client,
  environmentId,
});

export function productQuery(client: ApiClientOptions, environmentId: string, id: string) {
  return queryOptions(
    operationQueryOptions(withEnvironment(client, environmentId), productGet, { id }),
  );
}

export function variantQuery(client: ApiClientOptions, environmentId: string, id: string) {
  return queryOptions(
    operationQueryOptions(withEnvironment(client, environmentId), variantGet, { id }),
  );
}

export function productTypeQuery(client: ApiClientOptions, environmentId: string, id: string) {
  return queryOptions(
    operationQueryOptions(withEnvironment(client, environmentId), productTypeGet, { id }),
  );
}

export function productTypesQuery(client: ApiClientOptions, environmentId: string, search: string) {
  return queryOptions(
    operationQueryOptions(withEnvironment(client, environmentId), productTypeList, {
      first: 50,
      ...(search === '' ? {} : { search }),
    }),
  );
}

export function attributeValuesQuery(
  client: ApiClientOptions,
  environmentId: string,
  attribute: string,
) {
  return queryOptions(
    operationQueryOptions(withEnvironment(client, environmentId), attributeValueList, {
      attribute,
      first: 100,
    }),
  );
}

/** The stock rows of a product: one per variant and warehouse (F10.3). */
export function productStockQuery(client: ApiClientOptions, environmentId: string, id: string) {
  return queryOptions(
    operationQueryOptions(withEnvironment(client, environmentId), stockList, {
      first: 100,
      filter: { product_id: { eq: id } },
    }),
  );
}
