# F24 addendum — ERP push sync (one endpoint, one profile per ERP)

> Status: Draft v1, 2026-12-27. Companion of `F24-integrations.md`; slices F24.19–F24.26 (F24 §16).
> Normative references: `01-conventions.md`, `03-cross-module-contracts.md` C-27 (`invoke`), F04 §5.1 and §6.1 (API keys), F07, F08, F10 §8.15, F12 §9, F18 §9, F24 §5.2 (connections).
> First user: the merchant's ERP **Pantheon** (Bosnia and Herzegovina, BAM, VAT 17 %).

---

## 1. Summary

### 1.1 Purpose

Some ERPs cannot be reached from the internet. They call us: they push articles, prices and stock, they read new orders, and they push order confirmations and statuses. This addendum specifies **one small module** for that, `erp-sync`.

- Every ERP calls the **same three endpoints**.
- The **API key** of the caller decides which ERP **profile** handles the request. Nothing in the URL or the body names the ERP.
- A profile only translates: the ERP's own JSON (field names, envelope) to **canonical records** and back. Everything after that is shared code that calls the existing operations of F07, F08, F10, F12 and F18.
- Adding another ERP later = adding one profile folder. No new endpoint, table or core change.

It does not replace the F24 sync engine (F24.6, we call the ERP on a schedule). It is the opposite direction and does not depend on F24.5–F24.7.

### 1.2 In scope

Push of categories, products, base prices, customer-group prices, stock, order acknowledgements and order statuses; pull of new orders; binding of an API key to a connection; a run log; the `pantheon` profile; a one-off import command; a guide in Serbian for the ERP developer.

### 1.3 Out of scope (v1)

- Images, long descriptions, SEO, promotions (maintained in the dashboard).
- Grouping several ERP articles into one product with variants. v1 creates **one product with one variant per article**.
- Deleting anything because it is missing from a push. A push only upserts.
- Customers import. Customers are created by the shop; the ERP reads them inside orders.
- Dashboard screens (slice F24.26, later). v1 is operated through operations and the existing connection form.

---

## 2. Decisions (do not reopen while building)

| # | Decision | Reason |
|---|---|---|
| D1 | Operations live in the registry like every other operation. No hand-written route. | Repository hard rule. |
| D2 | Routing is by credential: API key → `erp_sync_binding` → connection → `definition_key` → profile. | The ERP side stays simple; one URL for everybody. |
| D3 | Push and pull bodies are **opaque objects** in the operation contract (`z.record(z.string(), z.unknown())`). The profile validates them with its own Zod schemas. | Shapes differ per ERP. |
| D4 | The response of a push is the same English shape for every profile (§7.1). Only the request and the order export are profile-shaped. | One code path, one thing to document. |
| D5 | The module never reads or writes another module's tables. It calls their operation handlers with `invoke` (`apps/api/src/gateway/invoke.ts`). | Repository hard rule; all rules, events and audit entries of the owner apply. |
| D6 | Each record is applied in its own savepoint. A bad record is reported and the rest of the request goes on. | The ERP asked that one unknown article must not stop everything. |
| D7 | Settings of a connection live in `integration_connection.settings.erp_sync` (§5.3); stock settings stay in `settings.inventory` (F10 §8.15). | Same pattern as F10.14. |
| D8 | Real merchant data (the ERP's export files, real prices, discounts) is **never** committed. Tests use invented fixtures. | The merchant marked prices as confidential. |

---

## 3. Concepts

| Term | Meaning |
|---|---|
| **Profile** | Code for one ERP: parses its push bodies into canonical records and renders canonical orders into its JSON. Key = the connection's `definition_key` (`pantheon`). |
| **Binding** | Row that says "this API key speaks for this connection". |
| **Dataset** | What a push contains: `categories`, `products`, `prices`, `group_prices`, `stock`, `order_acks`, `order_statuses`. A profile maps its own dataset names to these. |
| **Canonical record** | The ERP-neutral, English, Zod-validated form of one pushed record (§6). |
| **Applier** | Shared code that applies canonical records of one dataset through operations of the owning module. |
| **Run** | One push or pull request, with counts, stored in `erp_sync_run`. |

---

## 4. Request flow

```
POST /admin/api/erp-sync/push        Authorization: Bearer rk_live_…
  gateway: authenticate key, check permission erp_sync:push, open the environment scope
  handler:
    1. binding = erp_sync_binding by principal.actor.id (actor.type must be 'api_key')   else ERP_SYNC_NOT_BOUND
    2. connection = binding.connection ; must be active                                  else ERP_SYNC_CONNECTION_INACTIVE
    3. profile = profiles.get(connection.definition_key)                                 else ERP_SYNC_PROFILE_UNKNOWN
    4. batch = profile.parsePush(body)   → { dataset, asOf, records: Parsed[] }          envelope invalid → 422 INVALID
       Parsed = { index, key, ok: true, record } | { index, key, ok: false, code, field }
    5. results = appliers[batch.dataset](batch, connection.settings, context)            one savepoint per record
    6. write erp_sync_run ; emit erp_sync.push_completed ; return the summary (§7.1)

GET /admin/api/erp-sync/orders?limit=50
    1–3 as above (permission erp_sync:read)
    4. orders = exportable orders without external_reference, oldest first (§8.6)
    5. return profile.renderOrders(canonicalOrders, settings)
```

`principal.actor` is `{ type: 'api_key', id }` for API keys (`apps/api/src/api-keys/authenticator.ts`). A dashboard session or personal token has no binding and gets `ERP_SYNC_NOT_BOUND`.

---

## 5. Data model

Both tables are environment tables (E): `environmentId()`, `standardColumns()`, `tenantIsolation()` from `@commerce/db`. File: `packages/db/src/schema/erp-sync.ts`.

### 5.1 `erp_sync_binding` (E, prefix `esb`)

| Column | Type | Null | Constraints | Description |
|---|---|---|---|---|
| `id` | uuid | N | PK, uuidv7 | |
| `environment_id` | uuid | N | FK environment | |
| `connection_id` | uuid | N | FK → `integration_connection.id` ON DELETE CASCADE | The ERP connection |
| `api_key_id` | uuid | N | FK → `api_key.id` ON DELETE CASCADE; UNIQUE `(environment_id, api_key_id)` | The key that speaks for it |
| `note` | text | Y | ≤ 200 | Free label |

Index `(environment_id, connection_id)`. A connection may have several bindings (needed while a key is rotated: bind the new key during the overlap).

Rules:
- **BR-ES-01** The connection's definition must have category `erp`, else `INVALID` (`field: connection_id`).
- **BR-ES-02** The key must be an environment key of kind `restricted` or `secret` in the same environment, else `INVALID` (`field: api_key_id`). Publishable keys are refused.
- **BR-ES-03** A key is bound to at most one connection (`UNIQUE`); a second binding is `CONFLICT`.

### 5.2 `erp_sync_run` (E, prefix `esr`)

| Column | Type | Null | Description |
|---|---|---|---|
| `id` | uuid | N | PK |
| `environment_id` | uuid | N | |
| `connection_id` | uuid | N | FK → `integration_connection.id` ON DELETE CASCADE |
| `profile` | text | N | e.g. `pantheon` |
| `direction` | enum(`push`\|`pull`) | N | |
| `dataset` | text | N | canonical dataset name; `orders` for a pull |
| `as_of` | timestamptz | Y | snapshot time the ERP sent |
| `received` | integer | N | records in the request (orders returned, for a pull) |
| `applied` | integer | N | records that changed something |
| `unchanged` | integer | N | valid records that changed nothing |
| `rejected` | integer | N | records refused |
| `rejected_sample` | jsonb | N | first 100 `{index, key, code, field?}`; default `[]` |
| `duration_ms` | integer | N | |
| `request_id` | text | N | `context.requestId` |

Index `(environment_id, connection_id, created_at desc)`. Rows older than 90 days may be purged (not part of v1).

A pull that returns no orders writes **no** run row (it happens every two minutes).

### 5.3 Connection settings `settings.erp_sync`

Declared in the definition's `settings_schema` (so the existing connection form edits them) and parsed with a Zod schema in `erp-sync/settings.ts`. References are an id or `ext:<external_reference>`; `channel` is an id or a slug (channels have no external reference), and a tax class may also be its code.

| Key | Type | Required | Meaning |
|---|---|---|---|
| `channel` | reference | yes | Channel whose listings and prices the ERP masters |
| `warehouse` | reference | yes | Warehouse that receives the stock |
| `product_type` | reference | yes | Product type of products the ERP creates (a type without variant attributes) |
| `tax_classes` | object `{ "<percent>": reference }` | no | VAT percent → tax class, e.g. `{ "17": "ext:PDV17" }` |
| `groups` | array of `{ code, customer_group, price_list }` | no | ERP customer-group code → our customer group and price list |
| `payment_codes` | object `{ "<our payment method key>": "<ERP code>" }` | no | e.g. `{ "cash_on_delivery": "POVZ", "bank_transfer": "PRED" }` |
| `shipping_item_code` | string | no | ERP article code of the shipping line; default `TRO_POSTARINA` |
| `product_update_fields` | array of `name`\|`category`\|`barcode`\|`weight`\|`tax_class`\|`active` | no | Fields the ERP may overwrite on an existing product; default all six |
| `stock_quantity_meaning` | `on_hand` \| `available` | no | Default `on_hand`. `available` is slice F24.25 (§8.5) |
| `order_export` | `placed` \| `paid` | no | Default `placed` (§8.6) |

A required setting that is missing or does not resolve fails the affected push with `ERP_SYNC_SETTINGS_INCOMPLETE` (422, `details.setting`). The `settings_schema` itself marks nothing as required, so the connection becomes active at once and each dataset asks for what it needs; it also declares `settings.inventory`, because the framework refuses undeclared keys.

### 5.4 Definition

Add to `apps/api/src/integrations/definitions/operations.json` a definition `pantheon`: name "Pantheon (ERP)", vendor "Datalab", category `erp`, `provider_type: builtin`, regions `["BA"]` (use the value the catalog already uses for Bosnia and Herzegovina; never "RS"), capabilities `products.import`, `prices.import`, `stock_levels.import`, `orders.export`, `order_status.import`, `auth_type: none`, empty `credentials_schema`, `settings_schema` per §5.3, `allow_multiple_connections: false`, `release_stage: beta`. We never call the ERP, but the connect flow of F24 §8.2 activates a connection only after `test_connection`, so a minimal adapter (`erp-sync/adapter.ts`) answers it and `health_check` without reaching anything.

---

## 6. Canonical records

File `apps/api/src/erp-sync/canonical.ts`, Zod schemas. Money amounts are decimal strings; quantities are integers.

| Record | Fields |
|---|---|
| `CategoryRecord` | `code`, `name`, `parent_code` (null for a top category) |
| `ProductRecord` | `sku`, `name`, `active`, `barcodes[]`, `unit?`, `category_code?`, `subcategory_code?`, `tax_percent?`, `weight_net_kg?`, `weight_gross_kg?`, `description?`, `legacy?: Record<string, string \| number>` |
| `PriceRecord` | `sku`, `net?`, `gross?` (at least one) |
| `GroupPriceRecord` | `group_code`, `sku`, `net?`, `gross?` (at least one) |
| `StockRecord` | `sku`, `quantity` |
| `OrderAckRecord` | `order_number`, `erp_number` |
| `OrderStatusRecord` | `order_ref` (our number or the ERP number), `status`: `cancelled` \| `shipped`, `tracking_number?`, `carrier?`, `note?` |
| `OrderExport` (out) | `number`, `id`, `placed_at`, `status`, `currency`, `payment_method_key`, `paid`, `customer { id, is_company, first_name, last_name, company, email, phone, vat_id, group_ids[] }`, `shipping_address`, `billing_address`, `customer_note`, `lines[{ position, sku, name, quantity, unit_base_net, unit_net, discount_percent, tax_percent, total_gross }]`, `shipping { net, gross }`, `total_gross` |

Profile interface (`profiles/profile.ts`):

```ts
export type ErpProfile = {
  key: string;                                   // = integration definition key
  parsePush(body: Record<string, unknown>): PushBatch;      // throws ApiError INVALID for a bad envelope
  renderOrders(orders: OrderExport[], meta: { hasMore: boolean; now: Date }, settings: ErpSyncSettings): Record<string, unknown>;
  describe(): { datasets: string[]; maxRecords: Record<string, number> };   // for erp_sync.info
};
```

`profiles/registry.ts` holds a `Map<string, ErpProfile>`; the module registers `pantheon` at start. An unknown key is `ERP_SYNC_PROFILE_UNKNOWN`.

---

## 7. API

Admin surface, environment host. File `packages/contracts/src/operations/erp-sync.ts`; import it in `operations/index.ts`.

| Operation | HTTP | Input | Output | Permission | Notes |
|---|---|---|---|---|---|
| `erp_sync.push` | `POST /erp-sync/push` | opaque object | §7.1 | `erp_sync:push` | `kind: action`, `mcp.exclude: true`, `cost: { base: 50 }` |
| `erp_sync.pull_orders` | `GET /erp-sync/orders` | `limit` (1–200, default 50) | opaque object | `erp_sync:read` | `kind: read_action`, `mcp.exclude: true` |
| `erp_sync.info` | `GET /erp-sync/info` | — | `{ connection_id, connection_name, profile, datasets[], max_records{}, server_time }` | `erp_sync:read` | For a first connectivity test |
| `erp_sync_binding.list` | default | `connection_id?` | `Binding[]` | `erp_sync:manage` | |
| `erp_sync_binding.create` | default | `connection_id`, `api_key_id`, `note?` | `Binding` | `erp_sync:manage` | Audit entry |
| `erp_sync_binding.delete` | default | `id` | `{}` | `erp_sync:manage` | Audit entry |
| `erp_sync_run.list` | default | list input; filter `connection_id`, `dataset`, `direction`, `created_at`; `has_rejected?` | `Run[]` | `erp_sync:manage` | Newest first |
| `erp_sync_run.get` | default | `id` | `Run` with `rejected_sample` | `erp_sync:manage` | |

Permissions `erp_sync:push`, `erp_sync:read`, `erp_sync:manage` are new: add them the way `inventory:sync` was added (`scripts/generate-permission-catalog.mjs` and its source, F02 §11.2.3, plus a migration that inserts them), grantable to restricted keys. `erp_sync:push` and `erp_sync:read` are for keys only (`is_grantable_to_users = false`); Store admin and Developer get `erp_sync:manage`. The ERP's key gets `erp_sync:push` and `erp_sync:read` only. Because the appliers call handlers through `invoke`, the key needs no catalog, price, stock or order permission. Where an owner's handler itself checks a permission for a write the ERP masters (§8.3), the applier adds that one permission to the context of that call.

### 7.1 Push response (all profiles)

HTTP 200 whenever the envelope was valid, also when records were rejected.

```json
{
  "run_id": "esr_…",
  "dataset": "stock",
  "received": 1871,
  "applied": 412,
  "unchanged": 1457,
  "rejected": 2,
  "results": [
    { "index": 17, "key": "32021", "status": "rejected", "code": "UNKNOWN_SKU" },
    { "index": 40, "key": "30001", "status": "warning", "code": "NEGATIVE_QUANTITY_CLAMPED" }
  ]
}
```

`results` lists only records with status `rejected` or `warning` (first 1 000). `key` is the record's natural key as the ERP sent it (`#<index>` when the record has none). A `warning` record was not refused; a record with several warnings has one entry per warning. The counts are of canonical records (one `kategorije` record is several).

### 7.2 Errors

File `packages/contracts/src/erp-sync-errors.ts`, messages as F26 keys (no string literals).

| Code | HTTP | When |
|---|---|---|
| `ERP_SYNC_NOT_BOUND` | 403 | The credential is not an API key with a binding |
| `ERP_SYNC_CONNECTION_INACTIVE` | 409 | The bound connection is not active |
| `ERP_SYNC_PROFILE_UNKNOWN` | 500 | No profile for the connection's definition |
| `ERP_SYNC_SETTINGS_INCOMPLETE` | 422 | A setting the dataset needs is missing or unresolved (`details.setting`) |
| `ERP_SYNC_DATASET_UNKNOWN` | 422 | The envelope names a dataset the profile does not have |
| `ERP_SYNC_TOO_MANY_RECORDS` | 422 | More records than the dataset limit (`details.max`) |
| `INVALID` | 422 | Envelope malformed (standard) |

Record codes (in `results`): `INVALID_RECORD` (with `field`), `UNKNOWN_SKU`, `UNKNOWN_CATEGORY` (warning), `UNKNOWN_TAX_CLASS` (warning), `UNMAPPED_GROUP`, `INACTIVE_NOT_CREATED` (warning), `NEGATIVE_QUANTITY_CLAMPED` (warning), `STALE_SNAPSHOT`, `UNKNOWN_ORDER`, `ORDER_ALREADY_ACKNOWLEDGED`, `ORDER_STATE` (with the owner's code in `details`), `ORDER_LINE_WITHOUT_SKU` (an order pull), and any code the owning operation returned.

### 7.3 Limits

Body ≤ 1 MB (gateway limit). Records per push: `products` 500, `categories` 500, every other dataset 2 000. The gateway's rate limits and `Idempotency-Key` apply unchanged. Every dataset is an upsert by natural key, so repeating a push is safe without a key.

---

## 8. Appliers

Folder `apps/api/src/erp-sync/appliers/`, one file per dataset. Common loop (`appliers/run.ts`): for each parsed record open a savepoint (copy the pattern of `run` in `apps/api/src/products/bulk.ts`), call the applier's function, map a thrown `ApiError` to a rejected result, release or roll back the savepoint. Records the profile already marked invalid are reported as `INVALID_RECORD` without a savepoint.

Lookups by SKU and by `ext:` reference go through operations (`variant.list` / `product.get` with `ext:<sku>`, `category.get` with `ext:<code>`). Cache lookups in a `Map` for the duration of one request.

### 8.1 `categories`

- External reference of a top category = `code`; of a subcategory = `<parent_code>/<code>`. (In Pantheon the same subcategory code exists under several parents, e.g. `BANDAŽE`.)
- Parents first, then children (sort the batch).
- Not found → `category.create` (name, parent, external_reference). Found and name differs → `category.update`. Else unchanged.

### 8.2 `products`

Identity: product `external_reference` = `sku`; its single variant has `sku` = `sku`.

- **Not found, `active = false`** → not created, warning `INACTIVE_NOT_CREATED`.
- **Not found, `active = true`** → `product.create`: `product_type` from settings, `name`, status `draft`, one variant (`sku`, first barcode as GTIN, shipping weight: `weight_gross_kg`, else `weight_net_kg`; zero means unknown), `primary_category` (§8.2.1), tax class (§8.2.2), `description` as plain text when present, an **unpublished** listing on `settings.channel` without a price, `metadata.erp = { unit, barcodes, legacy }`.
- **Found** → `product.update` / `variant.update` with only the fields listed in `product_update_fields` that differ. `description` is never updated (the dashboard owns it). `active = false` with `active` in the list → archive the product (the F07 status that removes it from the storefront without deleting it; see `PRODUCT_STATUS_VALUES`). `active = true` never publishes.
- Nothing differs → unchanged.

A first barcode that is not a valid GTIN is left off the variant with warning `INVALID_BARCODE`; `metadata.erp.barcodes` keeps them all. `metadata.erp` is written when the product is created.

#### 8.2.1 Category
`subcategory_code` set → `ext:<category_code>/<subcategory_code>`, else `ext:<category_code>`. Not found → product is still applied without a category, warning `UNKNOWN_CATEGORY`.

#### 8.2.2 Tax class
`tax_classes[String(tax_percent)]`. Missing mapping → the product keeps the type's or store's default tax class, warning `UNKNOWN_TAX_CLASS`.

### 8.3 `prices`

Target: the variant's listing on `settings.channel`, through `variant_channel_listing.bulk_update` (batches of the operation's maximum).

Amount: read the channel (`channel.get`) and its tax configuration (`channel_tax_config.get`) once per request. If the channel's prices are entered **including** tax (`prices_entered_with_tax`) use `gross`, else `net`. If the needed one is absent compute it from the other: `gross = net × (1 + rate)`, `net = gross / (1 + rate)`. Either way the stored amount is rounded half up to the decimals of the channel's currency (a listing holds no more). `rate` is that of the product's tax class (else its product type's) in the channel's default country (`tax_rate.list`), else the country's standard rate; unknown → `TAX_RATE_UNKNOWN`. Unknown SKU → `UNKNOWN_SKU`. Same amount as stored → unchanged.

The write runs with `products:publish` added to the caller's permissions: the first price of a published product makes it purchasable, which the owner gates, and the ERP masters the prices of its channel (§10).

### 8.4 `group_prices`

`group_code` → `settings.groups[].price_list`; missing → `UNMAPPED_GROUP`. Then `price_list_entry.upsert` (≤ 500 items per call, by `sku`, `min_quantity` 1, fixed `price_amount`), grouped per price list. Amount rule as §8.3, with the price list's channel; a list without a channel is read like `settings.channel`. A price list that does not resolve is `UNMAPPED_GROUP` too.

### 8.5 `stock`

`inventory.sync_levels` with `connection_id`, `mode: 'absolute'`, items `{ sku, warehouse: settings.warehouse, quantity, as_of: batch.asOf }` in chunks of 1 000. Map its item results: `applied` → applied, `unchanged`/`duplicate` → unchanged, `skipped` → `STALE_SNAPSHOT`, `error` → its code.

- Negative quantity → send 0, warning `NEGATIVE_QUANTITY_CLAMPED`.
- `stock_quantity_meaning = on_hand` (default): the quantity is taken as physical stock; `settings.inventory.erp_handles_platform_orders` stays at its default (`true`).
- `stock_quantity_meaning = available` (**slice F24.25, do not build before OQ-1 is answered**): the ERP sends stock minus its reservations, and every web order it has acknowledged is one of those reservations. We also hold an allocation for the same order, so the order would be subtracted twice. Target on-hand = `quantity + units we have allocated, in this warehouse, to orders whose external_reference is set`, sent with `erp_handles_platform_orders = false`. F10 must expose that sum through a port or read operation; this module must not query allocation tables.

### 8.6 Orders out (`erp_sync.pull_orders`)

Exportable order: `external_reference` is null, status is none of `draft`, `cancelled`, `expired`, and
- `order_export = placed`: every such order, except one that is waiting for an **online** payment that has neither been authorized nor charged (`charge_status = none` and `authorize_status = none` with an online payment method);
- `order_export = paid`: `charge_status` or `authorize_status` is `full` or `overcharged`, or an offline payment method.

The **payment method key** of an order is the `method_type` of its newest payment transaction (`payment_transaction.list`, filter `order_id`), for example `cash_on_delivery`; offline methods are `OFFLINE_METHOD_TYPES` of the contracts. An order with no transaction has no method key and is not treated as waiting for an online payment.

Read with `order.list` (filter `external_reference` `is_null: true` and `status` not in the list above, sort `placed_at` ascending, pages of 100 until `limit + 1` exportable orders are found) and `order.get` per order. The orders module's list filters did not include `external_reference`; it was added to them for this slice. Build `OrderExport`:

- `lines[]`: the order's lines with a quantity left after cancellations, bundle components excluded (their bundle's line carries the price); `sku` = the line's SKU, and a line without one makes the order unbuildable (`ORDER_LINE_WITHOUT_SKU`).
- `unit_base_net` = the undiscounted unit price without tax; `unit_net` = the line total without tax (every discount included, the order's own too) divided by the quantity; `discount_percent = round((1 − unit_net / unit_base_net) × 100, 2)` (0 when the base is 0). When the store enters prices with tax, the net amounts are computed from the gross ones and the line's rate, with four decimals.
- `customer`: from the order, completed from `customer.get` (groups, `vat_id`, `metadata.jib`). The customer is a company when the billing address or the customer has a company name. The profile maps the groups to ERP codes with `settings.groups`; a `customer_group` given as `ext:` is resolved first.
- `payment_method_key`: the profile maps it with `settings.payment_codes`; unmapped is `null`.
- `shipping.gross` from the order's shipping totals, `net` computed the same way as the lines'.

An order never blocks the others: if one cannot be built, skip it, list it in the run's `rejected_sample` with its number and the code, and return the rest.

The same order is returned on every pull until it is acknowledged (§8.7). That is intended.

### 8.7 `order_acks`

Find the order by `order_number` (`order.get` with `number:<n>`). Not found → `UNKNOWN_ORDER`.
- `external_reference` null → `order.update_meta { external_reference: erp_number }` → applied.
- equal to `erp_number` → unchanged.
- different → `ORDER_ALREADY_ACKNOWLEDGED` (`details.current`).

### 8.8 `order_statuses`

Find the order by `order_ref`: first `ext:<ref>`, then `number:<ref>` (both with `order.get`). Not found → `UNKNOWN_ORDER`.

| `status` | Action |
|---|---|
| `cancelled` | `order.cancel` with `reason: staff_other`, `note`, `refund: 'grant'`, `notify_customer: true`. `grant` needs `orders:refund`, which the applier adds to the context of this one call (§7): money already taken becomes a refund for staff to review, never an automatic payout. Already cancelled → unchanged. |
| `shipped` | With units left to fulfill: `order.fulfill` with every such line (bundle parent lines excluded; `lines` is required together with `warehouse_id`), warehouse `settings.warehouse`, `tracking_number`, `carrier`, `mark_as_shipped`, `confirm_order`, `allow_stock_to_be_exceeded`, `notify_customer`. With nothing left: fulfillments still in `fulfilled` get `fulfillment.mark_shipped`; if the order has exactly one fulfillment and the tracking number differs, `fulfillment.set_tracking`; otherwise unchanged. |

`settings.warehouse` is required only when the push has a `shipped` record. A refusal of the orders module (`ORDER_HAS_FULFILLMENTS`, `ORDER_NOT_PAID`, …) → rejected with code `ORDER_STATE` and `details.code` = the owner's code; `PERMISSION_DENIED` and `VERSION_CONFLICT` are reported as they are.

---

## 9. Profile `pantheon`

Folder `apps/api/src/erp-sync/profiles/pantheon/`: `schemas.ts` (Zod), `parse.ts`, `render.ts`, `index.ts`.

### 9.1 Push envelope

```json
{ "dataset": "zaliha", "izvezeno": "2026-12-22T12:39:11+01:00", "podaci": [ { "sifra": "20052", "kolicina": 4 } ] }
```

- `dataset` required; `podaci` required array, 1…limit; `izvezeno` optional ISO date-time with offset (→ `asOf`, default now); `opis` and `broj_zapisa` are accepted and ignored.
- Unknown fields inside a record are ignored (the ERP's export files carry extra fields).
- `sifra` is text, 1–16 characters, kept exactly as sent (it is not always a number).

| `dataset` | Canonical | Record fields (→ canonical) |
|---|---|---|
| `kategorije` | `categories` | `sifra` → code, `naziv` → name, `podkategorije[] { sifra, naziv }` → child records with `parent_code` = the parent's `sifra`. `stari_web_cid`, `aktivnih_artikala` ignored. |
| `artikli` | `products` | `sifra` → sku, `naziv` → name, `aktivan` → active, `barkodovi` → barcodes, `jedinica_mjere` → unit, `kategorija_sifra`, `podkategorija_sifra`, `pdv_procenat` → tax_percent, `tezina_neto`, `tezina_bruto` (kg), `opis` → description, `stari_web_id` and `stari_web_iid` → `legacy`. `ima_sliku_u_pantheonu` ignored. |
| `cijene` | `prices` | `sifra`, `cijena_bez_pdv` → net, `mpc_sa_pdv` → gross. `akcijska_mpc_sa_pdv`, `akcija_od`, `akcija_do` accepted and ignored in v1. |
| `cijene_grupa` | `group_prices` | `pricelist_cid` (number or text) → group_code as text, `sifra`, `cijena_bez_pdv` → net, `cijena_sa_pdv?` → gross |
| `zaliha` | `stock` | `sifra`, `kolicina` (integer, may be negative) |
| `narudzbe_preuzete` | `order_acks` | `broj` → order_number, `pantheon_broj` → erp_number |
| `narudzbe_status` | `order_statuses` | `broj` → order_ref, `status`: `otkazana` → cancelled, `poslana` → shipped; `broj_posiljke` → tracking_number, `kurir` → carrier, `napomena` → note |

One `kategorije` record expands to several canonical records; the `index` in results is the index of the ERP's record and `key` is `sifra` or `<parent>/<sifra>`.

### 9.2 Orders document (pull)

```json
{
  "dataset": "narudzbe",
  "izvezeno": "2026-12-27T10:15:00+01:00",
  "broj_zapisa": 1,
  "ima_jos": false,
  "podaci": [
    {
      "broj": "1042",
      "id": "ord_…",
      "datum": "2026-12-27T10:12:44+01:00",
      "status": "nova",
      "valuta": "BAM",
      "nacin_placanja": "POVZ",
      "placeno": false,
      "napomena": "Pozvati prije isporuke.",
      "kupac": {
        "id": "cus_…", "vrsta": "fizicko_lice",
        "ime": "Test", "prezime": "Kupac", "firma": null,
        "email": "kupac1@example.com", "telefon": "+38700000001",
        "pdv_broj": null, "jib": null, "pricelist_cid": 0
      },
      "adresa_dostave": { "ime": "Test", "prezime": "Kupac", "firma": null, "ulica": "Testna ulica 1", "postanski_broj": "78000", "grad": "Banja Luka", "drzava": "BA", "telefon": "+38700000001" },
      "adresa_racuna":  { "…": "same fields" },
      "stavke": [
        { "rb": 1, "sifra": "31417", "naziv": "BATTERY REBEL MASS GAINER, 3000g, Chocolate", "kolicina": 1,
          "cijena_bez_pdv": "72.6496", "rabat_procenat": "0.00", "cijena_sa_rabatom_bez_pdv": "72.6496", "pdv_procenat": "17", "iznos_sa_pdv": "85.00" }
      ],
      "postarina": { "sifra": "TRO_POSTARINA", "iznos_bez_pdv": "5.9829", "iznos_sa_pdv": "7.00" },
      "ukupno_sa_pdv": "92.00"
    }
  ]
}
```

- `vrsta`: `pravno_lice` when the customer or the order's billing address is a company, else `fizicko_lice`.
- `pricelist_cid`: the `code` of the first `settings.groups` entry whose `customer_group` the customer belongs to, as a number when numeric; `0` when none.
- `nacin_placanja`: `settings.payment_codes[payment_method_key]`, else `null`.
- `pdv_broj` = the customer's VAT id; `jib` = `metadata.jib` of the customer when present, else `null` (OQ-4).
- Amounts are decimal strings with a dot. `status` is always `nova` in v1.
- Dates are rendered with the store's time zone offset.

---

## 10. Events, audit, logging

- Event `erp_sync.push_completed` `{ connection_id, run_id, dataset, received, applied, unchanged, rejected }`, declared in `packages/contracts` and emitted with `emitEvent`. No event for a pull.
- Audit entries for `erp_sync_binding.create` and `.delete`. Data changes are audited by the owning operations.
- The actor of everything a push changes is the ERP's API key (the caller's context is passed to `invoke`).

---

## 11. Code layout

```
packages/contracts/src/operations/erp-sync.ts      operations (§7)
packages/contracts/src/erp-sync-errors.ts          error codes (§7.2)
packages/db/src/schema/erp-sync.ts                 tables (§5) + migration from `pnpm db:generate`
apps/api/src/erp-sync/
  erp-sync.module.ts        registers handlers in onModuleInit; imported in app.module.ts
  erp-sync.handlers.ts      push, pull_orders, info
  binding.handlers.ts       binding + run operations
  resolve.ts                steps 1–3 of §4
  settings.ts               Zod schema of settings.erp_sync + reference resolution
  canonical.ts              §6
  ports.ts                  dependencies (handlers, audit, now) with defaults, like other modules
  run-log.ts                writes erp_sync_run
  orders-export.ts          §8.6
  appliers/run.ts           savepoint loop
  appliers/{categories,products,prices,group-prices,stock,order-acks,order-statuses}.ts
  profiles/profile.ts       interface
  profiles/registry.ts
  profiles/pantheon/{index,schemas,parse,render}.ts
apps/api/scripts/erp-sync-import.ts                one-off import (§12)
docs/erp-sync/pantheon.sr.md                       guide for the ERP developer (§12)
```

Rules for whoever builds this:

1. Read the input and output schema of every operation you call in `packages/contracts/src/operations/` before using it. Operation names in this document were checked against the registry on 2026-12-27; field names were not all checked. Where a name here differs from the code, the code wins and this document is corrected in the same change.
2. Do not add columns to tables of other modules and do not query them. If an owner lacks a read you need, add a port in `ports.ts` with a default implementation that uses the owner's operations, and note it in §14.
3. No real merchant data in the repository (D8). Fixtures use invented codes, names and prices.
4. Do not change `inventory.sync_levels`, the gateway, or files of `apps/api/src/integrations/connectors/`.
5. One slice at a time, in the order of §13. Each slice ends with its acceptance tests and `pnpm check` green, and updates `tracking/STATUS.md`.

---

## 12. Tools

- **Import command** `pnpm --filter @commerce/api erp-sync:import --dir <folder> --base-url <url> --key <rk_…> [--only kategorije,artikli,cijene,zaliha]`: reads the ERP's export files (`4_kategorije.json`, `1_artikli.json`, `2_cijene.json`, `3_zaliha.json`) from a folder **outside the repository**, splits `podaci` into chunks within the limits of §7.3 and posts them to `/erp-sync/push`, in that order. Prints the summary of each chunk and writes rejected records to `<folder>/import-report.json`. Chunks also stay under the body limit. `--key` may be given as `ERP_SYNC_KEY` instead. It is an HTTP client only; it imports no server code.
- **Guide** `docs/erp-sync/pantheon.sr.md` in Serbian (Latin, ijekavian): base URL, the `Authorization: Bearer` header, the three calls, each dataset with one invented example, the response, the error table, limits, and how to test with `GET /erp-sync/info`.

---

## 13. Build slices

| Slice | Scope | Depends on | Acceptance |
|---|---|---|---|
| **F24.19** ERP sync core | Tables, permissions, error codes, definition `pantheon`, settings schema, binding and run operations, resolution (§4 steps 1–3), profile interface and registry, Pantheon envelope parsing, savepoint loop, run log, event, `erp_sync.info`, `erp_sync.push` with datasets `kategorije` and `zaliha` | F24.2, F04.2, F08, F10.14 | AC-01…AC-09 |
| **F24.20** Products | Dataset `artikli` (§8.2) | F24.19, F07 | AC-10…AC-14 |
| **F24.21** Prices | Datasets `cijene`, `cijene_grupa` (§8.3, §8.4) | F24.20, F12.7 | AC-15…AC-18 |
| **F24.22** Orders out | `erp_sync.pull_orders`, dataset `narudzbe_preuzete`, Pantheon rendering (§8.6, §8.7, §9.2) | F24.19, F18 | AC-19…AC-23 |
| **F24.23** Order statuses in | Dataset `narudzbe_status` (§8.8) | F24.22 | AC-24…AC-26 |
| **F24.24** Import command and guide | §12 | F24.21 | AC-27 |
| **F24.25** Stock as available quantity | §8.5 `available` | F24.19, **answer to OQ-1** | AC-28 |
| **F24.26** Dashboard | Binding card on the connection page, runs list with rejected records | F24.19 | later |

### Acceptance criteria

- **AC-01** A restricted key with a binding and `erp_sync:read` gets 200 from `erp_sync.info` with profile `pantheon`.
- **AC-02** A key without a binding, and a dashboard session, get `ERP_SYNC_NOT_BOUND` (403) from all three sync operations.
- **AC-03** A bound key without `erp_sync:push` gets `PERMISSION_DENIED` from `erp_sync.push`.
- **AC-04** A disabled connection gives `ERP_SYNC_CONNECTION_INACTIVE`.
- **AC-05** `erp_sync_binding.create` refuses a non-ERP connection, a publishable key, and a key already bound (`CONFLICT`).
- **AC-06** A push without `dataset`, with `podaci` not an array, or with an unknown dataset is 422 and writes nothing.
- **AC-07** `zaliha` with three records, one of them an unknown `sifra`: two applied, one rejected `UNKNOWN_SKU`, HTTP 200, one `erp_sync_run` row with the same counts, one `erp_sync.push_completed` event. A quantity of −3 is stored as 0 with warning `NEGATIVE_QUANTITY_CLAMPED`.
- **AC-08** Repeating the same `zaliha` push gives `applied = 0`. A push with an older `izvezeno` than the last applied one is rejected per record with `STALE_SNAPSHOT`.
- **AC-09** `kategorije` creates parents and children; the same subcategory code under two parents gives two categories; a second push with a changed `naziv` updates the name and creates nothing.
- **AC-10** `artikli` with a new active article creates a draft product with one variant, `external_reference` and SKU = `sifra`, an unpublished listing on the channel, the mapped category and tax class.
- **AC-11** A new inactive article is not created (`INACTIVE_NOT_CREATED`).
- **AC-12** A second push with a changed `naziv` updates the name; `opis` is not overwritten; with `name` removed from `product_update_fields` the name stays.
- **AC-13** `aktivan = false` for an existing published product archives it; `aktivan = true` afterwards does not publish it.
- **AC-14** An unknown category or VAT percent applies the product and returns a warning. A record without `sifra` is `INVALID_RECORD` and the other records are applied.
- **AC-15** `cijene` with `cijena_bez_pdv` 84.1026 on a channel with prices including tax and 17 % stores 98.40; on a channel with prices excluding tax it stores the net amount.
- **AC-16** A price for an unknown `sifra` is `UNKNOWN_SKU`; an unchanged price counts as unchanged.
- **AC-17** `cijene_grupa` with a mapped `pricelist_cid` upserts an entry in that price list; a customer of the mapped group gets that price from `price.resolve`.
- **AC-18** An unmapped `pricelist_cid` is `UNMAPPED_GROUP`.
- **AC-19** A placed cash-on-delivery order appears in `pull_orders` in the shape of §9.2 with the delivery address of the order, `sifra` on every line and the mapped `nacin_placanja`.
- **AC-20** A line discounted by 10 % has `rabat_procenat` "10.00" and `cijena_sa_rabatom_bez_pdv` = 90 % of `cijena_bez_pdv`.
- **AC-21** After `narudzbe_preuzete` the order no longer appears; the same acknowledgement again is unchanged; a different number is `ORDER_ALREADY_ACKNOWLEDGED`.
- **AC-22** An order waiting for an online payment is not returned with `order_export = placed`; draft, cancelled and expired orders are never returned.
- **AC-23** `limit = 1` with two exportable orders returns the oldest and `ima_jos = true`.
- **AC-24** `narudzbe_status` `otkazana` cancels an unfulfilled order and releases its stock.
- **AC-25** `poslana` with `broj_posiljke` creates a shipped fulfillment with that tracking number.
- **AC-26** `otkazana` for a shipped order is rejected with `ORDER_STATE`; the other records of the push are applied.
- **AC-27** Against a local stack and invented fixture files, the import command loads categories, products, prices and stock, and a second run reports nothing applied.
- **AC-28** With `available`, an acknowledged order of 2 units and a pushed quantity of 8 leaves 8 available to buy, not 6.

---

## 14. Open questions

| # | Question | Default until answered |
|---|---|---|
| OQ-1 | Does Pantheon send physical stock or stock minus reservations (which include acknowledged web orders)? | `on_hand`; F24.25 waits |
| OQ-2 | Are group discounts one percent per group or a price per article? One percent would be a price-list rule instead of `cijene_grupa` rows. | Price per article (`cijene_grupa`) |
| OQ-3 | Which ERP code does card payment get? | `nacin_placanja: null` for unmapped methods |
| OQ-4 | Where does a company's JIB live on our customer? | `metadata.jib` |
| OQ-5 | Should a binding follow a rotated key automatically? | No; bind the new key during the overlap |
| OQ-6 | Gift lines: Pantheon expects a price of about 0.01. | A free line is exported with `rabat_procenat` "100.00" and amount "0.00" |
| OQ-7 | Should articles that are sizes or flavours of one product become variants? | No (§1.3) |
