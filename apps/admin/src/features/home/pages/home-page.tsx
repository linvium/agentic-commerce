import { callOperation } from '@commerce/api-client';
import { dashboardLayoutResetMine, dashboardLayoutSaveMine } from '@commerce/contracts';
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { can, dashboardContextQuery } from '../../dashboard';
import { useChannelFilter } from '../../../shared/channel-filter';
import { useT } from '../../../shared/i18n';
import {
  Button,
  ConfirmDialog,
  EmptyPanel,
  ErrorPanel,
  PageHeader,
  SurfaceCanvas,
  useToast,
} from '../../../shared/ui';
import { homeLayoutQuery } from '../api/queries';
import { AddWidgetSheet } from '../components/add-widget-sheet';
import { ConfigureDialog } from '../components/configure-dialog';
import { HomeGrid } from '../components/home-grid';
import { ShareDialog } from '../components/share-dialog';
import { add, compact, withHidden, type LayoutWidget } from '../lib/grid';
import { homeMessages as m } from '../lib/messages';
import { Skeleton, SkeletonRegion } from '../../../shared/detail';

const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

type Open = { kind: 'add' | 'share' | 'reset' } | { kind: 'configure'; id: string };

function greetingOf(timeZone: string) {
  const hour = Number(
    new Intl.DateTimeFormat('en', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(),
  );
  return hour < 12 ? m.morning : hour < 18 ? m.afternoon : m.evening;
}

/** F25 §12.4 Home: the cards of the resolved layout, and the mode that arranges them. */
export function HomePage() {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { orgSlug, storeSlug, envSlug } = storeRoute.useParams();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const client = { ...api, environmentId };
  const { data: dashboard } = useSuspenseQuery(dashboardContextQuery(api, environmentId));
  const layout = useQuery(homeLayoutQuery(client));
  const filter = useChannelFilter()?.resolved;
  /** The arrangement being edited; null outside customize mode. */
  const [draft, setDraft] = useState<LayoutWidget[] | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => {
    setOpen(null);
  };

  const allowed = (permission: string) => can(dashboard.permissions, permission);
  const stored = layout.data?.widgets ?? [];
  const shown = compact(stored.filter((widget) => widget.visible));
  const hidden = stored.filter((widget) => !widget.visible);
  const widgets = draft ?? shown;
  const editing = draft !== null;
  const channels = dashboard.channels.filter(
    (channel) => filter === undefined || filter.slugs.includes(channel.slug),
  );
  const configured =
    open?.kind === 'configure'
      ? widgets.find((widget) => widget.instance_id === open.id)
      : undefined;

  const store = (data: typeof layout.data) => {
    queryClient.setQueryData(homeLayoutQuery(client).queryKey, data);
    setDraft(null);
    setOpen(null);
  };
  const save = useMutation({
    mutationFn: (next: readonly LayoutWidget[]) =>
      callOperation(client, dashboardLayoutSaveMine, { widgets: withHidden(next, hidden) }),
    onSuccess: (data) => {
      store(data);
      toast.show({ message: t(m.customize.saved) });
    },
  });
  const reset = useMutation({
    mutationFn: () => callOperation(client, dashboardLayoutResetMine, {}),
    onSuccess: (data) => {
      store(data);
      toast.show({ message: t(m.customize.resetDone) });
    },
  });
  const problem = save.error ?? reset.error;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t(m.title)}
        actions={
          layout.isPending ? (
            <Skeleton className="h-8 w-28 rounded-md max-lg:hidden" />
          ) : layout.data === undefined ? null : editing ? (
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  setOpen({ kind: 'reset' });
                }}
              >
                {t(m.customize.reset)}
              </Button>
              {allowed('dashboard:manage_layouts') ? (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setOpen({ kind: 'share' });
                  }}
                >
                  {t(m.customize.share)}
                </Button>
              ) : null}
              <Button
                variant="secondary"
                onClick={() => {
                  setOpen({ kind: 'add' });
                }}
              >
                {t(m.customize.add)}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setDraft(null);
                  save.reset();
                }}
              >
                {t(m.customize.cancel)}
              </Button>
              <Button
                disabled={save.isPending}
                onClick={() => {
                  save.mutate(widgets);
                }}
              >
                {t(m.customize.done)}
              </Button>
            </>
          ) : (
            // Arranging needs the grid, which a small screen does not have (F25 §12.20).
            <Button
              variant="secondary"
              className="max-lg:hidden"
              onClick={() => {
                setDraft(shown);
              }}
            >
              {t(m.customize.open)}
            </Button>
          )
        }
      />
      <div className="min-h-0 flex-1">
        <SurfaceCanvas>
          <div className="mx-auto flex max-w-7xl flex-col gap-4 p-4 lg:p-6">
            <p className="text-lg font-semibold">
              {t(greetingOf(dashboard.user.timezone), { name: dashboard.user.name })}
            </p>
            {problem === null ? null : <ErrorPanel error={problem} />}
            {layout.error === null ? null : (
              <ErrorPanel
                error={layout.error}
                onRetry={() => {
                  void layout.refetch();
                }}
              />
            )}
            {layout.data !== undefined && widgets.length === 0 ? (
              <EmptyPanel title={t(m.empty)} body={t(m.emptyBody)} />
            ) : null}
            {layout.isPending ? <HomeGridSkeleton /> : null}
            <HomeGrid
              client={client}
              base={`/${orgSlug}/${storeSlug}/${envSlug}`}
              channels={channels}
              channelIds={
                filter === undefined || filter.mode === 'all'
                  ? []
                  : channels.map((channel) => channel.id)
              }
              allowed={allowed}
              widgets={widgets}
              editing={editing}
              onChange={setDraft}
              onConfigure={(id) => {
                setOpen({ kind: 'configure', id });
              }}
            />
          </div>
        </SurfaceCanvas>
      </div>
      {open?.kind === 'add' ? (
        <AddWidgetSheet
          allowed={allowed}
          onClose={close}
          onAdd={(key) => {
            setDraft(add(widgets, key));
            toast.show({ message: t(m.customize.added, { name: t(m.widgets[key].title) }) });
          }}
        />
      ) : null}
      {open?.kind === 'share' ? (
        <ShareDialog client={client} widgets={withHidden(widgets, hidden)} onClose={close} />
      ) : null}
      {open?.kind === 'reset' ? (
        <ConfirmDialog
          open
          onOpenChange={close}
          title={t(m.customize.reset)}
          body={t(m.customize.resetBody)}
          confirmLabel={t(m.customize.reset)}
          onConfirm={() => {
            reset.mutate();
          }}
        />
      ) : null}
      {configured === undefined ? null : (
        <ConfigureDialog
          widget={configured}
          onClose={close}
          onApply={(config) => {
            setDraft(
              widgets.map((widget) =>
                widget.instance_id === configured.instance_id ? { ...widget, config } : widget,
              ),
            );
            close();
          }}
        />
      )}
    </div>
  );
}

/** The widgets while the arrangement is pending: tiles on the grid's own rhythm. */
function HomeGridSkeleton() {
  return (
    <SkeletonRegion className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {[
        { id: 'a', width: 'lg:col-span-4' },
        { id: 'b', width: 'lg:col-span-4' },
        { id: 'c', width: 'lg:col-span-4' },
        { id: 'd', width: 'lg:col-span-6' },
        { id: 'e', width: 'lg:col-span-6' },
      ].map((span) => (
        // Placeholders have no identity and never reorder.
        <div key={span.id} className={`surface-card flex h-44 flex-col gap-3 p-4 ${span.width}`}>
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-7 w-16" />
          <Skeleton className="h-3 w-40 max-w-full" />
        </div>
      ))}
    </SkeletonRegion>
  );
}
