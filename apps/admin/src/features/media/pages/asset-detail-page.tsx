import { callOperation } from '@commerce/api-client';
import { assetPreviewUrls, type Asset } from '@commerce/contracts';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { FileText } from 'lucide-react';
import { useAccess } from '../../../shared/access';
import { KeyValue, KeyValueList, SectionCard } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import {
  Button,
  ErrorPanel,
  PageHeader,
  Skeleton,
  SkeletonRegion,
  Tabs,
  TabsList,
  TabsTrigger,
} from '../../../shared/ui';
import { dashboardContextQuery } from '../../dashboard';
import { useState } from 'react';
import { assetQuery, mediaSettingsQuery } from '../api/queries';
import { StatusPill, useAssetSize } from '../components/asset-badges';
import { AssetForm } from '../components/asset-form';
import { AssetThumb } from '../components/asset-thumb';
import { DeleteDialog } from '../components/delete-dialog';
import { RightsTab, TranslationsTab, UsageTab, VersionsTab } from '../components/detail-tabs';
import { FocalPointEditor } from '../components/focal-point-editor';
import { ReplaceDialog } from '../components/replace-dialog';
import { useMediaApi, useStoreBase } from '../hooks/use-media-api';
import { DETAIL_TABS, type DetailTab } from '../lib/library';
import { mediaMessages as m } from '../lib/messages';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/media/$assetId');
const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

/** `/media/{id}` (F09 §12.2): header actions, status banner and the detail tabs. */
export function AssetDetailPage({ assetId }: { assetId: string }) {
  const api = useMediaApi();
  const asset = useQuery({
    ...assetQuery(api, assetId),
    // §12.2: a processing asset is read again every 3 s until the pipeline is done.
    refetchInterval: (query) => (query.state.data?.status === 'processing' ? 3000 : false),
  });
  if (asset.isError) {
    return (
      <ErrorPanel
        error={asset.error}
        onRetry={() => {
          void asset.refetch();
        }}
      />
    );
  }
  if (!asset.data) return <AssetDetailPending />;
  return <AssetDetail asset={asset.data} />;
}

/** The page while the asset is pending: header, tabs, the preview with its facts, and the form. */
function AssetDetailPending() {
  const t = useT();
  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader title="">
        <Skeleton className="h-4 w-40" />
      </PageHeader>
      <div className="border-border border-b px-4 py-2">
        <Skeleton className="h-8 w-96 max-w-full rounded-md" />
      </div>
      <div className="grid gap-6 p-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex flex-col gap-4">
          <Skeleton className="aspect-video w-full rounded-lg" />
          <SectionCard hue="invoice" icon={FileText} title={t(m.fileFacts)} loading />
        </div>
        <FormSkeleton />
      </div>
    </div>
  );
}

function FormSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      {[0, 1, 2].map((index) => (
        <div key={index} className="flex flex-col gap-1">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-8 w-full rounded-md" />
        </div>
      ))}
    </div>
  );
}

function AssetDetail({ asset }: { asset: Asset }) {
  const t = useT();
  const format = useFormat();
  const size = useAssetSize();
  const router = useRouter();
  const api = useMediaApi();
  const base = useStoreBase();
  const access = useAccess();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { environmentId } = storeRoute.useRouteContext();
  const { data: context } = useSuspenseQuery(
    dashboardContextQuery(router.options.context.api, environmentId),
  );
  const settings = useQuery(mediaSettingsQuery(api));
  const [dialog, setDialog] = useState<'replace' | 'delete' | null>(null);
  const tab: DetailTab = search.tab ?? 'preview';
  const trashed = asset.deleted_at !== null;
  const canWrite = !trashed && access.can('assets:write');
  const canDelete = !trashed && access.can('assets:delete');
  const large = useQuery({
    queryKey: [assetPreviewUrls.name, api, asset.id, asset.delivery_rev, 'pdp_main'] as const,
    queryFn: () => callOperation(api, assetPreviewUrls, { ids: [asset.id], preset: 'pdp_main' }),
    enabled: asset.kind === 'image' && asset.status === 'ready',
  });
  const url = large.data?.items[0]?.url ?? undefined;
  const locales = context.content_locales.filter((locale) => locale !== context.default_locale);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title={asset.name}
        actions={
          <>
            {canWrite ? (
              <Button
                onClick={() => {
                  setDialog('replace');
                }}
              >
                {t(m.replaceFile)}
              </Button>
            ) : null}
            {canDelete ? (
              <Button
                variant="danger-outline"
                onClick={() => {
                  setDialog('delete');
                }}
              >
                {t(m.bulkDelete)}
              </Button>
            ) : null}
          </>
        }
      >
        <a
          href={`${base}/media`}
          className="text-muted-fg text-sm underline"
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey) return;
            event.preventDefault();
            void router.navigate({ href: `${base}/media` });
          }}
        >
          {t(m.backToLibrary)}
        </a>
        <StatusPill asset={asset} />
      </PageHeader>
      {asset.status === 'processing' ? (
        <p role="status" className="bg-info-bg text-info-fg px-4 py-2 text-sm">
          {t(m.processingBanner)}
        </p>
      ) : null}
      {asset.status === 'failed' ? (
        <p role="alert" className="bg-bad-bg text-bad-fg px-4 py-2 text-sm">
          {t(m.failedBanner, { message: asset.failure_message ?? asset.failure_code ?? '' })}
        </p>
      ) : null}
      {asset.status === 'quarantined' ? (
        <p role="alert" className="bg-bad-bg text-bad-fg px-4 py-2 text-sm">
          {t(m.quarantinedBanner)}
        </p>
      ) : null}
      <div className="border-border border-b px-4 py-2">
        <Tabs
          value={tab}
          onValueChange={(value) => {
            void navigate({
              search: { tab: value === 'preview' ? undefined : (value as DetailTab) },
            });
          }}
        >
          <TabsList>
            {DETAIL_TABS.map((key) => (
              <TabsTrigger key={key} value={key}>
                {t(m.tabs[key])}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        {tab === 'preview' ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="flex flex-col gap-4">
              {large.isLoading ? (
                <SkeletonRegion>
                  <Skeleton className="aspect-video w-full rounded-lg" />
                </SkeletonRegion>
              ) : asset.kind === 'image' && asset.status === 'ready' ? (
                <FocalPointEditor
                  key={`${asset.id}:${String(asset.version)}`}
                  api={api}
                  asset={asset}
                  url={url}
                  canWrite={canWrite}
                />
              ) : (
                <AssetThumb asset={asset} url={url} className="aspect-video w-full" />
              )}
              <SectionCard hue="invoice" icon={FileText} title={t(m.fileFacts)}>
                <KeyValueList>
                  <KeyValue label={t(m.kind)}>{t(m.kinds[asset.kind])}</KeyValue>
                  <KeyValue label={t(m.mime)} mono>
                    {asset.mime_type ?? ''}
                  </KeyValue>
                  <KeyValue label={t(m.originalFilename)}>
                    <span className="break-all">{asset.original_filename ?? ''}</span>
                  </KeyValue>
                  <KeyValue label={t(m.size)} mono>
                    {asset.bytes === null ? '' : format.bytes(asset.bytes)}
                  </KeyValue>
                  <KeyValue label={t(m.dimensionsLabel)} mono>
                    {size(asset)}
                  </KeyValue>
                  <KeyValue label={t(m.uploadedAt)}>
                    {asset.uploaded_at ? format.dateTime(asset.uploaded_at) : ''}
                  </KeyValue>
                  <KeyValue label={t(m.folder)}>{asset.folder?.path ?? t(m.root)}</KeyValue>
                  <KeyValue label={t(m.usedIn)} mono>
                    {t(m.usedCount, { count: asset.usage_count })}
                  </KeyValue>
                  <KeyValue label={t(m.checksum)} mono>
                    <span className="text-xs break-all">{asset.checksum_sha256 ?? ''}</span>
                  </KeyValue>
                  {asset.dominant_colors && asset.dominant_colors.length > 0 ? (
                    <KeyValue label={t(m.dominantColors)}>
                      <span className="flex flex-wrap justify-end gap-1">
                        {asset.dominant_colors.map((color) => (
                          <span
                            key={color.hex}
                            className="border-border num inline-flex items-center gap-1 rounded border px-1 text-xs"
                          >
                            <span
                              aria-hidden
                              className="size-3 rounded-sm"
                              style={{ backgroundColor: color.hex }}
                            />
                            {color.hex}
                          </span>
                        ))}
                      </span>
                    </KeyValue>
                  ) : null}
                </KeyValueList>
              </SectionCard>
              {asset.metadata_stripped ? (
                <p className="text-muted-fg text-xs">{t(m.gpsRemoved)}</p>
              ) : null}
            </div>
            <AssetForm
              key={`${asset.id}:${String(asset.version)}`}
              api={api}
              asset={asset}
              canWrite={canWrite}
            />
          </div>
        ) : null}
        {tab === 'translations' ? (
          <TranslationsTab api={api} asset={asset} canWrite={canWrite} locales={locales} />
        ) : null}
        {tab === 'usage' ? <UsageTab api={api} asset={asset} canWrite={canWrite} /> : null}
        {tab === 'versions' ? <VersionsTab api={api} asset={asset} canWrite={canWrite} /> : null}
        {tab === 'rights' ? (
          <RightsTab
            key={`${asset.id}:${String(asset.version)}`}
            api={api}
            asset={asset}
            canWrite={canWrite}
          />
        ) : null}
      </div>
      {dialog === 'replace' ? (
        <ReplaceDialog
          asset={asset}
          versionDays={settings.data?.version_retention_days ?? 30}
          onClose={() => {
            setDialog(null);
          }}
        />
      ) : null}
      {dialog === 'delete' ? (
        <DeleteDialog
          api={api}
          assets={[asset]}
          trashDays={settings.data?.trash_retention_days ?? 30}
          onClose={(deleted) => {
            setDialog(null);
            if (deleted) void router.navigate({ href: `${base}/media` });
          }}
        />
      ) : null}
    </div>
  );
}
