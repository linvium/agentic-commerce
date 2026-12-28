import type { Product } from '@commerce/contracts';
import { useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { Boxes, ChevronDown, Plus, Tag } from 'lucide-react';
import { useEffect, useState } from 'react';
import { can, dashboardContextQuery } from '../../dashboard';
import { BundleCard, usePriceManaged } from '../../merchandising';
import { AddAttributeDialog, EditTypeAttributesDialog } from '../../product-types';
import { DetailForm, HistoryPanel } from '../../../shared/form';
import { useFormat, useT, type MessageDescriptor } from '../../../shared/i18n';
import { productQuery } from '../api/queries';
import { AttributeFields, AttributesFallback } from '../components/editor/attributes-card';
import { AvailabilityCard } from '../components/editor/availability-card';
import { GeneralCard } from '../components/editor/general-card';
import { MediaCard } from '../components/editor/media-card';
import { MetadataCard } from '../components/editor/metadata-card';
import { OrganizationCard } from '../components/editor/organization-card';
import { InventoryCard } from '../components/editor/inventory-card';
import { SeoCard } from '../components/editor/seo-card';
import { useProductActions } from '../components/product-actions';
import { ReadinessBadge, ReadinessList } from '../components/readiness';
import { SingleVariantCard } from '../components/variants/single-variant-card';
import { VariantsCard } from '../components/variants/variants-card';
import { useProductEditor } from '../hooks/use-product-editor';
import { useProductStock } from '../hooks/use-product-stock';
import { useTypeAttributes } from '../hooks/use-type-attributes';
import { attributeContext, canReadAttributes } from '../lib/attribute-context';
import { useStoreContext } from '../hooks/use-channels';
import { editorMessages as m } from '../lib/editor-messages';
import { productMessages } from '../lib/messages';
import { defaultVariant } from '../lib/product-form';
import { readinessIssues } from '../lib/readiness';
import { Button, PageHeader, Popover, StatusBadge, SurfaceCanvas } from '../../../shared/ui';

const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

const FIELD_LABEL: Record<string, MessageDescriptor> = {
  name: m.fields.name,
  slug: m.fields.slug,
  slug_auto: m.fields.slugAuto,
  short_description: m.fields.shortDescription,
  description: m.fields.description,
  seo: m.cards.seo,
  primary_category: m.fields.primaryCategory,
  brand: m.fields.brand,
  tax_class: m.fields.taxClass,
  attributes: m.cards.attributes,
  metadata: m.fields.publicMetadata,
  private_metadata: m.fields.privateMetadata,
  channel_listings: m.cards.availability,
  variant: m.cards.pricing,
};

const TONE = { draft: 'neutral', active: 'ok', archived: 'warn' } as const;

type EditorProps = { product: Product; mode: 'edit' | 'create' };

/** The product editor (F07 §12.3) in edit mode and, with a draft product, in create mode. */
export function ProductEditor({ product: initial, mode }: EditorProps) {
  const t = useT();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { orgSlug, storeSlug, envSlug } = storeRoute.useParams();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const client = { ...api, environmentId };
  const base = `/${orgSlug}/${storeSlug}/${envSlug}`;
  const store = useStoreContext(client);
  const { data: dashboard } = useSuspenseQuery(dashboardContextQuery(api, environmentId));
  const permissions = dashboard.permissions;
  const canPublish = can(permissions, 'products:publish');
  const canReadCost = can(permissions, 'products:read_cost');
  const key = productQuery(api, environmentId, initial.id).queryKey;
  const live = useQuery({
    ...productQuery(api, environmentId, initial.id),
    enabled: mode === 'edit',
    initialData: initial,
  });
  const product = mode === 'edit' ? live.data : initial;
  const priceManaged = usePriceManaged(client, product, mode === 'edit');
  const [history, setHistory] = useState(false);
  const [typeDialog, setTypeDialog] = useState<'add' | 'edit' | null>(null);

  const attributes = useTypeAttributes({
    client: api,
    environmentId,
    typeId: initial.product_type.id,
    enabled: canReadAttributes(permissions),
  });
  const fields = {
    groups: attributes.groups,
    context: attributeContext(client, store.timeZone, permissions),
  };
  const canEditType = can(permissions, 'product_types:write');
  const canAddAttribute = canEditType && can(permissions, 'products:write');
  const editor = useProductEditor({
    client,
    environmentId,
    product: initial,
    mode,
    units: { weight: store.weightUnit, dimension: store.dimensionUnit },
    canWriteCost: canReadCost,
    attributes,
  });
  // After the first save the form is clean again; only then does leaving the page not ask to discard.
  const createdId = mode === 'create' ? editor.loaded.id : '';
  useEffect(() => {
    if (createdId !== '') {
      void router.navigate({ href: `${base}/products/${createdId}/edit` });
    }
  }, [createdId, base, router]);
  const changed = (next: Product) => {
    queryClient.setQueryData(key, next);
    editor.adopt(next);
    void queryClient.invalidateQueries({ queryKey: ['product.list'] });
  };
  const typeChanged = () => {
    // The number of missing required attributes; the form keeps what the user typed.
    if (mode === 'edit') void queryClient.invalidateQueries({ queryKey: key });
  };
  const open = (href: string) => {
    void router.navigate({ href });
  };
  const channelName = (id: string) =>
    store.channels.find((channel) => channel.id === id)?.name ?? id;
  const ranges = Object.fromEntries(
    product.channel_listings.flatMap((listing) =>
      listing.price_min === null
        ? []
        : [
            [
              listing.channel,
              listing.price_min === listing.price_max || listing.price_max === null
                ? listing.price_min
                : `${listing.price_min} – ${listing.price_max}`,
            ],
          ],
    ),
  );
  const priced = new Set(
    product.variants.flatMap((variant) =>
      variant.channel_listings
        .filter((entry) => entry.price !== null)
        .map((entry) => entry.channel),
    ),
  );
  const singleVariant = !product.product_type.has_variants;
  const format = useFormat();
  const formatTime = (iso: string) => format.dateTime(iso);
  const canWrite = can(permissions, 'products:write');
  const stock = useProductStock(
    api,
    environmentId,
    product,
    mode === 'edit' && can(permissions, 'inventory:read'),
  ).stock;
  const issues = readinessIssues(product);
  const actions = useProductActions({
    client,
    product,
    base,
    canWrite,
    canPublish,
    canDelete: can(permissions, 'products:delete'),
    canAdjustStock: can(permissions, 'inventory:adjust'),
    onChanged: changed,
    onOpen: open,
    onHistory: () => {
      setHistory(true);
    },
  });
  const listHref = `${base}/products`;
  const back =
    mode === 'edit'
      ? { label: product.name, href: `${listHref}/${product.id}` }
      : { label: t(productMessages.title), href: listHref };
  const sections = [
    { id: 'general', label: t(m.cards.general) },
    { id: 'media', label: t(m.cards.media) },
    { id: 'variants', label: t(m.sections.variants) },
    { id: 'details', label: t(m.sections.details) },
    { id: 'seo', label: t(m.cards.seo) },
    { id: 'metadata', label: t(m.cards.metadata) },
  ];

  return (
    <SurfaceCanvas>
      <PageHeader
        title={t(mode === 'edit' ? m.editTitle : m.newTitle)}
        back={{
          ...back,
          onBack: () => {
            open(back.href);
          },
        }}
        actions={
          mode === 'edit' ? (
            <>
              {actions.lifecycleButton}
              {actions.menu}
            </>
          ) : null
        }
      >
        {mode === 'edit' ? (
          <>
            <StatusBadge tone={TONE[product.status]}>
              {t(productMessages.status[product.status])}
            </StatusBadge>
            <Popover
              trigger={
                <Button variant="ghost" size="sm" className="px-1">
                  <ReadinessBadge issues={issues} />
                  <ChevronDown aria-hidden="true" className="size-3.5" />
                </Button>
              }
            >
              <ReadinessList issues={issues} channelName={channelName} />
            </Popover>
          </>
        ) : (
          <span className="text-muted-fg">
            {t(m.fields.productTypeLabel, { type: product.product_type.name })}
          </span>
        )}
      </PageHeader>
      <nav
        aria-label={t(m.sections.label)}
        className="bg-bg border-border flex flex-wrap gap-1 border-b px-4 py-1.5"
      >
        {sections.map((section) => (
          <Button
            key={section.id}
            variant="ghost"
            size="sm"
            onClick={() => {
              document.getElementById(section.id)?.scrollIntoView({ block: 'start' });
            }}
          >
            {section.label}
          </Button>
        ))}
      </nav>
      <div className="flex flex-col gap-4 p-4 md:p-6">
        {mode === 'edit' ? actions.notices : null}
        <DetailForm
          detail={editor}
          writePermission="products:write"
          mode={mode}
          entity={t(productMessages.entity)}
          labelOf={(field) => FIELD_LABEL[field] ?? m.cards.general}
          formatWhen={formatTime}
        >
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="flex min-w-0 flex-col gap-4">
              <GeneralCard />
              <MediaCard client={client} product={product} onChanged={changed} />
              {attributes.status === 'ready' ? (
                <AttributeFields
                  name="attributes"
                  id="details"
                  section={{ hue: 'neutral', icon: Tag }}
                  title={t(m.sections.details)}
                  assignments={attributes.product}
                  empty={{
                    action: canEditType ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-fg px-1.5 underline"
                        onClick={() => {
                          setTypeDialog('edit');
                        }}
                      >
                        {t(m.attributes.editType)}
                      </Button>
                    ) : null,
                  }}
                  action={
                    canAddAttribute ? (
                      <Button
                        size="sm"
                        onClick={() => {
                          setTypeDialog('add');
                        }}
                      >
                        <Plus aria-hidden="true" className="size-3.5" />
                        {t(m.attributes.add)}
                      </Button>
                    ) : null
                  }
                  {...fields}
                />
              ) : (
                <AttributesFallback
                  status={attributes.status}
                  missing={product.missing_required_count}
                />
              )}
              {mode === 'create' && !singleVariant ? (
                <div className="flex flex-col gap-1 pt-2">
                  <h2 className="text-sm font-semibold">{t(m.create.firstVariantTitle)}</h2>
                  <p className="text-muted-fg text-sm">{t(m.create.variantsAfter)}</p>
                </div>
              ) : null}
              {singleVariant || mode === 'create' ? (
                <AttributeFields
                  name="variant.attributes"
                  section={{ hue: 'items', icon: Boxes }}
                  assignments={attributes.variant}
                  title={t(m.attributes.variantTitle)}
                  variantOptions={!singleVariant}
                  {...fields}
                />
              ) : null}
              {singleVariant || mode === 'create' ? (
                <SingleVariantCard
                  channels={store.channels}
                  canReadCost={canReadCost}
                  managed={priceManaged}
                  variant={{
                    id: defaultVariant(product)?.id ?? '',
                    name: mode === 'edit' ? (defaultVariant(product)?.display_name ?? '') : '',
                  }}
                  saved={mode === 'edit'}
                  stock={stock}
                  onChangeType={mode === 'edit' && canWrite ? actions.openChangeType : undefined}
                />
              ) : (
                <VariantsCard
                  stock={stock}
                  onEditType={
                    canEditType
                      ? () => {
                          setTypeDialog('edit');
                        }
                      : undefined
                  }
                  client={client}
                  product={product}
                  channels={store.channels}
                  canReadCost={canReadCost}
                  canWrite={can(permissions, 'products:write')}
                  priceManaged={priceManaged}
                  base={base}
                  onChanged={changed}
                  onOpen={open}
                />
              )}
              {mode === 'edit' && product.product_type.kind === 'bundle' ? (
                <BundleCard
                  client={client}
                  product={product}
                  channels={store.channels}
                  canWrite={can(permissions, 'products:write')}
                  canReadCost={canReadCost}
                  canReadStock={can(permissions, 'inventory:read')}
                  onChanged={() => {
                    // A price that follows the items was written to the channel listings.
                    void queryClient
                      .query({ ...productQuery(api, environmentId, product.id), staleTime: 0 })
                      .then((next) => {
                        editor.adoptPrices(next);
                        void queryClient.invalidateQueries({ queryKey: ['product.list'] });
                      });
                  }}
                />
              ) : null}
              <SeoCard slugEditable={mode === 'edit'} />
              <MetadataCard />
            </div>
            <aside className="flex min-w-0 flex-col gap-4">
              <AvailabilityCard
                channels={store.channels}
                timeZone={store.timeZone}
                canPublish={canPublish}
                ranges={ranges}
                priced={priced}
              />
              <OrganizationCard
                client={api}
                environmentId={environmentId}
                permissions={permissions}
                productType={product.product_type.name}
                onChangeType={mode === 'edit' && canWrite ? actions.openChangeType : undefined}
              />
              {stock ? <InventoryCard stock={stock} base={base} /> : null}
            </aside>
          </div>
          {typeDialog === 'add' && attributes.type ? (
            <AddAttributeDialog
              type={attributes.type}
              client={client}
              groups={attributes.groups}
              context={fields.context}
              canCreate={can(permissions, 'attributes:write')}
              onClose={() => {
                setTypeDialog(null);
              }}
              onAdded={typeChanged}
            />
          ) : null}
          {typeDialog === 'edit' && attributes.type ? (
            <EditTypeAttributesDialog
              type={attributes.type}
              client={client}
              groups={attributes.groups}
              timeZone={store.timeZone}
              permissions={permissions}
              canCreateAttribute={can(permissions, 'attributes:write')}
              onClose={() => {
                setTypeDialog(null);
              }}
              onChanged={typeChanged}
            />
          ) : null}
        </DetailForm>
      </div>
      {mode === 'edit' ? actions.dialogs : null}
      {mode === 'edit' ? (
        <HistoryPanel
          open={history}
          onOpenChange={setHistory}
          api={client}
          entityType="product"
          entityId={product.id}
          formatTime={formatTime}
        />
      ) : null}
    </SurfaceCanvas>
  );
}

/** `/products/$productId/edit`. */
export function ProductEditorPage({ productId }: { productId: string }) {
  const router = useRouter();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const { data } = useSuspenseQuery(productQuery(api, environmentId, productId));
  // Another product starts a new form (the hook keeps the first resource it saw).
  return <ProductEditor key={data.id} product={data} mode="edit" />;
}
