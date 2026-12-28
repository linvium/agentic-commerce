import type { ApiClientOptions } from '@commerce/api-client';
import type { Asset } from '@commerce/contracts';
import { FileText, X } from 'lucide-react';
import { KeyValue, KeyValueList, SectionCard } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { Button } from '../../../shared/ui';
import { mediaMessages as m } from '../lib/messages';
import { StatusPill, useAssetSize } from './asset-badges';
import { AssetForm } from './asset-form';
import { AssetThumb } from './asset-thumb';

type AssetDrawerProps = {
  api: ApiClientOptions;
  asset: Asset;
  preview: string | undefined;
  canWrite: boolean;
  canDelete: boolean;
  onClose: () => void;
  onOpen: () => void;
  onDelete: () => void;
};

/** The right pane of the library (§12.1, 420 px): the condensed detail of one asset. */
export function AssetDrawer({
  api,
  asset,
  preview,
  canWrite,
  canDelete,
  onClose,
  onOpen,
  onDelete,
}: AssetDrawerProps) {
  const t = useT();
  const format = useFormat();
  const size = useAssetSize();
  return (
    <aside
      aria-label={t(m.details)}
      className="border-border flex w-[26.25rem] shrink-0 flex-col gap-3 overflow-auto border-l p-4"
    >
      <div className="flex items-start gap-2">
        <h2 className="min-w-0 flex-1 text-sm font-semibold break-words">{asset.name}</h2>
        <Button size="icon" variant="ghost" aria-label={t(m.closeDrawer)} onClick={onClose}>
          <X className="size-4" />
        </Button>
      </div>
      <AssetThumb asset={asset} url={preview} className="aspect-[4/3] w-full" />
      <StatusPill asset={asset} />
      <SectionCard hue="invoice" icon={FileText} title={t(m.fileFacts)} className="shrink-0">
        <KeyValueList>
          <KeyValue label={t(m.kind)}>{t(m.kinds[asset.kind])}</KeyValue>
          <KeyValue label={t(m.dimensionsLabel)} mono>
            {size(asset)}
          </KeyValue>
          <KeyValue label={t(m.size)} mono>
            {asset.bytes === null ? '' : format.bytes(asset.bytes)}
          </KeyValue>
          <KeyValue label={t(m.usedIn)} mono>
            {t(m.usedCount, { count: asset.usage_count })}
          </KeyValue>
        </KeyValueList>
      </SectionCard>
      <AssetForm
        key={`${asset.id}:${String(asset.version)}`}
        api={api}
        asset={asset}
        canWrite={asset.deleted_at === null ? canWrite : false}
        compact
      />
      <div className="border-border mt-auto flex gap-2 border-t pt-3">
        <Button onClick={onOpen}>{t(m.openDetail)}</Button>
        {canDelete && asset.deleted_at === null ? (
          <Button variant="danger-outline" className="ml-auto" onClick={onDelete}>
            {t(m.bulkDelete)}
          </Button>
        ) : null}
      </div>
    </aside>
  );
}
