import { ApiRequestError, callOperation, type ApiClientOptions } from '@commerce/api-client';
import {
  storeCreditAccountAdjust,
  storeCreditAccountFreeze,
  storeCreditAccountUnfreeze,
  storeCreditCredit,
  type StoreCreditAccount,
} from '@commerce/contracts';
import { useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Clock, Minus, Plus, Wallet } from 'lucide-react';
import { Fragment, Suspense, useState, type ReactNode } from 'react';
import {
  SectionCard,
  Timeline,
  TimelineDay,
  TimelineEntry,
  TimelineRowsShape,
} from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import {
  Button,
  Dialog,
  Input,
  Select,
  Sheet,
  StatusBadge,
  Switch,
  Textarea,
} from '../../../shared/ui';
import {
  customerStoreCreditQuery,
  storeCreditHistoryQuery,
  storeCreditSettingsQuery,
} from '../api/queries';
import { storeCreditMessages as m } from '../lib/messages';

type Client = ApiClientOptions & { environmentId: string };

type Props = {
  client: Client;
  customerId: string;
  /** The currencies of the store's channels: where credit can be added. */
  currencies: readonly string[];
  canWrite: boolean;
  /** discount_settings (reason codes, default expiry) is readable. */
  canReadSettings: boolean;
};

const MONEY = /^\d{1,15}(\.\d{1,4})?$/;
const SIGNED = /^-?\d{1,15}(\.\d{1,4})?$/;

type Action =
  | { kind: 'add' }
  | { kind: 'adjust' | 'freeze' | 'unfreeze' | 'history'; account: StoreCreditAccount };

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span>{label}</span>
      {children}
    </label>
  );
}

function useProblem() {
  const t = useT();
  const [problem, setProblem] = useState<string | null>(null);
  const fail = (error: unknown) => {
    const first = error instanceof ApiRequestError ? error.body?.errors[0] : undefined;
    setProblem(first?.message ?? t(m.failed));
  };
  return { problem, setProblem, fail };
}

/** The reason code: the store's list when it can be read, else typed. */
function ReasonCode({
  codes,
  value,
  onChange,
}: {
  codes: readonly { code: string; label: string }[] | null;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  return (
    <Field label={t(m.form.reasonCode)}>
      {codes === null ? (
        <Input
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
          }}
        />
      ) : (
        <Select
          aria-label={t(m.form.reasonCode)}
          value={value}
          onValueChange={onChange}
          options={codes.map((code) => ({ value: code.code, label: code.label }))}
        />
      )}
    </Field>
  );
}

function AddCreditDialog({
  client,
  customerId,
  currencies,
  codes,
  defaultExpiryMonths,
  onClose,
}: {
  client: Client;
  customerId: string;
  currencies: readonly string[];
  codes: readonly { code: string; label: string }[] | null;
  defaultExpiryMonths: number | null | undefined;
  onClose: () => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const { problem, setProblem, fail } = useProblem();
  const [currency, setCurrency] = useState(currencies[0] ?? '');
  const [amount, setAmount] = useState('');
  const [reasonCode, setReasonCode] = useState(codes?.[0]?.code ?? '');
  const [customerNote, setCustomerNote] = useState('');
  const [note, setNote] = useState('');
  const [noExpiry, setNoExpiry] = useState(false);
  const [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false);
  // Goodwill credit needs a reason code (store_credit.credit).
  const valid =
    MONEY.test(amount.trim()) && Number(amount) > 0 && currency !== '' && reasonCode.trim() !== '';

  const submit = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await callOperation(client, storeCreditCredit, {
        customer_id: customerId,
        currency,
        amount: amount.trim(),
        source: 'goodwill',
        reason_code: reasonCode.trim() === '' ? null : reasonCode.trim(),
        note: note.trim() === '' ? null : note.trim(),
        customer_visible_note: customerNote.trim() === '' ? null : customerNote.trim(),
        ...(noExpiry ? { expires_at: null } : {}),
        notify_customer: notify,
        idempotency_key: null,
      });
      await queryClient.invalidateQueries();
      onClose();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t(m.addTitle)}
      description={t(m.form.approval)}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t(m.cancel)}
          </Button>
          <Button
            variant="primary"
            disabled={!valid || busy}
            onClick={() => {
              void submit();
            }}
          >
            {t(m.addSubmit)}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t(m.form.currency)}>
            <Select
              aria-label={t(m.form.currency)}
              value={currency}
              onValueChange={setCurrency}
              options={currencies.map((value) => ({ value, label: value }))}
            />
          </Field>
          <Field label={t(m.form.amount)}>
            <Input
              inputMode="decimal"
              className="num"
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value);
              }}
            />
          </Field>
        </div>
        {amount.trim() !== '' && !MONEY.test(amount.trim()) ? (
          <p className="text-bad-fg text-xs">{t(m.form.amountInvalid)}</p>
        ) : null}
        <ReasonCode codes={codes} value={reasonCode} onChange={setReasonCode} />
        <Field label={t(m.form.customerNote)}>
          <Input
            maxLength={200}
            value={customerNote}
            onChange={(event) => {
              setCustomerNote(event.target.value);
            }}
          />
        </Field>
        <Field label={t(m.form.note)}>
          <Textarea
            maxLength={1000}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={noExpiry} onCheckedChange={setNoExpiry} />
          <span>{t(m.form.noExpiry)}</span>
        </label>
        {noExpiry || defaultExpiryMonths === undefined ? null : (
          <p className="text-muted-fg text-xs">
            {defaultExpiryMonths === null
              ? t(m.form.noExpiryHintNone)
              : t(m.form.noExpiryHint, { months: defaultExpiryMonths })}
          </p>
        )}
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={notify} onCheckedChange={setNotify} />
          <span>{t(m.form.notify)}</span>
        </label>
        {problem ? (
          <p role="alert" className="text-bad-fg text-sm">
            {problem}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

function AdjustDialog({
  client,
  account,
  codes,
  onClose,
}: {
  client: Client;
  account: StoreCreditAccount;
  codes: readonly { code: string; label: string }[] | null;
  onClose: () => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const { problem, setProblem, fail } = useProblem();
  const [amount, setAmount] = useState('');
  const [reasonCode, setReasonCode] = useState(codes?.[0]?.code ?? '');
  const [customerNote, setCustomerNote] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = SIGNED.test(amount.trim()) && Number(amount) !== 0 && reasonCode.trim() !== '';

  const submit = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await callOperation(client, storeCreditAccountAdjust, {
        id: account.id,
        amount: amount.trim(),
        reason_code: reasonCode.trim(),
        note: note.trim() === '' ? null : note.trim(),
        customer_visible_note: customerNote.trim() === '' ? null : customerNote.trim(),
        expected_version: account.version,
      });
      await queryClient.invalidateQueries();
      onClose();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t(m.adjustTitle, { currency: account.currency })}
      description={t(m.form.approval)}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t(m.cancel)}
          </Button>
          <Button
            variant="primary"
            disabled={!valid || busy}
            onClick={() => {
              void submit();
            }}
          >
            {t(m.adjustSubmit)}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t(m.form.signedAmount)}>
          <Input
            inputMode="decimal"
            className="num"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
            }}
          />
        </Field>
        {amount.trim() !== '' && !SIGNED.test(amount.trim()) ? (
          <p className="text-bad-fg text-xs">{t(m.form.amountInvalid)}</p>
        ) : null}
        <ReasonCode codes={codes} value={reasonCode} onChange={setReasonCode} />
        <Field label={t(m.form.customerNote)}>
          <Input
            maxLength={200}
            value={customerNote}
            onChange={(event) => {
              setCustomerNote(event.target.value);
            }}
          />
        </Field>
        <Field label={t(m.form.note)}>
          <Textarea
            maxLength={1000}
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
  );
}

function FreezeDialog({
  client,
  account,
  unfreeze,
  onClose,
}: {
  client: Client;
  account: StoreCreditAccount;
  unfreeze: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const { problem, setProblem, fail } = useProblem();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await callOperation(
        client,
        unfreeze ? storeCreditAccountUnfreeze : storeCreditAccountFreeze,
        {
          id: account.id,
          reason: reason.trim(),
        },
      );
      await queryClient.invalidateQueries();
      onClose();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t(unfreeze ? m.unfreezeTitle : m.freezeTitle, { currency: account.currency })}
      {...(unfreeze ? {} : { description: t(m.freezeBody) })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t(m.cancel)}
          </Button>
          <Button
            variant={unfreeze ? 'primary' : 'danger'}
            disabled={reason.trim() === '' || busy}
            onClick={() => {
              void submit();
            }}
          >
            {t(unfreeze ? m.unfreeze : m.freeze)}
          </Button>
        </>
      }
    >
      <Field label={t(m.form.reason)}>
        <Textarea
          maxLength={500}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      </Field>
      {problem ? (
        <p role="alert" className="text-bad-fg mt-2 text-sm">
          {problem}
        </p>
      ) : null}
    </Dialog>
  );
}

function HistorySheet({
  client,
  account,
  onClose,
}: {
  client: Client;
  account: StoreCreditAccount;
  onClose: () => void;
}) {
  const t = useT();
  const format = useFormat();
  const history = useQuery(storeCreditHistoryQuery(client, account.id));
  const items = history.data?.items ?? [];
  return (
    <Sheet
      open
      size="lg"
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t(m.historyTitle, { currency: account.currency })}
    >
      <SectionCard
        hue="neutral"
        icon={Clock}
        title={t(m.history)}
        loading={history.isPending}
        skeleton={<TimelineRowsShape rows={4} />}
      >
        {items.length === 0 ? (
          <p className="text-muted-fg px-4 py-3">{t(m.historyEmpty)}</p>
        ) : (
          <Timeline label={t(m.history)}>
            {items.map((entry, index) => {
              const day = format.date(entry.occurred_at, 'full');
              const previous = items[index - 1];
              const next = items[index + 1];
              const debit = Number(entry.amount) < 0;
              const reason = entry.reason_code ?? entry.customer_visible_note ?? entry.note;
              const facts = [
                t(m.source[entry.source]),
                t(m.balanceAfter, { amount: format.money(entry.balance_after, entry.currency) }),
                entry.lot_expires_at
                  ? t(m.expiresOn, { date: format.date(entry.lot_expires_at) })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ');
              return (
                <Fragment key={entry.id}>
                  {previous && format.date(previous.occurred_at, 'full') === day ? null : (
                    <TimelineDay>{day}</TimelineDay>
                  )}
                  <TimelineEntry
                    icon={debit ? Minus : Plus}
                    hue="payment"
                    time={format.time(entry.occurred_at, 'short')}
                    dateTime={entry.occurred_at}
                    last={!next || format.date(next.occurred_at, 'full') !== day}
                    title={
                      <>
                        <span>{t(m.type[entry.type])}</span>
                        <span className={`num ${debit ? 'text-bad-fg' : 'text-ok-fg'}`}>
                          {format.money(entry.amount, entry.currency)}
                        </span>
                      </>
                    }
                  >
                    {reason ? <p className="mt-0.5 break-words">{reason}</p> : null}
                    <p className="text-muted-fg num text-xs">{facts}</p>
                  </TimelineEntry>
                </Fragment>
              );
            })}
          </Timeline>
        )}
      </SectionCard>
    </Sheet>
  );
}

/**
 * F13 §12.12 the customer's store credit (slice F13.19): one card per currency with the balance,
 * the earliest expiry, the frozen badge and Adjust, History, Freeze/Unfreeze; Add credit above.
 */
export function StoreCreditPanel(props: Props) {
  const t = useT();
  return (
    <Suspense fallback={<SectionCard hue="payment" icon={Wallet} title={t(m.tab)} loading />}>
      <StoreCreditAccounts {...props} />
    </Suspense>
  );
}

function StoreCreditAccounts({ client, customerId, currencies, canWrite, canReadSettings }: Props) {
  const t = useT();
  const format = useFormat();
  const { data } = useSuspenseQuery(customerStoreCreditQuery(client, customerId));
  const settings = useQuery({ ...storeCreditSettingsQuery(client), enabled: canReadSettings });
  const codes = settings.data?.store_credit_reason_codes ?? null;
  const [action, setAction] = useState<Action | null>(null);
  const close = () => {
    setAction(null);
  };

  return (
    <div className="flex flex-col gap-4">
      {canWrite ? (
        <div>
          <Button
            variant="secondary"
            disabled={currencies.length === 0}
            onClick={() => {
              setAction({ kind: 'add' });
            }}
          >
            {t(m.add)}
          </Button>
        </div>
      ) : null}
      {data.items.length === 0 ? (
        <p className="text-muted-fg text-sm">{t(m.empty)}</p>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          {data.items.map((account) => (
            <SectionCard
              key={account.id}
              hue="payment"
              icon={Wallet}
              title={t(m.balance, { currency: account.currency })}
              aside={
                account.status === 'frozen' ? (
                  <StatusBadge tone="warn">{t(m.frozen)}</StatusBadge>
                ) : account.status === 'closed' ? (
                  <StatusBadge tone="neutral">{t(m.closed)}</StatusBadge>
                ) : null
              }
            >
              <div className="flex flex-col gap-2 px-4 py-3">
                <p className="num text-2xl font-semibold">
                  {format.money(account.balance, account.currency)}
                </p>
                {account.next_expiry_at ? (
                  <p className="text-muted-fg text-xs">
                    {t(m.nextExpiry, { date: format.date(account.next_expiry_at) })}
                  </p>
                ) : null}
                <p className="text-muted-fg text-xs">
                  {t(m.lifetime, {
                    credited: format.money(account.lifetime_credited, account.currency),
                    debited: format.money(account.lifetime_debited, account.currency),
                  })}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setAction({ kind: 'history', account });
                    }}
                  >
                    {t(m.history)}
                  </Button>
                  {canWrite && account.status !== 'closed' ? (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setAction({ kind: 'adjust', account });
                        }}
                      >
                        {t(m.adjust)}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setAction({
                            kind: account.status === 'frozen' ? 'unfreeze' : 'freeze',
                            account,
                          });
                        }}
                      >
                        {t(account.status === 'frozen' ? m.unfreeze : m.freeze)}
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            </SectionCard>
          ))}
        </div>
      )}
      {action?.kind === 'add' ? (
        <AddCreditDialog
          client={client}
          customerId={customerId}
          currencies={currencies}
          codes={codes}
          defaultExpiryMonths={settings.data?.store_credit_default_expiry_months}
          onClose={close}
        />
      ) : null}
      {action?.kind === 'adjust' ? (
        <AdjustDialog client={client} account={action.account} codes={codes} onClose={close} />
      ) : null}
      {action?.kind === 'freeze' || action?.kind === 'unfreeze' ? (
        <FreezeDialog
          client={client}
          account={action.account}
          unfreeze={action.kind === 'unfreeze'}
          onClose={close}
        />
      ) : null}
      {action?.kind === 'history' ? (
        <HistorySheet client={client} account={action.account} onClose={close} />
      ) : null}
    </div>
  );
}
