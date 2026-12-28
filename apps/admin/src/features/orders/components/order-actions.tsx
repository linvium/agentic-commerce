import { ApiRequestError, callOperation, type ApiClientOptions } from '@commerce/api-client';
import {
  CANCEL_REFUND_MODES,
  orderCancel,
  orderCancelLines,
  orderConfirm,
  orderReactivate,
  orderReleaseHold,
  type Order,
} from '@commerce/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { CreditCard, MoreHorizontal, PackageCheck, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useFormat, useT } from '../../../shared/i18n';
import {
  Button,
  Checkbox,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Input,
  RadioGroup,
  RadioGroupItem,
  Select,
  Textarea,
} from '../../../shared/ui';
import { workLines } from '../lib/bundles';
import { orderMessages as m } from '../messages';
import { editMessages } from '../lib/edit-messages';
import { returnMessages } from '../lib/return-messages';
import { useEditOrder } from './order-edit-action';
import { useFulfillAction } from './order-fulfillments';
import { usePlaceHold } from './order-hold';
import type { PaymentDialog } from './order-payment-card';
import { useCreateReturn } from './order-return';

type Props = {
  client: ApiClientOptions & { environmentId: string };
  order: Order;
  onPayment: (action: PaymentDialog) => void;
};

type Command = { key: string; label: string; icon?: LucideIcon; run: () => void };

type Refund = (typeof CANCEL_REFUND_MODES)[number];
type Reason = keyof typeof m.cancel.reasons;
const REASONS = Object.keys(m.cancel.reasons) as Reason[];
const REFUND_LABELS = {
  auto: m.cancel.refundAuto,
  grant: m.cancel.refundGrant,
  none: m.cancel.refundNone,
} as const;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span>{label}</span>
      {children}
    </label>
  );
}

const toFulfill = (line: Order['lines'][number]) => line.quantity_to_fulfill;

/** §8.8 the removed share of a line for `quantity` of its open units (display; the API computes). */
function removedShare(line: Order['lines'][number], quantity: number, gross: boolean): number {
  const open = line.quantity - line.quantity_cancelled;
  if (open === 0 || quantity === 0) return 0;
  const total = Number(gross ? line.total_price.gross : line.total_price.net);
  return quantity === open ? total : Math.round((total * quantity * 100) / open) / 100;
}

/**
 * The header actions of the order detail (§12.2, §12.8, slice F18.5): one primary action chosen
 * from the order's state, "Mark as paid" beside it while the order is unpaid, and everything else
 * under "More". All of them come from `available_actions`.
 */
export function OrderActions({ client, order, onPayment }: Props) {
  const t = useT();
  const format = useFormat();
  const queryClient = useQueryClient();
  const actions = new Set(order.available_actions);
  const fulfill = useFulfillAction(client, order);
  const hold = usePlaceHold(client, order);
  const edit = useEditOrder(client, order);
  const createReturn = useCreateReturn(client, order);
  const [dialog, setDialog] = useState<'order' | 'items' | null>(null);
  const [reason, setReason] = useState<Reason>('customer_request');
  const [note, setNote] = useState('');
  const [refund, setRefund] = useState<Refund>('auto');
  const [notify, setNotify] = useState(true);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const cancellable = workLines(order).filter((line) => toFulfill(line) > 0);
  const quantityOf = (id: string) => {
    const value = Number(quantities[id] ?? '0');
    return Number.isInteger(value) && value > 0 ? value : 0;
  };
  const removed = cancellable.reduce(
    (total, line) => total + removedShare(line, quantityOf(line.id), order.display_gross_prices),
    0,
  );
  const chosen = cancellable.filter((line) => quantityOf(line.id) > 0);
  const tooMany = chosen.some((line) => quantityOf(line.id) > toFulfill(line));

  const open = (next: 'order' | 'items') => {
    setProblem(null);
    setReason('customer_request');
    setNote('');
    setRefund('auto');
    setNotify(true);
    setQuantities({});
    setDialog(next);
  };

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      await action();
      setDialog(null);
      await queryClient.invalidateQueries();
    } catch (error) {
      const first = error instanceof ApiRequestError ? error.body?.errors[0] : undefined;
      setProblem(first?.message ?? t(m.cancel.failed));
    } finally {
      setBusy(false);
    }
  };

  const refundOptions = (
    <Field label={t(m.cancel.refund)}>
      <RadioGroup
        value={refund}
        onValueChange={(value) => {
          setRefund(value as Refund);
        }}
      >
        {CANCEL_REFUND_MODES.map((mode) => (
          <label key={mode} className="flex items-center gap-2">
            <RadioGroupItem value={mode} />
            <span>{t(REFUND_LABELS[mode])}</span>
          </label>
        ))}
      </RadioGroup>
    </Field>
  );
  const notifyOption = (
    <label className="flex items-center gap-2 text-sm">
      <Checkbox checked={notify} onCheckedChange={setNotify} />
      <span>{t(m.cancel.notify)}</span>
    </label>
  );
  const problemLine = problem ? (
    <p role="alert" className="text-bad-fg text-sm">
      {problem}
    </p>
  ) : null;

  const mutate = (action: () => Promise<unknown>) => () => {
    void run(action);
  };
  const markAsPaid: Command | null = actions.has('mark_as_paid')
    ? {
        key: 'mark_as_paid',
        label: t(m.payment.markAsPaid),
        icon: CreditCard,
        run: () => {
          onPayment('mark_as_paid');
        },
      }
    : null;
  // The first that applies is the primary action: what the order waits for.
  const candidates: (Command | false | null)[] = [
    actions.has('release_hold') && {
      key: 'release_hold',
      label: t(m.hold.release),
      run: mutate(() => callOperation(client, orderReleaseHold, { id: order.id })),
    },
    actions.has('reactivate') &&
      order.payment.charge_status === 'overcharged' && {
        key: 'reactivate',
        label: t(m.unpaid.reactivate),
        run: mutate(() => callOperation(client, orderReactivate, { id: order.id })),
      },
    actions.has('confirm') && {
      key: 'confirm',
      label: t(m.cancel.confirm),
      run: mutate(() => callOperation(client, orderConfirm, { id: order.id })),
    },
    actions.has('fulfill') &&
      fulfill.available && {
        key: 'fulfill',
        label: t(m.fulfillment.fulfill),
        icon: PackageCheck,
        run: fulfill.start,
      },
    actions.has('capture') && {
      key: 'capture',
      label: t(m.payment.capture),
      icon: CreditCard,
      run: () => {
        onPayment('capture');
      },
    },
    markAsPaid,
  ];
  const primary = candidates.find((candidate) => !!candidate) || null;
  const secondary = primary?.key === 'mark_as_paid' ? null : markAsPaid;

  const more: Command[] = [
    ...(actions.has('edit')
      ? [{ key: 'edit', label: t(editMessages.action), run: () => void edit.begin() }]
      : []),
    ...(actions.has('hold') ? [{ key: 'hold', label: t(m.hold.place), run: hold.start }] : []),
    ...(actions.has('return')
      ? [{ key: 'return', label: t(returnMessages.create.action), run: createReturn.start }]
      : []),
  ];
  const cancelling: Command[] = [
    ...(actions.has('cancel_items') && cancellable.length > 0
      ? [
          {
            key: 'cancel_items',
            label: t(m.cancel.cancelItems),
            run: () => {
              open('items');
            },
          },
        ]
      : []),
    ...(actions.has('cancel')
      ? [
          {
            key: 'cancel',
            label: t(m.cancel.cancelOrder),
            run: () => {
              open('order');
            },
          },
        ]
      : []),
  ];
  const headerProblem = dialog === null ? (problem ?? edit.problem) : edit.problem;
  const button = (command: Command, variant: 'primary' | 'secondary') => {
    const Icon = command.icon;
    return (
      <Button variant={variant} disabled={busy} onClick={command.run}>
        {Icon ? <Icon aria-hidden="true" className="size-3.5" /> : null}
        {command.label}
      </Button>
    );
  };
  const item = (command: Command, destructive = false) => (
    <DropdownMenuItem key={command.key} destructive={destructive} onSelect={command.run}>
      {command.label}
    </DropdownMenuItem>
  );

  return (
    <>
      {headerProblem ? (
        <span role="alert" className="text-bad-fg self-center text-sm">
          {headerProblem}
        </span>
      ) : null}
      {more.length + cancelling.length > 0 ? (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button size="icon" aria-label={t(m.detail.more)}>
              <MoreHorizontal aria-hidden="true" className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {more.map((command) => item(command))}
            {more.length > 0 && cancelling.length > 0 ? <DropdownMenuSeparator /> : null}
            {cancelling.map((command) => item(command, true))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {secondary ? button(secondary, 'secondary') : null}
      {primary ? button(primary, 'primary') : null}
      {fulfill.dialog}
      {hold.dialog}
      {createReturn.dialog}

      <Dialog
        open={dialog === 'order'}
        onOpenChange={(next) => {
          if (!next) setDialog(null);
        }}
        title={t(m.cancel.orderTitle)}
        description={t(m.cancel.orderBody)}
        footer={
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              void run(() =>
                callOperation(client, orderCancel, {
                  id: order.id,
                  reason,
                  refund,
                  notify_customer: notify,
                  ...(note.trim() === '' ? {} : { note: note.trim() }),
                }),
              );
            }}
          >
            {t(m.cancel.submitOrder)}
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label={t(m.cancel.reason)}>
            <Select
              aria-label={t(m.cancel.reason)}
              value={reason}
              onValueChange={(value) => {
                setReason(value as Reason);
              }}
              options={REASONS.map((value) => ({ value, label: t(m.cancel.reasons[value]) }))}
            />
          </Field>
          <Field label={t(m.cancel.note)}>
            <Textarea
              rows={2}
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
              }}
            />
          </Field>
          {refundOptions}
          {notifyOption}
          {problemLine}
        </div>
      </Dialog>

      <Dialog
        open={dialog === 'items'}
        onOpenChange={(next) => {
          if (!next) setDialog(null);
        }}
        title={t(m.cancel.itemsTitle)}
        description={t(m.cancel.itemsBody)}
        footer={
          <Button
            variant="primary"
            disabled={busy || chosen.length === 0 || tooMany}
            onClick={() => {
              void run(() =>
                callOperation(client, orderCancelLines, {
                  id: order.id,
                  lines: chosen.map((line) => ({
                    order_line_id: line.id,
                    quantity: quantityOf(line.id),
                  })),
                  refund,
                  notify_customer: notify,
                }),
              );
            }}
          >
            {t(m.cancel.submitItems)}
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          <ul className="flex flex-col gap-2">
            {cancellable.map((line) => (
              <li key={line.id} className="flex items-end justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium">{line.product_name}</p>
                  {line.variant_name ? <p className="text-muted-fg">{line.variant_name}</p> : null}
                </div>
                <Field label={t(m.cancel.quantityOf, { max: toFulfill(line) })}>
                  <Input
                    className="w-24"
                    inputMode="numeric"
                    aria-invalid={quantityOf(line.id) > toFulfill(line) ? true : undefined}
                    value={quantities[line.id] ?? ''}
                    placeholder="0"
                    onChange={(event) => {
                      setQuantities({ ...quantities, [line.id]: event.target.value });
                    }}
                  />
                </Field>
              </li>
            ))}
          </ul>
          <p className="num text-sm">
            {t(m.cancel.removed, { amount: format.money(removed.toFixed(2), order.currency) })}
          </p>
          {refundOptions}
          {notifyOption}
          {problemLine}
        </div>
      </Dialog>
    </>
  );
}
