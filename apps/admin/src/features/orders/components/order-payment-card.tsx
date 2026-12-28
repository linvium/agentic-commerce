import { ApiRequestError, callOperation, type ApiClientOptions } from '@commerce/api-client';
import { orderCapture, orderMarkAsPaid, orderVoid, type Order } from '@commerce/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { CreditCard } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { KeyValue, KeyValueList, SectionCard } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { Button, ConfirmDialog, Dialog, Input, StatusBadge, Textarea } from '../../../shared/ui';
import { orderStatusTones } from '../lib/orders-list';
import { orderMessages as m } from '../messages';
import { OrderRefunds, RefundAction } from './order-refunds';

type Client = ApiClientOptions & { environmentId: string };

type Props = {
  client: Client;
  order: Order;
  canRefund: boolean;
  /** Opens a payment dialog of `usePaymentActions`. */
  onAction: (action: PaymentDialog) => void;
};

export type PaymentDialog = 'capture' | 'void' | 'mark_as_paid';

const isZero = (value: string) => Number(value) === 0;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span>{label}</span>
      {children}
    </label>
  );
}

/**
 * Capture, void and mark as paid (slice F18.3), shared by the page header and the payment card:
 * `open` shows one of the dialogs.
 */
export function usePaymentActions(client: Client, order: Order) {
  const t = useT();
  const format = useFormat();
  const queryClient = useQueryClient();
  const money = (amount: string) => format.money(amount, order.currency);
  const p = order.payment;
  const [dialog, setDialog] = useState<PaymentDialog | null>(null);
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const due = Number(p.amount_due);

  const open = (next: PaymentDialog) => {
    setProblem(null);
    setAmount(
      next === 'capture' && due > 0 && Number(p.total_authorized) > due ? p.amount_due : '',
    );
    setReference('');
    setNote('');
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
      setProblem(first?.message ?? t(m.payment.failed));
    } finally {
      setBusy(false);
    }
  };

  const dialogs = (
    <>
      <Dialog
        open={dialog === 'capture'}
        onOpenChange={(next) => {
          if (!next) setDialog(null);
        }}
        title={t(m.payment.captureTitle)}
        description={t(m.payment.captureBody, { authorized: money(p.total_authorized) })}
        footer={
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              void run(() =>
                callOperation(client, orderCapture, {
                  id: order.id,
                  ...(amount.trim() === '' ? {} : { amount: amount.trim() }),
                }),
              );
            }}
          >
            {t(m.payment.capture)}
          </Button>
        }
      >
        <Field label={t(m.payment.amount)}>
          <Input
            inputMode="decimal"
            value={amount}
            placeholder={p.total_authorized}
            onChange={(event) => {
              setAmount(event.target.value);
            }}
          />
        </Field>
        {problem ? (
          <p role="alert" className="text-bad-fg mt-2 text-sm">
            {problem}
          </p>
        ) : null}
      </Dialog>

      <Dialog
        open={dialog === 'mark_as_paid'}
        onOpenChange={(next) => {
          if (!next) setDialog(null);
        }}
        title={t(m.payment.markAsPaidTitle)}
        description={t(m.payment.markAsPaidBody, { due: money(p.amount_due) })}
        footer={
          <Button
            variant="primary"
            disabled={busy || reference.trim() === ''}
            onClick={() => {
              void run(() =>
                callOperation(client, orderMarkAsPaid, {
                  id: order.id,
                  reference: reference.trim(),
                  ...(amount.trim() === '' ? {} : { amount: amount.trim() }),
                  ...(note.trim() === '' ? {} : { note: note.trim() }),
                }),
              );
            }}
          >
            {t(m.payment.markAsPaid)}
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label={t(m.payment.amount)}>
            <Input
              inputMode="decimal"
              value={amount}
              placeholder={p.amount_due}
              onChange={(event) => {
                setAmount(event.target.value);
              }}
            />
          </Field>
          <Field label={t(m.payment.reference)}>
            <Input
              value={reference}
              onChange={(event) => {
                setReference(event.target.value);
              }}
            />
          </Field>
          <Field label={t(m.payment.note)}>
            <Textarea
              rows={2}
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
              }}
            />
          </Field>
          {problem ? (
            <p role="alert" className="text-bad-fg text-sm">
              {problem}
            </p>
          ) : null}
        </div>
      </Dialog>

      <ConfirmDialog
        open={dialog === 'void'}
        onOpenChange={(next) => {
          if (!next) setDialog(null);
        }}
        title={t(m.payment.voidTitle)}
        body={problem ?? t(m.payment.voidBody, { authorized: money(p.total_authorized) })}
        confirmLabel={t(m.payment.void)}
        destructive
        onConfirm={() => {
          void run(() => callOperation(client, orderVoid, { id: order.id }));
        }}
      />
    </>
  );

  return { open, dialogs };
}

/**
 * The payment summary of the order detail (§12.2 card 5, slice F18.3): totals, tenders, what was
 * charged, authorized and refunded, what is owed, and capture / void / mark as paid from
 * `available_actions`.
 */
export function OrderPaymentCard({ client, order, canRefund, onAction }: Props) {
  const t = useT();
  const format = useFormat();
  const money = (amount: string) => format.money(amount, order.currency);
  const p = order.payment;
  const actions = new Set(order.available_actions);
  const charge = orderStatusTones.charge[p.charge_status];
  const due = Number(p.amount_due);
  const closed = order.status === 'cancelled' || order.status === 'expired';
  const owed = due > 0 && !closed;
  const unpaid = p.charge_status === 'none';
  const method = p.payment_method_summary
    ? t(unpaid ? m.payment.methodUnpaid : m.payment.method, { method: p.payment_method_summary })
    : null;
  const row = (label: string, value: string, strong = false) => (
    <KeyValue label={label} mono strong={strong}>
      {value}
    </KeyValue>
  );
  const hasButtons =
    actions.has('capture') ||
    (actions.has('mark_as_paid') && !owed) ||
    (actions.has('refund') && canRefund) ||
    actions.has('void');

  return (
    <SectionCard
      hue="payment"
      icon={CreditCard}
      title={t(m.detail.payment)}
      aside={charge ? <StatusBadge tone={charge.tone}>{t(charge.label)}</StatusBadge> : null}
    >
      <KeyValueList>
        {row(t(m.detail.subtotal), money(order.totals.subtotal.gross))}
        {isZero(order.totals.total_discount)
          ? null
          : row(t(m.detail.discount), money(order.totals.total_discount))}
        {row(t(m.detail.shipping), money(order.totals.shipping.gross))}
        {row(t(m.detail.tax), money(order.totals.tax))}
        {row(t(m.detail.total), money(order.totals.total.gross), true)}
        {isZero(p.gift_card_tender)
          ? null
          : row(t(m.payment.giftCards), money(`-${p.gift_card_tender}`))}
        {isZero(p.store_credit_tender)
          ? null
          : row(t(m.payment.storeCredit), money(`-${p.store_credit_tender}`))}
        {row(t(m.detail.charged), money(p.total_charged))}
        {isZero(p.total_authorized)
          ? null
          : row(t(m.payment.authorized), money(p.total_authorized))}
        {isZero(p.total_refunded) ? null : row(t(m.detail.refunded), money(p.total_refunded))}
        {due < 0 ? row(t(m.payment.overpaid), money(p.amount_due.replace('-', '')), true) : null}
      </KeyValueList>
      {owed ? (
        <div className="bg-warn-bg text-warn-fg border-warn-dot/40 mx-3 mb-3 flex flex-col gap-2 rounded-lg border p-3">
          <p className="flex items-baseline justify-between gap-3">
            <span className="font-semibold">{t(m.detail.due)}</span>
            <span className="num text-lg font-semibold">{money(p.amount_due)}</span>
          </p>
          {method ? <p>{method}</p> : null}
          {actions.has('mark_as_paid') ? (
            <Button
              className="text-fg self-start"
              onClick={() => {
                onAction('mark_as_paid');
              }}
            >
              {t(m.payment.markAsPaid)}
            </Button>
          ) : null}
        </div>
      ) : method ? (
        <p className="text-muted-fg px-4 pb-3 text-xs">{method}</p>
      ) : null}
      {hasButtons ? (
        <div className="flex flex-wrap gap-2 px-4 pb-3">
          {actions.has('capture') ? (
            <Button
              onClick={() => {
                onAction('capture');
              }}
            >
              {t(m.payment.capture)}
            </Button>
          ) : null}
          {actions.has('mark_as_paid') && !owed ? (
            <Button
              onClick={() => {
                onAction('mark_as_paid');
              }}
            >
              {t(m.payment.markAsPaid)}
            </Button>
          ) : null}
          {actions.has('refund') && canRefund ? (
            <RefundAction client={client} order={order} />
          ) : null}
          {actions.has('void') ? (
            <Button
              onClick={() => {
                onAction('void');
              }}
            >
              {t(m.payment.void)}
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="px-4 empty:hidden [&:has(*)]:pb-3">
        <OrderRefunds client={client} order={order} canRefund={canRefund} />
      </div>
    </SectionCard>
  );
}
