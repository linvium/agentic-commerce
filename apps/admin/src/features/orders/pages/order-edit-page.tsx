import { ApiRequestError, callOperation } from '@commerce/api-client';
import {
  type ORDER_EDIT_BALANCE_MODES,
  orderEditCommit,
  orderEditDiscard,
  orderEditStage,
  type Order,
  type OrderEdit,
  type OrderEditOperation,
} from '@commerce/contracts';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, Link, useRouter } from '@tanstack/react-router';
import { Check, Info } from 'lucide-react';
import { useState } from 'react';
import { ChangesCard, EditPageBody, EditPageHeader } from '../../../shared/edit';
import { useFormat, useT } from '../../../shared/i18n';
import {
  Button,
  Checkbox,
  Dialog,
  PageHeader,
  RadioGroup,
  RadioGroupItem,
} from '../../../shared/ui';
import { can, dashboardContextQuery } from '../../dashboard';
import { orderEditQuery, orderQuery } from '../api/queries';
import {
  EditContact,
  EditDelivery,
  EditDiscounts,
  extraOperations,
  extrasOf,
  type EditExtras,
} from '../components/edit-adjustments';
import { useEditChanges } from '../components/edit-changes';
import { EditItems, openQuantity, type AddedLine } from '../components/edit-items';
import { EditSummary } from '../components/edit-summary';
import { editMessages as m } from '../lib/edit-messages';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/order-edits/$editId');
const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

type Mode = (typeof ORDER_EDIT_BALANCE_MODES)[number];
type Staged = {
  quantities: Record<string, number>;
  added: AddedLine[];
  reevaluate: boolean;
  recompute: boolean;
  /** Staff prices, discounts, addresses and email (§12.7). */
  extras: EditExtras;
};

const COLLECT_MODES: readonly Mode[] = ['payment_link', 'manual'];
const REFUND_MODES: readonly Mode[] = ['auto_refund', 'grant_only'];

/** What the UI shows as staged: the preview of a resumed edit, else the order as it is. */
function initialState(order: Order, edit: OrderEdit): Staged {
  const quantities = Object.fromEntries(order.lines.map((line) => [line.id, openQuantity(line)]));
  const added: AddedLine[] = [];
  for (const line of edit.preview?.lines ?? []) {
    if (line.change === 'added' && line.variant_id) {
      added.push({
        variant_id: line.variant_id,
        sku: line.sku,
        name: [line.product_name, line.variant_name].filter(Boolean).join(' · '),
        quantity: line.quantity_after,
      });
    } else quantities[line.order_line_id] = line.quantity_after;
  }
  return {
    quantities,
    added,
    reevaluate: edit.reevaluate_discounts,
    recompute: edit.recompute_shipping,
    extras: extrasOf(edit.operations),
  };
}

function operationsOf(order: Order, staged: Staged): OrderEditOperation[] {
  const changes: OrderEditOperation[] = order.lines.flatMap((line): OrderEditOperation[] => {
    const next = staged.quantities[line.id] ?? openQuantity(line);
    if (next === openQuantity(line)) return [];
    return next === 0
      ? [{ op: 'remove_line', order_line_id: line.id }]
      : [{ op: 'update_quantity', order_line_id: line.id, quantity: next }];
  });
  return [
    ...changes,
    ...staged.added.map((line): OrderEditOperation => ({
      op: 'add_line',
      variant_id: line.variant_id,
      quantity: line.quantity,
    })),
    ...extraOperations(staged.extras),
  ];
}

/**
 * §12.7 the edit order mode (slice F18.10, dashboard part): the form (items with fulfilled units
 * locked, discounts, delivery, contact) beside a summary rail (server totals old against new, the
 * changes with their undo), and the review of the balance before it is applied. Every change stages
 * the whole list again (`replace`), so the preview matches the screen; when a stage is refused the
 * review stays closed until the screen and the edit agree again.
 */
export function OrderEditPage() {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = route.useParams();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const client = { ...api, environmentId };
  const { data: loaded } = useSuspenseQuery(orderEditQuery(api, environmentId, params.editId));
  const { data: order } = useSuspenseQuery(orderQuery(api, environmentId, loaded.order_id));
  const { data: dashboard } = useSuspenseQuery(dashboardContextQuery(api, environmentId));
  const canOverridePrice = can(dashboard.permissions, 'draft_orders:override_price');
  const canDiscount = can(dashboard.permissions, 'discounts:apply_manual');
  const [edit, setEdit] = useState(loaded);
  const [staged, setStaged] = useState(() => initialState(order, loaded));
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [mode, setMode] = useState<Mode | null>(null);
  const [notify, setNotify] = useState(true);
  const [oversell, setOversell] = useState(false);
  const money = (amount: string) => format.money(amount, order.currency);
  const base = `/${params.orgSlug}/${params.storeSlug}/${params.envSlug}`;
  const orderHref = `${base}/orders/${order.id}`;
  const preview = edit.preview;

  const call = async <T,>(action: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    setProblem(null);
    try {
      return await action();
    } catch (error) {
      const first = error instanceof ApiRequestError ? error.body?.errors[0] : undefined;
      setProblem(first?.message ?? t(m.failed));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const stage = (next: Staged) => {
    setStaged(next);
    void call(() =>
      callOperation(client, orderEditStage, {
        edit_id: edit.id,
        operations: operationsOf(order, next),
        replace: true,
        reevaluate_discounts: next.reevaluate,
        recompute_shipping: next.recompute,
      }),
    ).then((result) => {
      if (result) setEdit(result);
      setStale(result === null);
    });
  };

  const changes = useEditChanges(order, staged, stage);

  const leave = async (href: string) => {
    // Leave first: a closed edit has no delivery options to ask for.
    await router.navigate({ href });
    await queryClient.invalidateQueries();
  };

  if (edit.status !== 'open') {
    return (
      <>
        <PageHeader title={t(m.heading, { number: order.number ?? '' })} />
        <div className="flex flex-col gap-3 p-6 text-sm">
          <p>{t(m.closed)}</p>
          <Link to={orderHref} className="underline">
            {t(m.backToOrder)}
          </Link>
        </div>
      </>
    );
  }

  const suggestion = preview?.suggested_balance_action;
  const modes =
    suggestion?.type === 'collect'
      ? COLLECT_MODES
      : suggestion?.type === 'refund'
        ? REFUND_MODES
        : [];
  const chosenMode =
    mode ??
    (suggestion?.mode && modes.includes(suggestion.mode) ? suggestion.mode : (modes[0] ?? null));
  const balance = Number(preview?.balance ?? '0');
  const stockProblems = preview?.stock_problems ?? [];
  const reviewBlocked = busy || stale || preview === null;
  const review = () => {
    setMode(null);
    setOversell(false);
    setReviewing(true);
  };
  const withExtras = (extras: EditExtras) => {
    stage({ ...staged, extras });
  };

  return (
    <>
      <EditPageHeader
        title={t(m.heading, { number: order.number ?? '' })}
        back={{
          label: t(m.orderLink, { number: order.number ?? '' }),
          href: orderHref,
          onBack: () => {
            void router.navigate({ href: orderHref });
          },
        }}
        changes={changes.length}
        discard={{
          label: t(m.discard),
          disabled: busy,
          onClick: () => {
            void call(() => callOperation(client, orderEditDiscard, { edit_id: edit.id })).then(
              (result) => {
                if (result) void leave(orderHref);
              },
            );
          },
        }}
        submit={{ label: t(m.review), disabled: reviewBlocked, onClick: review }}
      />
      <EditPageBody
        top={
          <>
            <p className="bg-info-bg text-info-fg flex items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-sm">
              <Info aria-hidden="true" className="size-4 shrink-0" />
              {t(m.banner)}
            </p>
            {problem ? (
              <p role="alert" className="text-bad-fg text-sm">
                {problem}
              </p>
            ) : null}
          </>
        }
        main={
          <>
            <EditItems
              client={client}
              order={order}
              preview={preview}
              quantities={staged.quantities}
              added={staged.added}
              extras={staged.extras}
              busy={busy}
              canOverride={canOverridePrice}
              onQuantity={(lineId, quantity) => {
                stage({ ...staged, quantities: { ...staged.quantities, [lineId]: quantity } });
              }}
              onAdded={(added) => {
                stage({ ...staged, added });
              }}
              onExtras={withExtras}
            />
            <EditDiscounts
              order={order}
              extras={staged.extras}
              busy={busy}
              canDiscount={canDiscount}
              reevaluate={staged.reevaluate}
              onReevaluate={(reevaluate) => {
                stage({ ...staged, reevaluate });
              }}
              onChange={withExtras}
            />
            {order.requires_shipping ? (
              <EditDelivery
                order={order}
                client={client}
                editId={edit.id}
                canOverride={canOverridePrice}
                operations={operationsOf(order, staged)}
                extras={staged.extras}
                busy={busy}
                recompute={staged.recompute}
                onRecompute={(recompute) => {
                  stage({ ...staged, recompute });
                }}
                onChange={withExtras}
              />
            ) : null}
            <EditContact
              order={order}
              client={client}
              extras={staged.extras}
              busy={busy}
              onChange={withExtras}
            />
          </>
        }
        rail={
          <>
            <EditSummary
              order={order}
              preview={preview}
              method={preview?.delivery_changed ? null : (order.delivery.method?.name ?? null)}
              busy={busy}
              stale={stale}
            />
            <ChangesCard changes={changes} busy={busy}>
              <label className="flex items-center gap-2">
                <Checkbox checked={notify} onCheckedChange={setNotify} />
                <span>{t(m.commit.notify)}</span>
              </label>
              <Button variant="primary" disabled={reviewBlocked} onClick={review}>
                <Check aria-hidden="true" className="size-4" />
                {t(m.review)}
              </Button>
            </ChangesCard>
          </>
        }
      />

      <Dialog
        open={reviewing}
        onOpenChange={setReviewing}
        title={t(m.commit.title, { number: order.number ?? '' })}
        footer={
          <Button
            variant="primary"
            disabled={busy || (stockProblems.length > 0 && !oversell)}
            onClick={() => {
              void call(() =>
                callOperation(client, orderEditCommit, {
                  edit_id: edit.id,
                  allow_oversell: oversell,
                  notify_customer: notify,
                  ...(suggestion && suggestion.type !== 'none' && chosenMode
                    ? { balance_action: { type: suggestion.type, mode: chosenMode } }
                    : {}),
                }),
              ).then((result) => {
                if (result) void leave(orderHref);
                else setReviewing(false);
              });
            }}
          >
            {t(m.commit.action)}
          </Button>
        }
      >
        <div className="flex flex-col gap-3 text-sm">
          {modes.length > 0 ? (
            <div className="flex flex-col gap-1">
              <span>
                {balance > 0
                  ? t(m.balance.owes, { amount: money(preview?.balance ?? '0') })
                  : t(m.balance.refund, { amount: money(String(-balance)) })}
              </span>
              <span className="text-muted-fg">{t(m.commit.settle)}</span>
              <RadioGroup
                value={chosenMode ?? ''}
                onValueChange={(value) => {
                  setMode(value as Mode);
                }}
              >
                {modes.map((value) => (
                  <label key={value} className="flex items-center gap-2">
                    <RadioGroupItem value={value} />
                    <span>{t(m.mode[value])}</span>
                  </label>
                ))}
              </RadioGroup>
            </div>
          ) : null}
          <label className="flex items-center gap-2">
            <Checkbox checked={notify} onCheckedChange={setNotify} />
            <span>{t(m.commit.notify)}</span>
          </label>
          {stockProblems.length > 0 ? (
            <label className="flex items-center gap-2">
              <Checkbox checked={oversell} onCheckedChange={setOversell} />
              <span>{t(m.commit.oversell)}</span>
            </label>
          ) : null}
          {problem ? (
            <p role="alert" className="text-bad-fg">
              {problem}
            </p>
          ) : null}
        </div>
      </Dialog>
    </>
  );
}
