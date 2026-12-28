import { assetFolderList, assetList, mediaSettingsGet, type Asset } from '@commerce/contracts';
import { callOperation, operationQueryOptions, type ApiClientOptions } from '@commerce/api-client';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, FileText, Search, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useT } from '../i18n';
import { preferencesQuery, savePreference } from '../preferences/queries';
import { Button } from '../ui/button';
import { Checkbox } from '../ui/checkbox';
import { cn } from '../ui/cn';
import { PageDialog, PageDialogHeader } from '../ui/dialog';
import { DropZone } from '../ui/drop-zone';
import { Input } from '../ui/input';
import { Select } from '../ui/select';
import { Skeleton, SkeletonRegion } from '../ui/skeleton';
import { ErrorPanel } from '../ui/state-panels';
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs';
import { Tooltip } from '../ui/tooltip';
import {
  UploadRow,
  kindOfFile,
  precheckFile,
  usePreviews,
  useProblemText,
  useUploadQueue,
  useUploads,
  type UploadItem,
} from '../uploads';
import { inputMessages as m } from './messages';
import { useDebounced } from './use-debounced';

type AssetKind = Asset['kind'];
type Visibility = 'public' | 'private' | 'any';
type Tab = 'library' | 'upload' | 'recent';

/** F09 §12.5 props; the names follow the admin's camelCase. */
type AssetPickerProps = {
  api: ApiClientOptions;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The chosen assets in tray order; alt overrides are keyed by asset id when the host allows them. */
  onConfirm: (assets: Asset[], altOverrides: Record<string, string>) => void;
  /** Kinds the host field accepts; the library is filtered to them. */
  acceptKinds?: readonly AssetKind[];
  /** Further restricts by MIME type (`image/*` patterns allowed). */
  acceptMime?: readonly string[];
  /** Images narrower or lower than this cannot be chosen. */
  minWidth?: number;
  minHeight?: number;
  /** Selection bounds: at least `min` (1 by default), at most `max` (1 by default). */
  min?: number;
  max?: number;
  /** §12.5: `public` by default; digital content asks for `private`. */
  visibility?: Visibility;
  /** Uploads in the picker land here; the library opens on it. */
  defaultFolderId?: string;
  /** Shows the Upload tab (when the store dashboard has an upload queue). */
  allowUpload?: boolean;
  /** Pre-selected asset ids, in order. */
  initialSelection?: readonly string[];
  /** Lets the host field edit alt text for the chosen asset. */
  allowAltOverride?: boolean;
};

type Rules = {
  acceptKinds?: readonly AssetKind[] | undefined;
  acceptMime?: readonly string[] | undefined;
  minWidth?: number | undefined;
  minHeight?: number | undefined;
  visibility?: Visibility | undefined;
};

export type AssetProblem = 'kind' | 'width' | 'height' | 'private' | 'public' | 'failed';

const KIND_FILTERS: { value: '' | AssetKind; message: typeof m.assetKindAll }[] = [
  { value: '', message: m.assetKindAll },
  { value: 'image', message: m.assetKindImage },
  { value: 'video', message: m.assetKindVideo },
  { value: 'document', message: m.assetKindDocument },
];

const PAGE_SIZE = 40;
const TILE_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3';
const RECENT_KEY = 'media.picker_recent';
const RECENT_MAX = 50;

function mimeMatches(mime: string, patterns: readonly string[]): boolean {
  return patterns.some(
    (pattern) =>
      pattern === '*/*' ||
      pattern === mime ||
      (pattern.endsWith('/*') && mime.startsWith(pattern.slice(0, -1))),
  );
}

/** Why an asset cannot be picked under the host field's rules, or null (§12.5 disabled reasons). */
export function assetProblem(asset: Asset, rules: Rules): AssetProblem | null {
  if (asset.status === 'failed' || asset.status === 'quarantined') return 'failed';
  if (rules.acceptKinds && !rules.acceptKinds.includes(asset.kind)) return 'kind';
  if (rules.acceptMime && rules.acceptMime.length > 0) {
    if (!mimeMatches(asset.mime_type ?? '', rules.acceptMime)) return 'kind';
  }
  if (rules.visibility === 'public' && asset.visibility === 'private') return 'private';
  if (rules.visibility === 'private' && asset.visibility === 'public') return 'public';
  if (asset.kind === 'image' && asset.width !== null) {
    if (rules.minWidth !== undefined && asset.width < rules.minWidth) return 'width';
  }
  if (asset.kind === 'image' && asset.height !== null) {
    if (rules.minHeight !== undefined && asset.height < rules.minHeight) return 'height';
  }
  return null;
}

/** Whether the host field would take the file as an asset; asked before it is uploaded. */
function fileFits(file: File, rules: Rules): boolean {
  // A type the browser does not know is left to the server.
  if (file.type === '') return true;
  if (rules.acceptMime && rules.acceptMime.length > 0) {
    return mimeMatches(file.type, rules.acceptMime);
  }
  return !rules.acceptKinds || rules.acceptKinds.includes(kindOfFile(file));
}

/**
 * The shared asset picker (F09 §12.5, F25 12.11), a page over the page: Library, Upload and Recent tabs, an ordered
 * selection tray with reorder and remove, disabled-reason tooltips and the host field's rules.
 * It returns assets; the owning module writes the usage when it saves (§8.9).
 */
export function AssetPicker(props: AssetPickerProps) {
  return (
    <PageDialog open={props.open} onOpenChange={props.onOpenChange}>
      {/* Mounted only while the dialog is, so a reopened picker starts afresh. */}
      <PickerBody {...props} />
    </PageDialog>
  );
}

function PickerBody({
  api,
  onOpenChange,
  onConfirm,
  acceptKinds,
  acceptMime,
  minWidth,
  minHeight,
  min = 1,
  max = 1,
  visibility = 'public',
  defaultFolderId,
  allowUpload = true,
  initialSelection = [],
  allowAltOverride = false,
}: AssetPickerProps) {
  const t = useT();
  const queryClient = useQueryClient();
  const queue = useUploadQueue();
  const uploads = useUploads();
  const rules: Rules = { acceptKinds, acceptMime, minWidth, minHeight, visibility };
  const environmentId = api.environmentId;
  const [tab, setTab] = useState<Tab>('library');
  const [order, setOrder] = useState<readonly string[]>(initialSelection);
  const [dismissed, setDismissed] = useState<readonly string[]>([]);
  const [known, setKnown] = useState<Readonly<Record<string, Asset>>>({});
  const [uploadIds, setUploadIds] = useState<readonly string[]>([]);
  const [alts, setAlts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  // Assets created by this picker's uploads are selected as soon as they have an id (§12.5).
  const uploaded = uploads
    .filter((item) => uploadIds.includes(item.id) && item.state !== 'canceled')
    .flatMap((item) => {
      const id = item.assetId ?? item.duplicateOf;
      return id === null || item.state === 'failed' ? [] : [id];
    });
  const combined = [
    ...order,
    ...uploaded.filter((id) => !order.includes(id) && !dismissed.includes(id)),
  ];
  const selection = max === 1 ? combined.slice(-1) : combined.slice(0, max);

  // Assets the picker has not seen in a list yet: the initial selection and fresh uploads.
  const unresolved = selection.filter((id) => known[id] === undefined);
  const resolved = useQuery({
    ...operationQueryOptions(api, assetList, { ids: unresolved, first: 100 }),
    enabled: unresolved.length > 0,
  });
  const lookup: Record<string, Asset> = { ...known };
  for (const asset of resolved.data?.items ?? []) lookup[asset.id] ??= asset;
  const chosen = selection.flatMap((id) => {
    const asset = lookup[id];
    return asset ? [asset] : [];
  });
  const previews = usePreviews(api, chosen);

  const lower = Math.max(min, 1);
  const ready = chosen.length === selection.length && selection.length >= lower;

  function remember(assets: readonly Asset[]) {
    const next = { ...known };
    for (const asset of assets) next[asset.id] = asset;
    setKnown(next);
  }

  function problemText(problem: AssetProblem): string {
    switch (problem) {
      case 'kind':
        return t(m.assetWrongKind);
      case 'width':
        return t(m.assetTooSmall, { width: minWidth ?? 0 });
      case 'height':
        return t(m.assetTooShort, { height: minHeight ?? 0 });
      case 'private':
        return t(m.assetPrivate);
      case 'public':
        return t(m.assetPublic);
      case 'failed':
        return t(m.assetFailed);
    }
  }

  function toggle(asset: Asset) {
    remember([asset]);
    if (selection.includes(asset.id)) {
      setOrder(selection.filter((id) => id !== asset.id));
      setDismissed([...dismissed, asset.id]);
      setNotice(null);
      return;
    }
    const problem = assetProblem(asset, rules);
    if (problem !== null) {
      setNotice(problemText(problem));
      return;
    }
    if (max === 1) {
      setOrder([asset.id]);
      setDismissed([...dismissed, ...selection]);
    } else if (selection.length >= max) {
      setNotice(t(m.assetMax, { max }));
      return;
    } else {
      setOrder([...selection, asset.id]);
    }
    setNotice(null);
  }

  function move(index: number, to: number) {
    if (to < 0 || to >= selection.length) return;
    const next = [...selection];
    const [item] = next.splice(index, 1);
    if (item === undefined) return;
    next.splice(to, 0, item);
    setOrder(next);
  }

  function remove(id: string) {
    setOrder(selection.filter((item) => item !== id));
    setDismissed([...dismissed, id]);
  }

  async function insert() {
    if (selection.length < lower) {
      setNotice(t(m.assetMin, { min: lower }));
      return;
    }
    const overrides = Object.fromEntries(
      chosen.flatMap((asset) => {
        const override = alts[asset.id];
        return override === undefined ? [] : [[asset.id, override] as const];
      }),
    );
    onConfirm(chosen, overrides);
    onOpenChange(false);
    if (environmentId !== undefined) {
      const current = queryClient.getQueryData(
        preferencesQuery(api, environmentId, [RECENT_KEY]).queryKey,
      );
      const before = Array.isArray(current?.values[RECENT_KEY])
        ? (current.values[RECENT_KEY] as string[])
        : [];
      const recent = [...selection, ...before.filter((id) => !selection.includes(id))].slice(
        0,
        RECENT_MAX,
      );
      // Best effort: the Recent tab is a convenience; a failed write must not undo the pick.
      await savePreference(api, environmentId, queryClient, RECENT_KEY, recent).catch(
        () => undefined,
      );
    }
  }

  const focused = chosen[chosen.length - 1];
  const showUpload = allowUpload && queue !== null;
  const tile = (asset: Asset, url: string | undefined): ReactNode => {
    const problem = assetProblem(asset, rules);
    const isSelected = selection.includes(asset.id);
    const button = (
      <button
        type="button"
        aria-pressed={isSelected}
        aria-disabled={problem !== null}
        aria-label={t(m.assetSelect, { name: asset.name })}
        className={cn(
          'border-border hover:bg-subtle flex w-full flex-col gap-1 rounded-md border p-1.5 text-left',
          isSelected && 'glow-selected border-accent',
          problem !== null && 'opacity-50',
        )}
        onClick={() => {
          toggle(asset);
        }}
      >
        <span className="bg-subtle flex aspect-square items-center justify-center overflow-hidden rounded">
          <Thumb asset={asset} url={url} />
        </span>
        <span className="truncate text-xs">{asset.name}</span>
      </button>
    );
    return problem === null ? button : <Tooltip content={problemText(problem)}>{button}</Tooltip>;
  };

  const focusedPreview = focused === undefined ? undefined : previews.get(focused.id);
  const mine = uploads.filter((item) => uploadIds.includes(item.id));
  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onDragOver={(event) => {
        // A file dragged over any tab goes to the drop zone; dropped beside it, it opens nothing.
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        if (showUpload && tab !== 'upload') setTab('upload');
      }}
      onDrop={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
    >
      <PageDialogHeader title={t(m.assetPickerTitle)}>
        <Tabs
          value={tab}
          onValueChange={(next) => {
            setTab(next as Tab);
          }}
        >
          <TabsList aria-label={t(m.assetTabs)}>
            <TabsTrigger value="library">{t(m.assetTabLibrary)}</TabsTrigger>
            {showUpload ? <TabsTrigger value="upload">{t(m.assetTabUpload)}</TabsTrigger> : null}
            {environmentId === undefined ? null : (
              <TabsTrigger value="recent">{t(m.assetTabRecent)}</TabsTrigger>
            )}
          </TabsList>
        </Tabs>
      </PageDialogHeader>
      <div className="flex min-h-0 flex-1 max-md:flex-col">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {tab === 'library' ? (
            <LibraryTab
              api={api}
              acceptKinds={acceptKinds}
              defaultFolderId={defaultFolderId}
              renderTile={tile}
            />
          ) : null}
          {tab === 'upload' && showUpload ? (
            <UploadTab
              api={api}
              max={max}
              rules={rules}
              folderId={defaultFolderId}
              visibility={visibility === 'private' ? 'private' : 'public'}
              items={mine}
              onStarted={(ids) => {
                setUploadIds([...uploadIds, ...ids]);
              }}
            />
          ) : null}
          {tab === 'recent' && environmentId !== undefined ? (
            <RecentTab api={api} environmentId={environmentId} renderTile={tile} />
          ) : null}
        </div>
        {focused ? (
          <aside
            aria-label={t(m.assetDetails)}
            className="border-border flex w-72 shrink-0 flex-col gap-3 overflow-auto border-l p-4 text-sm max-md:hidden"
          >
            <span className="bg-subtle flex aspect-square shrink-0 items-center justify-center overflow-hidden rounded-lg">
              <Thumb asset={focused} url={focusedPreview} contain />
            </span>
            <p className="font-medium break-words">{focused.name}</p>
            <p className="text-muted-fg num">
              {focused.width !== null && focused.height !== null
                ? `${String(focused.width)} × ${String(focused.height)}`
                : (focused.mime_type ?? '')}
            </p>
            <p className="text-muted-fg text-xs">
              {t(m.assetUsage, { count: focused.usage_count })}
            </p>
            {allowAltOverride ? (
              <label className="flex flex-col gap-1 text-xs">
                {t(m.assetAlt)}
                <Input
                  value={alts[focused.id] ?? focused.alt ?? ''}
                  onChange={(event) => {
                    setAlts({ ...alts, [focused.id]: event.target.value });
                  }}
                />
              </label>
            ) : null}
          </aside>
        ) : null}
      </div>
      <footer className="border-border flex shrink-0 items-center gap-4 border-t px-4 py-3 max-md:flex-col max-md:items-stretch">
        <section aria-label={t(m.assetTray)} className="min-w-0 flex-1">
          {selection.length === 0 ? (
            <p className="text-muted-fg text-sm">{t(m.assetTrayEmpty)}</p>
          ) : (
            <ol className="flex gap-2 overflow-x-auto">
              {selection.map((id, index) => {
                const asset = lookup[id];
                const name = asset?.name ?? id;
                return (
                  <li
                    key={id}
                    draggable={selection.length > 1}
                    className="border-border flex w-56 shrink-0 items-center gap-2 rounded-lg border p-1.5"
                    onDragStart={(event) => {
                      event.dataTransfer.setData('text/x-asset-index', String(index));
                    }}
                    onDragOver={(event) => {
                      event.preventDefault();
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      const from = event.dataTransfer.getData('text/x-asset-index');
                      if (from !== '') move(Number(from), index);
                    }}
                  >
                    <span className="bg-subtle flex size-10 shrink-0 items-center justify-center overflow-hidden rounded">
                      {asset ? <Thumb asset={asset} url={previews.get(id)} /> : null}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs">{name}</span>
                    <span className="flex shrink-0">
                      {selection.length > 1 ? (
                        <>
                          <TrayButton
                            label={t(m.assetMoveEarlier, { name })}
                            disabled={index === 0}
                            onClick={() => {
                              move(index, index - 1);
                            }}
                          >
                            <ChevronLeft className="size-3.5" aria-hidden />
                          </TrayButton>
                          <TrayButton
                            label={t(m.assetMoveLater, { name })}
                            disabled={index === selection.length - 1}
                            onClick={() => {
                              move(index, index + 1);
                            }}
                          >
                            <ChevronRight className="size-3.5" aria-hidden />
                          </TrayButton>
                        </>
                      ) : null}
                      <TrayButton
                        label={t(m.assetRemove, { name })}
                        onClick={() => {
                          remove(id);
                        }}
                      >
                        <X className="size-3.5" aria-hidden />
                      </TrayButton>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
        <div className="flex shrink-0 items-center justify-end gap-2">
          <p role="status" className="text-bad-fg max-w-64 text-xs">
            {notice}
          </p>
          {max > 1 ? (
            <span className="text-muted-fg num">
              {t(m.assetCount, { count: selection.length, max })}
            </span>
          ) : null}
          <Button
            onClick={() => {
              onOpenChange(false);
            }}
          >
            {t(m.assetCancel)}
          </Button>
          <Button
            variant="primary"
            disabled={!ready}
            onClick={() => {
              void insert();
            }}
          >
            {t(m.assetChoose, { count: selection.length })}
          </Button>
        </div>
      </footer>
    </div>
  );
}

function TrayButton({
  label,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      className="hover:bg-subtle flex size-6 items-center justify-center rounded-md disabled:opacity-40"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Thumb({
  asset,
  url,
  contain = false,
}: {
  asset: Asset;
  url: string | undefined;
  /** The whole image, not a square crop of it. */
  contain?: boolean;
}) {
  const src = url ?? asset.placeholder.lqip_data_uri ?? undefined;
  return src === undefined ? (
    <FileText className="text-muted-fg size-6" aria-hidden />
  ) : (
    <img
      src={src}
      alt=""
      className={cn('size-full', contain ? 'object-contain' : 'object-cover')}
    />
  );
}

type ListTabProps = {
  api: ApiClientOptions;
  renderTile: (asset: Asset, url: string | undefined) => ReactNode;
};

function AssetTiles({
  api,
  items,
  renderTile,
}: {
  api: ApiClientOptions;
  items: readonly Asset[];
  renderTile: ListTabProps['renderTile'];
}) {
  const t = useT();
  const previews = usePreviews(api, items);
  return (
    <ul aria-label={t(m.assetGrid)} className={TILE_GRID}>
      {items.map((asset) => (
        <li key={asset.id}>{renderTile(asset, previews.get(asset.id))}</li>
      ))}
    </ul>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="text-muted-fg flex flex-1 items-center justify-center text-center text-sm">
      {text}
    </p>
  );
}

/** The grid while its first page is pending. */
function TilesSkeleton() {
  return (
    <SkeletonRegion className={TILE_GRID}>
      {Array.from({ length: 12 }, (_, index) => (
        <div key={index} className="border-border flex flex-col gap-1 rounded-md border p-1.5">
          <Skeleton className="aspect-square w-full rounded" />
          <Skeleton className="h-3 w-24" />
        </div>
      ))}
    </SkeletonRegion>
  );
}

function LibraryTab({
  api,
  acceptKinds,
  defaultFolderId,
  renderTile,
}: ListTabProps & {
  acceptKinds: readonly AssetKind[] | undefined;
  defaultFolderId: string | undefined;
}) {
  const t = useT();
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<'' | AssetKind>(
    acceptKinds?.length === 1 ? (acceptKinds[0] ?? '') : '',
  );
  const [folder, setFolder] = useState(defaultFolderId ?? '');
  const [unused, setUnused] = useState(false);
  const debounced = useDebounced(search.trim(), 250);

  const folders = useQuery(
    operationQueryOptions(api, assetFolderList, { first: 100, recursive: true }),
  );
  const kinds = kind === '' ? (acceptKinds ?? []) : [kind];
  const filter = JSON.stringify({
    and: [
      { status: { nin: ['failed', 'quarantined'] } },
      ...(kinds.length === 0 ? [] : [{ kind: { in: kinds } }]),
    ],
  });
  const assets = useInfiniteQuery({
    queryKey: ['asset-picker', api, filter, debounced, folder, unused],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      return callOperation(
        api,
        assetList,
        {
          first: PAGE_SIZE,
          filter,
          ...(debounced === '' ? {} : { search: debounced }),
          ...(folder === '' ? {} : { folder_id: folder, include_subfolders: true }),
          ...(unused ? { is_used: false } : {}),
          ...(pageParam === undefined ? {} : { after: pageParam }),
        },
        { signal },
      );
    },
    getNextPageParam: (last) =>
      last.page_info.has_next_page ? (last.page_info.end_cursor ?? undefined) : undefined,
  });
  const items = assets.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <>
      <div className="border-border flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
        <span className="relative w-64 max-md:w-full">
          <Search
            aria-hidden="true"
            className="text-muted-fg pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
          />
          <Input
            type="search"
            // eslint-disable-next-line jsx-a11y/no-autofocus -- FE-48: the picker opens on its search
            autoFocus
            aria-label={t(m.assetSearch)}
            placeholder={t(m.assetSearch)}
            className="pl-8"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
          />
        </span>
        {/* The fields fill their place, so the place has the width. */}
        <span className="w-40 max-md:flex-1">
          <Select
            aria-label={t(m.assetKind)}
            value={kind}
            onValueChange={(next) => {
              setKind(next as '' | AssetKind);
            }}
            options={KIND_FILTERS.filter(
              (option) => option.value === '' || !acceptKinds || acceptKinds.includes(option.value),
            ).map((option) => ({ value: option.value, label: t(option.message) }))}
          />
        </span>
        <span className="w-56 max-md:flex-1">
          <Select
            aria-label={t(m.assetFolder)}
            value={folder}
            onValueChange={setFolder}
            options={[
              { value: '', label: t(m.assetFolderAll) },
              ...(folders.data?.items ?? []).map((item) => ({
                value: item.id,
                label: item.path_names,
              })),
            ]}
          />
        </span>
        <label className="flex items-center gap-2 pl-1 text-sm">
          <Checkbox
            checked={unused}
            onCheckedChange={(checked) => {
              setUnused(checked);
            }}
          />
          {t(m.assetUnused)}
        </label>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-auto p-4">
        {assets.isError ? (
          <ErrorPanel
            error={assets.error}
            onRetry={() => {
              void assets.refetch();
            }}
          />
        ) : assets.isPending ? (
          <TilesSkeleton />
        ) : items.length === 0 ? (
          <Empty text={t(m.assetEmpty)} />
        ) : (
          <AssetTiles api={api} items={items} renderTile={renderTile} />
        )}
        {assets.hasNextPage ? (
          <div className="flex justify-center py-3">
            <Button
              disabled={assets.isFetchingNextPage}
              onClick={() => {
                void assets.fetchNextPage();
              }}
            >
              {t(m.assetLoadMore)}
            </Button>
          </div>
        ) : null}
      </div>
    </>
  );
}

function RecentTab({ api, environmentId, renderTile }: ListTabProps & { environmentId: string }) {
  const t = useT();
  const preference = useQuery(preferencesQuery(api, environmentId, [RECENT_KEY]));
  const stored = preference.data?.values[RECENT_KEY];
  const ids = Array.isArray(stored) ? (stored as string[]).slice(0, RECENT_MAX) : [];
  const assets = useQuery({
    queryKey: ['asset-picker', api, 'recent', ids],
    queryFn: async ({ signal }) => {
      const page = await callOperation(api, assetList, { ids, first: 100 }, { signal });
      // The preference holds the order (newest first); the list answers in its own.
      const byId = new Map(page.items.map((asset) => [asset.id, asset]));
      return ids.flatMap((id) => {
        const asset = byId.get(id);
        return asset ? [asset] : [];
      });
    },
    enabled: ids.length > 0,
  });
  const items = assets.data ?? [];
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto p-4">
      {preference.isPending || (ids.length > 0 && assets.isPending) ? (
        <TilesSkeleton />
      ) : items.length === 0 ? (
        <Empty text={t(m.assetRecentEmpty)} />
      ) : (
        <AssetTiles api={api} items={items} renderTile={renderTile} />
      )}
    </div>
  );
}

function UploadTab({
  api,
  max,
  rules,
  folderId,
  visibility,
  items,
  onStarted,
}: {
  api: ApiClientOptions;
  max: number;
  rules: Rules;
  folderId: string | undefined;
  visibility: 'public' | 'private';
  /** The uploads this picker started. */
  items: readonly UploadItem[];
  onStarted: (queueIds: readonly string[]) => void;
}) {
  const t = useT();
  const queue = useUploadQueue();
  const problemText = useProblemText();
  const settings = useQuery(operationQueryOptions(api, mediaSettingsGet, {}));
  const [refused, setRefused] = useState<readonly { name: string; reason: string }[]>([]);

  function start(files: readonly File[]) {
    if (!queue) return;
    const good: File[] = [];
    const bad: { name: string; reason: string }[] = [];
    for (const file of files) {
      const problem = precheckFile(file, settings.data);
      if (!fileFits(file, rules)) bad.push({ name: file.name, reason: t(m.assetWrongKind) });
      else if (problem !== null) bad.push({ name: file.name, reason: problemText(problem, file) });
      else good.push(file);
    }
    setRefused(bad);
    if (good.length === 0) return;
    onStarted(queue.add(good, { folderId, visibility, dedupe: settings.data?.dedupe_mode }));
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4">
      <DropZone
        label={t(m.assetUploadFiles)}
        multiple={max > 1}
        disabled={settings.isPending}
        hint={t(m.assetUploadHint)}
        className="min-h-64 flex-1"
        onFiles={start}
      />
      {refused.length === 0 ? null : (
        <ul role="alert" className="flex shrink-0 flex-col gap-1 text-sm">
          {refused.map((file, index) => (
            <li key={`${file.name}-${String(index)}`} className="flex gap-2">
              <span className="truncate font-medium">{file.name}</span>
              <span className="text-bad-fg">{file.reason}</span>
            </li>
          ))}
        </ul>
      )}
      {items.length === 0 ? null : (
        <ul className="border-border max-h-64 shrink-0 overflow-auto rounded-lg border">
          {items.map((item) => (
            <UploadRow key={item.id} item={item} />
          ))}
        </ul>
      )}
    </div>
  );
}
