# Admin UI — Design Language & Product List Mockups

**Status:** Draft 1, accepted as the design direction · **Date:** 2026-12-02 · **Applies to:** Store and Organization dashboards ([F25](../../features/F25-dashboard-shells.md) shell and the list page pattern; [F07](../../features/F07-products-variants.md) product list)

**Live canvas (interactive, private to the owner until shared):** https://claude.ai/artifact/DqPQmcgaPkazSQ9su2Pr7R

A modernized take on the Saleor dashboard's simplicity: black-and-white, more compact, built from **shadcn/ui on Radix primitives** (React + Tailwind), with colour only where it carries meaning and **glow reserved for selection and focus**.

---

## 1. Principles

1. **Quiet by default.** Monochrome zinc surfaces, hairline borders, no heavy cards. The primary button is solid black (white in dark mode).
2. **Colour only when it means something.** Status is semantic: green = published/paid, amber = low stock/sandbox/needs review, red = out of stock/destructive, blue = scheduled/in progress. Draft and archived stay grey: they need no attention.
3. **Glow means selected or focused, nothing else.** Checked checkboxes, the focused search field, the active sidebar item's dot, the selected-count chip, selected grid cards, and the primary button on hover.
4. **Two rows of controls, then the data owns the screen.**

## 2. List page anatomy

| Region | Contents | Behaviour |
|---|---|---|
| Sidebar | Store switcher (with environment badge, e.g. amber "Sandbox"), notifications, ⌘K search, short grouped nav (F25 §12.2: daily links, then quiet setup links with a gear below a divider), Extensions, Settings, user | Near-black `#0B0B0C` by default; "tinted" light-grey alternative. Active item = lighter tile + glowing accent dot |
| Row 1 — page header | Sidebar toggle, breadcrumbs (pages under Settings only), title, count, then a vertical line and the **tabs of the pages that share the link** (F25 §12.2), **status tabs** (All / Published / Draft / Scheduled / Archived with counts), Import, Export, primary action | The row is sticky. A vertical line stands before every group of tabs. When the area has page tabs, the status tabs move to row 2 |
| Row 2 — filter bar | Search (`/` shortcut), filter chips (active chip tinted with accent), "+ Filter", **Views** menu (+ Save view when narrowed), table/grid toggle, icon-only **Display** (columns + density) | Chips only for applied filters |
| Table | Full width, edge to edge, no card | Fills the remaining viewport height. **Column header and footer are fixed; only rows scroll** |
| Footer | "N of M products", selected count, rows per page, pagination | Fixed at the bottom of the table region |
| Bulk bar | Clear, selected count, up to three actions, More, Delete (§11) | Floats above the footer **only while rows are selected**; inverse colours with accent glow |

Row density: compact 44 px (default) / comfortable 56 px. With product photos: thumbnail 56 / 72 (default) / 96 px, row = thumbnail + 20 px.

## 3. Product list with photos

- Thumbnails sit on a light-grey tile; white photo backgrounds are blended away (`mix-blend-mode: multiply`). Slight zoom on row hover.
- Product cell: name, colourway, SKU, colour swatches. A **Variants** column shows size count and range (e.g. "9 sizes · EU 38–46").
- Products without a photo show a dashed **"Add" tile** (an action, not a blank).
- **Grid view** (table/grid toggle): square photo cards with status badge and checkbox overlaid; selected card = accent border + glow.
- Known issue: the multiply blend only works on a light tile. In dark mode keep photo tiles light, or use transparent-background images.

## 4. Tokens

See [`tokens.css`](tokens.css) for every value. Summary:

- **Type:** Geist (UI), Geist Mono (SKUs, prices, counts — tabular numerals). Page title 16/600, body 13/400, labels 12/500, mono 11.
- **Neutrals (light):** background `#FFFFFF`, panel `#FAFAFA`, canvas `#F1F1F4` with white cards on it (Settings and every page opened from it, where forms sit in cards; **a list the user adds to, edits or removes from is never in a card**: it is the full-size table of this section, in Settings too; dark: `#0A0A0B` with `#18181B`), subtle `#F4F4F5`, border `#E4E4E7`, muted text `#71717A`, foreground `#09090B`, sidebar `#0B0B0C`.
- **Accent:** iris `#5B5BD6` (alternatives under evaluation: blue `#0090FF`, teal `#12A594`, red `#E5484D`). One accent drives every glow.
- **Radii:** 5 px (small), 8 px (controls), 12 px (cards, bulk bar).

### 4a. Settings pages

- **A form** (`shared/settings`: `SettingsForm`, `SettingsSection`, `SettingsRow`, `SettingsField`, `SettingsSwitch`, `SettingsNumber`): sections with a title and one or two sentences on the left and a card with the fields on the right (stacked on small screens and in narrow columns). Hairlines separate the rows. Every field that is not obvious has a help line. Units sit inside the field ("days", "MB").
- **Saving:** the floating save bar (§7) appears only while something is changed: Discard, Save ⌘S. There is no other Save button on the page.
- **A list** (reasons, presets, packages, languages, rates, limits, senders…): `DataTablePage` + `DataTable` from `shared/list`, edge to edge and full height, with a fixed head and a fixed footer with the count. Adding is a primary button in the header that opens a dialog. Notices and filters go in one bar above the table. A list paged by the server uses `ListPage`.
- **A page with both a form and a list** splits them into tabs; they are never stacked.
- **Templates with placeholders** (`TokenField`): the placeholders are buttons under the field, each with a tooltip that explains it; a click inserts it at the cursor. A live preview shows the result.
- **Colour** (`ColorPicker`): a swatch that opens saturation, hue and suggested colours, next to a hex field. **Image** (`ImageField`): a rounded-square tile; click it or drop a file on it, or take one from the library. **Date** (`DateTimeInput`): a calendar popover, never the native field.

### 4b. Choosing and uploading files

- **Browsing in a dialog is a page over the page** (`PageDialog`, `PageDialogHeader`): 90 % of the window, always the same size, whole screen on a phone. Row 1 is the title, a vertical line, the tabs and close; row 2 is one toolbar with the search and the filters side by side; then the content fills the dialog and the footer stays fixed. Used by the media library picker.
- **Taking files is always a `DropZone`**: a large panel to drop files on, with a **Select files** button. The browser's file input is never shown. A field that keeps one file shows its name in the panel. A single image field stays an `ImageField` tile (§4a), which also takes a dropped file.

## 5. Component mapping (shadcn/ui · Radix)

| UI part | Component |
|---|---|
| Products table | DataTable (TanStack Table) |
| Status tabs | Tabs |
| Filter chips | Popover + Command |
| Row selection | Checkbox |
| Dropdown fields, rows per page, sort | Select (searchable or long lists: Combobox = Popover + Command) |
| Yes/no settings, on/off | Switch (Checkbox for multi-select lists and row selection) |
| Single choice from a few options | RadioGroup, or ToggleGroup for segmented switches |
| Dates and times | Calendar in a Popover (date picker) |
| Confirm destructive actions | AlertDialog |
| Hints on icon buttons | Tooltip |
| Row actions | DropdownMenu |
| Bulk bar | Toolbar |
| Navigation | Sidebar + Collapsible |
| Global search ⌘K | Command (cmdk) |
| Journey canvas | React Flow (`@xyflow/react`) with custom node/edge components styled from the tokens; palette drag via its drop API |
| Step settings panel | Sheet (docked) + Form (react-hook-form + zod, schemas from the F19 node catalog) |

**Rule: shadcn/ui on Radix, never the native control (FE-48a in [05](../../05-frontend-conventions.md)).** No browser `<select>`, native checkbox or radio, native date input or `confirm()` dialog anywhere in the dashboards; they look different on every OS and cannot take the tokens, glow or dark theme. If the component is missing from `shared/ui`, add it from shadcn first. The mockups already show the Radix look for every control above.

## 6. Automation — journey builder

Board `canvas/Journey.dc.html` (interactive). Answers "what does automation look like": a **customer.io-style journey canvas** (vertical, top to bottom) with **n8n-style editing freedom**, in this design language. Implements [F19 §12.8–12.9](../../features/F19-campaigns-automation.md).

| Region | Contents | Behaviour |
|---|---|---|
| Sidebar | Collapsed to a 56 px icon rail (Marketing active) | The canvas needs the width; same tones as the full sidebar |
| Row 1 — the only control row | Back to Journeys, inline-editable name, status, version ("v3 · published 2 Dec" → "Draft · unpublished changes" on first edit), **Build / Results** toggle, issues button (error/warning count), **Test** menu (Simulate · Send test · Test enrollment), **Publish** | Publish is disabled while there are errors |
| Left — step palette | Searchable (`/`), grouped like the spec's node catalog: Messages, Timing, Logic, Commerce, Data, Team & apps, Flow | **Drag onto the canvas** (drop on a line to insert there) or **click to add after the selected step** |
| Canvas | Dot grid, pan (drag background / scroll), zoom (⌘ + scroll, buttons, fit), minimap (click to go there, or drag), undo/redo | Steps are cards (icon tile, name, one-line summary). **Drag cards anywhere**; **drag from an output dot to another card to connect**; labelled branch ports (Yes/No, Ordered/Timeout, A/B %); "+" on every line inserts a step; dashed "+" stubs on open ends append one. `Del` removes (and re-joins the path), `⌘Z` undoes |
| Right — details | Nothing selected: journey summary (entered, conversion vs holdout, revenue, trigger, goal, exit rules, re-entry, holdout). Step selected: its form (template picker with preview, topic, send mode; delay/wait/time-window, condition rules, coupon, split %, webhook…), "Skip if", step key, Duplicate/Delete | Fields edit the card live; inline errors under the field |
| Test panel | **Simulate** walks a real customer through the current draft and shows a timeline (+1 h email sent, +1 d condition → Yes …); a toggle assumes they order | Re-runs on every edit, so the effect of a change is visible immediately |
| Results mode | Per-step counts under each card and % on each branch | Hides the "+" affordances |
| Publish dialog | Change note; what happens to people already inside (keep on old version · move to matching steps · remove) with counts | Spec §8.8.1 migration policies |

Design decisions:

- **Vertical by default** (reads like a story, like customer.io); a toolbar switch lays it out **left to right** like n8n. Same graph either way — the layout tweak is also on the board.
- **Monochrome cards; no colour per step type.** The icon tile tells the type. Colour stays semantic: red outline + dot = error, amber dot = warning; accent glow = selected step, its connected lines, and the dot being dragged.
- **Wording follows F19 §8.20 and §12.0 (03 R-31), not the board.** The board still shows technical terms such as Trigger, Multi-split, Static segment, Holdout, Re-entry, Webhook and Step key. The campaigns MVP has four steps in the palette: Send an email, Wait, Check, Give a discount code.
- **The campaigns MVP builds the canvas without** the left-to-right switch, the inline name, the JSON export and the Test and Results modes. "+" opens a short menu of the four steps. Card positions are saved beside the automation, not in its version (F19 §12.0.3).
- The trigger is the only inverse (black) tile and carries a "Starts when" tag.
- Validation is live (unconnected step, required branch left open, missing template, non-https webhook, wait > 365 days, non-template voucher) and mirrors the spec's `JRN_*` codes.

Not designed yet: journeys list, recipe gallery/setup form, version-history diff view, template (email) builder, sticky notes and multi-select on the canvas, phone layout (the builder is desktop-first; under 900 px the palette hides and details stack under the canvas).

## 7. Product editor

Board `canvas/ProductEdit.dc.html` (interactive). The edit page of one product (Knit Runner, 9 sizes), implementing [F07 §12.3](../../features/F07-products-variants.md) in this design language. Tweaks: start as **Draft** or **Published**, light/dark, sidebar tone, accent.

| Region | Contents | Behaviour |
|---|---|---|
| Row 1 — page header | Back to Products, name, status badge, "Physical · 9 variants", **readiness chip**, view on storefront, ⋯ (duplicate, change type, translations, history, delete), **Publish** (Draft) or **Set to draft** (Published) | The chip says "3 issues" (amber) or "Ready" (green). It opens a popover whose items jump to the field. **Publish** with open issues opens the same popover instead of failing |
| Row 2 — section nav | General · Media · Variants · Details · Search listing · Metadata, as the same segmented tabs as the list's status tabs; content language | An amber dot marks a section with an open issue. Click scrolls to the section |
| Main column | **General** (name, short description, rich-text description with "Write with AI"), **Media** (square photo tiles on the light tile, "Main" tag, amber mark on a missing alt text, drop tile; the selected tile glows and its alt text and variant scope are edited under the grid), **Variants** (grid: size, SKU, price and compare-at as inline cells for the channel picked in a EU/US switch, stock with Low/Out pills, for-sale switch, default radio, row selection with the list's checkbox and glow), **Details** (attributes from the product type; a required empty one is amber "Required to publish", never red while in Draft), **Search listing** (live Google snippet; Edit opens URL handle, title and description with counters), **Metadata** (collapsed) | Everything is edited in place; nothing saves until the save bar |
| Right column | **Availability** per channel (expandable: visible/hidden, publish date in store time, show in lists, "n of 9 variants for sale" → jumps to the grid for that channel), **Organization** (type, primary and extra categories, collections incl. rule-based ones, brand, tags, tax class), **Inventory** summary, **Translations** status, **History** (incl. an MCP edit with its approver) | Stacks under the main column on narrow screens |
| Save bar | "Unsaved changes · n changes", Discard, Save ⌘S | Same inverse floating bar and accent glow as the list's bulk bar; appears only while something is changed. Edited cells get a faint accent tint |

Design decisions:

- **Save lives only in the save bar**, not also in the header (F07 §12.3 lists both); the header keeps the status action. One place to save, and it only shows when there is something to save.
- **Readiness is live:** fixing a field (care instructions, a missing US price, an alt text) removes its issue, its section dot and the amber field state immediately.
- Sections are **flat bordered panels on the panel grey**, no shadows; the page stays within two control rows like the list.
- Variant prices show **one channel at a time** (EU/US switch, amber dot on the channel with missing prices) instead of a column group per channel, so the grid fits the main column; wider grids scroll sideways inside the panel.

Not designed yet: variant detail page (§12.6), variant matrix generator (§12.4), change-type wizard (§12.5), media edit drawer and asset picker, AI assistant panel (§12.3.10), create mode (the page; the dialog and drawers are in §8), conflict banner (EC-01), phone layout.

## 8. Viewing, creating and editing: sheet, dialog or page

Normative in [F25 §12.8.1](../../features/F25-dashboard-shells.md). A row click opens a **read-only side sheet** with an **Edit** button; Edit opens a **centred dialog** with the form; Create is the same dialog, empty. Creating never opens a second, larger form and always returns to the list.

| Surface | Use | Entities |
|---|---|---|
| Sheet (shadcn `Sheet`, full height, right edge, slides in and out) | Details on row click, read-only, with Edit in its footer | Brand (md 560), tag (sm 420), category (md), collection (lg 800), warehouse, customer, channel |
| Dialog (shadcn `Dialog`, always centred) | Create and edit form. Modal 480 px; large about 1040 px for the collection rule builder | The same entities |
| Page | Own navigation, tables, builders | Product, order, draft order, journey builder, store setup |

Sheet widths: sm 420 · md 560 · lg 800 · xl 1040 (max 90 % of the viewport, full width under 1024 px).

**Dialog anatomy:** title; body with the fields (shadcn `Input`, `Checkbox`, `Select`, never native controls); footer with **Delete** at the bottom left (red border, red text) in edit mode, and on the right Cancel · Discard changes (edit, dirty) · Create or Save. Closing asks "Discard changes?" inline when there are edits.

**Toast after create:** bottom-right, 10 s, pauses on hover; "Brand 'Acme Sport' created" with a **View Acme Sport** link that opens its sheet. Edit save shows "Saved".

**Never leave the page** ([F25 §12.8.2](../../features/F25-dashboard-shells.md), FE-48b): whatever is missing while creating or editing (an attribute, a value, a brand) is added or managed in a dialog over the current page, and appears there, selected, with unsaved input kept. "Manage values" and similar actions are dialogs, never a new tab or another page.

**Create page** (product): the product editor of §7 in create mode, type fixed from the chooser dialog, save bar reading "Create".

Board `canvas/CreateDialogs.dc.html` is an early draft and does not show the sheet-then-dialog flow; the app and F25 §12.8.1 are the reference.

## 9. Files

| Path | What |
|---|---|
| `canvas/Main.dc.html` | Product list — light (24 sample products; tabs, search, selection, bulk bar work) |
| `canvas/MainDark.dc.html` | Same page, dark theme |
| `canvas/ProductsMedia.dc.html` | Product list with large photo thumbnails + grid view |
| `canvas/Journey.dc.html` | Automation journey builder (interactive: drag, connect, edit, simulate, publish) |
| `canvas/ProductEdit.dc.html` | Product editor (interactive: edit fields, prices, alt text; readiness check, save bar, channel availability) |
| `canvas/CreateDialogs.dc.html` | First draft of create forms as dialogs (superseded for brand, collection, category by §8; tag dialog still valid) |
| `canvas/Language.dc.html` | Design-language sheet: principles, neutrals, signals, page anatomy, states, badges, component mapping |
| `canvas/canvas.json` | Canvas layout index |
| `assets/*.png` | The three sneaker photos used in the photo mockup |
| `tokens.css` | Colour, sidebar, radius and glow tokens extracted from the mockups |

The `.dc.html` files are the canvas source format: they render inside the live canvas, not as standalone pages (they load the canvas runtime `support.js`, and images are referenced by canvas asset URLs). Asset URL → file: `/_blob/5c33631c…` = `court-low-grey.png`, `/_blob/d9caf1e4…` = `hi-top-patent-black-gold.png`, `/_blob/40e9de98…` = `knit-runner-white-red.png`. Sample data (store "Acme Store", user "Alex Kim", products and prices) is placeholder.

## 10. Open items

- **Not yet designed:** the product editor's sub-screens (see §7); empty-catalog and error states; phone layout of tables (card list vs horizontal scroll).
- **Decisions pending:** final accent colour; sidebar tone (dark vs tinted).
- **Handoff, when development starts:** turn `tokens.css` into the Tailwind/shadcn theme; build the products DataTable, filter chips and bulk bar once as reference components for all list pages (Orders, Customers, …).

## 11. Detail pages and the bulk bar

Mockups: `detail-pages/` (order detail, customer sheet, selection, bar states). The reference implementation is the order detail (`apps/admin/src/features/orders/pages/order-page.tsx`). Rules: FE-51 and FE-52 in [05](../../05-frontend-conventions.md).

**Colour on detail pages.** A detail page is built of section cards, and each section type has one fixed hue, on the icon tile and the marks that belong to it. This loosens "colour only for status" for detail pages and side sheets only: **list pages stay monochrome**. The hues are the `--section-*` tokens, light and dark, with text on a tint at 4.5:1 or better. The shared pieces live in `apps/admin/src/shared/detail`.

### 11.1 Anatomy, for any entity

| Region | Contents | Component |
|---|---|---|
| Header | Back to the list · name or number · one line that identifies the record (who, amount, type) · status badges · one primary action chosen from the record's state, at most one secondary, the rest under "More" | `PageHeader` |
| Banners (optional) | A state that needs attention before anything else: on hold, overdue, expired | above the progress strip |
| Progress strip (optional) | Only for a record that moves through steps (order, return, shipment, campaign): done green, next amber, the rest grey, a closed record ends on a red step | `ProgressStrip` |
| Main column | What the record *is* and what happened to it: its items or content first, the work on it next, the timeline last | `SectionCard`, `Timeline` |
| Right rail (22 rem) | Facts beside it: money, people, places, documents, classification (tags last). Stacks under the main column below `lg` | `SectionCard`, `KeyValue` |

`DetailPageBody` lays out banners, strip and the two columns. A **side sheet** (§8) has the same section cards in one column, in the order of the main column and then the rail, without a progress strip.

### 11.2 One hue per section type

| Hue | Token | Sections of this type, on any entity |
|---|---|---|
| `items` (violet) | `--section-items-*` | The things the record consists of: order lines, variants, products in a collection, category or price list, stock lines |
| `payment` (green) | `--section-payment-*` | Money: payment, prices, totals, balance, credit, points, budget |
| `customer` (blue) | `--section-customer-*` | People: customer, members, audience, recipients, staff |
| `delivery` (orange) | `--section-delivery-*` | Places and movement: delivery, address, fulfillment, warehouse, shipping, channel availability |
| `invoice` (pink) | `--section-invoice-*` | Documents and files: invoices, credit notes, attachments, media |
| `risk` (teal) | `--section-risk-*` | Checks: risk, validation, readiness, compliance, security, consent |
| `neutral` (grey) | `--section-neutral-*` | Timeline, history, notes, tags, description, general settings and anything that fits no other type |

A hue names the type of the section, never its state: state is a `StatusBadge`.

### 11.3 When a section is one row

A `SectionCard` without children is one row: tile, title and an aside. Use it when the body would only say that there is nothing to see: no tags, no invoices yet, a low risk without signals. The aside says so ("None"), or carries the one value. A section that offers an action while empty (add, upload) keeps its body. A section that can never apply to this record (delivery of a digital order) is left out.

**Bulk bar.** One row, never wrapping: clear (✕), selected count, divider, at most three actions with icons, "More" for the rest, divider, Delete apart on the right in the destructive style. When narrow, actions are icons with tooltips. Esc clears the selection. A destructive action without a dialog of its own confirms in the bar; typed confirmation stays a dialog (F25 BR-F25-06). The table footer does not repeat the count. The whole checkbox cell selects and never opens the row.

## 12. Loading

Every page, sheet, card and table shows a skeleton shaped like its final layout while its data is pending (FE-52): never the text "Loading…", `null` or a blank area. On a refetch the previous data stays.

**Anatomy.** A skeleton is the final box with bars in place of text: same card, same padding, same row height, so nothing moves when the data arrives. What is already known is drawn for real: section icon and title, column headers, the back link. Bars are `--border` on any surface, 12 px high in an 18 px line, with a slow pulse that stops under reduced motion. The shapes are hidden from screen readers; each region has one polite "Loading…" status.

| Pending | Use (`shared/detail` unless said) | Shape |
|---|---|---|
| Detail page | `DetailPageSkeleton` as the route's `pendingComponent` | Header, progress strip, two columns of cards |
| Any other route | the router default (`PageSkeleton`) | Header, stacked cards |
| A card's own data | `<SectionCard loading>`; `skeleton={…}` for `MediaRowsShape` or `TimelineRowsShape` | Real header, rows in the body |
| A card not drawn yet | `SectionCardSkeleton` | Whole card |
| Side sheet | `SheetSkeleton` (`DetailSheet loading` draws it) | Label and value rows |
| Key and value rows | `KeyValueSkeleton` | Rows |
| Settings or form section | `FormSectionSkeleton` | Title column and card of fields |
| Stat tiles | `StatTilesSkeleton` | Tiles |
| List route, table | `ListPageSkeleton`, `SkeletonRows`, `SkeletonCards` (`shared/list`; `ListPage` uses them) | Filter row, header row, rows, footer |
| Anything else | `Skeleton` inside `SkeletonRegion` (`shared/ui`) | As the content |

**Opening fast.** A list row preloads its record on hover, keyboard focus or touch, and the pending header shows what the list already knows about the row (§13, steps 6 and 7).

## 13. Applying this to a feature

One entity at a time. The order detail is the example for every step.

1. **Find the states.** Run `pnpm --filter @commerce/admin exec vitest run test/loading-text` and note the feature's files in the list of `test/loading-text.test.ts`. Search the feature for `return null` and `=== undefined ? null` on query data: the check does not see these.
2. **Compose the page** from `DetailPageBody` and `SectionCard` (§11.1), each with the hue of its type (§11.2). Collapse empty sections (§11.3). A sheet uses the same cards in one column.
3. **Sections with their own query** get `loading={query.isPending}` (with `useQuery`), or a `Suspense` around them whose fallback is a `SectionCard loading` (with `useSuspenseQuery`; `order-timeline.tsx`). The page's own `Suspense` fallback must not be what a secondary query falls back to.
4. **Replace every loading text and `null`** with a skeleton from §12, and remove the file from `NOT_CONVERTED`.
5. **Route.** Give the detail route a `pendingComponent` with `DetailPageSkeleton` (name the real sections in `main` and `rail`, so only bodies change) and `pendingMinMs: 0`, because the router's default keeps a pending view for 500 ms.
6. **Preload from the list** (lists whose `rowHref` is a plain path): set `preloadRows: true` in the `ListDefinition`. On the detail route set `preloadStaleTime: 0`, so that TanStack Query decides freshness, and load with `context.queryClient.query({ ...theQuery, staleTime: 'static' })`, which returns a cached record at once; the page's query refetches it on mount and keeps it on screen meanwhile. The loader must only read. A sheet opened by a search param (`?brand=…`) does not use this.
7. **Header from the list row.** The pending component may read the row from the cached list pages (`getQueriesData({ queryKey: [listOperation.name] })`) and draw the header with it (`order-pending-page.tsx`). Never write a row into the detail query (`initialData`, `setQueryData`): a list row has fewer fields than the record, and the page would read it as the whole record.
8. **Test**: the skeleton while the request is held, and the converted page (`test/loading-skeletons.test.tsx`). Look at it with a slow network in light and dark.

**Still returning `null` while pending** (found on 2026-12-28; each roll-out session removes what it converts):

- audiences: `audiences-tab.tsx`
- brands: `brand-drawer.tsx`; tags: `tag-drawer.tsx`
- content: `page-editor-page.tsx`, `menu-editor-page.tsx`, `redirects-page.tsx`, `page-types-page.tsx`, `page-type-attributes.tsx`, `page-seo.tsx` (open issues)
- discounts: `code-manager.tsx`, `voucher-panels.tsx`
- layouts: `translation-form.tsx`
- loyalty: `points-dialogs.tsx`, `members-tab.tsx`, `referral-codes.tsx`, `referrals-tab.tsx`, `member-panels.tsx`, `overview-tab.tsx`, `reports-tab.tsx`, `setup-wizard-page.tsx`
- automations: `customers-panel.tsx`; merchandising: `jobs-tab.tsx`, `merchandising-health.tsx`, `overview-page.tsx`, `relations-page.tsx`, `suggestion-evidence.tsx`
- taxes: `vat-tab.tsx`; home: `home-page.tsx`

## 14. Edit pages

An edit of a record with consequences (an order) stays one page: the form, with a live summary beside it. No tabs, wizard or dialog. Mockup: `detail-pages/OrderEdit.dc.html`; reference implementation: `features/orders/pages/order-edit-page.tsx`. The section cards and hues are those of §11.

| Region | Contents | Component (`shared/edit`) |
|---|---|---|
| Header | Back to the record · "Edit …" · count of changes not applied · Discard · the one primary action that opens the review | `EditPageHeader` |
| Notice | That nothing is applied yet, with the same verb as the action that applies it | above the columns |
| Form (left) | One section card per part of the record; a changed row or field is tinted and shows the old value ("was 2", struck through) | `CHANGED_TINT`, `WasValue`, `OldValue`, `QuantityStepper` |
| Rail (right, sticky; under the form below `lg`) | Old against new figures with the outcome highlighted, then every change with its undo, apply options and the primary action again | `SummaryCard`, `OutcomeBox`, `ChangesCard` |

`EditPageBody` lays out the columns; they match `DetailPageBody`, so `DetailPageSkeleton` is the loading state (§12). Figures come from the server's preview; the browser does not add up money. When the server refuses a change, the summary says it is not counted and the review stays closed.
