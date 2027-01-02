import { ApiRequestError, callOperation, type ApiClientOptions } from '@commerce/api-client';
import {
  CUSTOMER_MERGE_MOVED_VALUES,
  customerList,
  customerMerge,
  type Customer,
  type CustomerMergeField,
  type CustomerMergeResult,
} from '@commerce/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useFormat, useT } from '../../../shared/i18n';
import { EntityPicker, type PickerOption } from '../../../shared/inputs';
import {
  Button,
  Dialog,
  Input,
  RadioGroup,
  RadioGroupItem,
  Skeleton,
  SkeletonRegion,
  useToast,
} from '../../../shared/ui';
import { customerQuery, mergePreviewQuery, type Overrides } from '../api/queries';
import { canStay, defaultTarget, differingFields, type CustomerPair } from '../lib/merge';
import { mergeMessages as m } from '../lib/merge-messages';
import { customerName } from '../lib/types';
import { CustomerFacts } from './customer-facts';

type Client = ApiClientOptions & { environmentId: string };
type Step = 'target' | 'fields' | 'confirm';

const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

/** "Merge with…" of a customer: finds the other one, then opens the wizard. */
export function MergeWithDialog({
  client,
  customer,
  onClose,
}: {
  client: Client;
  customer: Customer;
  onClose: () => void;
}) {
  const t = useT();
  const [picked, setPicked] = useState<PickerOption | null>(null);
  const other = useQuery({
    ...customerQuery(client, client.environmentId, picked?.id ?? ''),
    enabled: picked !== null,
  });
  if (other.data) {
    return <MergeWizard client={client} pair={[customer, other.data]} onClose={onClose} />;
  }
  const search = async (query: string, signal: AbortSignal): Promise<PickerOption[]> => {
    const page = await callOperation(
      client,
      customerList,
      { first: 20, search: query },
      { signal },
    );
    return page.items
      .filter((row) => row.id !== customer.id)
      .map((row) => ({ id: row.id, label: customerName(row), secondary: row.email }));
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t(m.wizard.title)}
      description={t(m.wizard.pickBody)}
    >
      <div className="flex min-h-64 flex-col gap-1 text-sm">
        <EntityPicker
          label={t(m.wizard.pick)}
          placeholder={t(m.wizard.pickPlaceholder)}
          queryKey={['customer-merge', client.environmentId, customer.id]}
          value={picked === null ? [] : [picked]}
          search={search}
          onChange={(value) => {
            setPicked(value[0] ?? null);
          }}
        />
        {other.isError ? (
          <p role="alert" className="text-bad-fg">
            {t(m.wizard.failed)}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

/** F14 §12.3: which profile stays, which values stay, what moves, and the typed confirmation. */
export function MergeWizard({
  client,
  pair,
  onClose,
  onMerged = onClose,
}: {
  client: Client;
  pair: CustomerPair;
  onClose: () => void;
  /** After the merge, before the page of the customer that stays opens. */
  onMerged?: () => void;
}) {
  const t = useT();
  const format = useFormat();
  const id = useId();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { show } = useToast();
  const params = storeRoute.useParams();
  const [targetId, setTargetId] = useState(() => defaultTarget(pair).id);
  const [fromSource, setFromSource] = useState<readonly CustomerMergeField[]>([]);
  const [position, setPosition] = useState(0);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const [target, source] = pair[0].id === targetId ? pair : [pair[1], pair[0]];
  const differing = differingFields(pair);
  const steps: readonly Step[] =
    differing.length === 0 ? ['target', 'confirm'] : ['target', 'fields', 'confirm'];
  const step = steps[position];
  const overrides: Overrides = Object.fromEntries(fromSource.map((field) => [field, 'source']));
  const preview = useQuery({
    ...mergePreviewQuery(client, source.id, target.id, overrides),
    enabled: step === 'confirm' && !busy,
  });
  const confirmed = typed.trim().toLowerCase() === target.email.toLowerCase();

  const reasonOf = (error: unknown) => {
    const first = error instanceof ApiRequestError ? error.body?.errors[0] : undefined;
    const known = m.refusals[String(first?.details?.['reason'])];
    return known ? t(known) : (first?.message ?? t(m.wizard.failed));
  };
  const merge = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await callOperation(client, customerMerge, {
        source_id: source.id,
        target_id: target.id,
        field_overrides: overrides,
        confirm_text: typed.trim(),
      });
    } catch (error) {
      setProblem(reasonOf(error));
      setBusy(false);
      return;
    }
    show({ message: t(m.wizard.done) });
    onMerged();
    await router.navigate({
      to: '/$orgSlug/$storeSlug/$envSlug/customers/$customerId',
      params: { ...params, customerId: target.id },
    });
    await queryClient.invalidateQueries();
  };
  const valueOf = (customer: Customer, field: CustomerMergeField) =>
    field === 'birth_date' && customer.birth_date !== null
      ? format.date(`${customer.birth_date}T12:00:00Z`)
      : (customer[field] ?? '');

  return (
    <Dialog
      open
      variant="large"
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title={t(m.wizard.title)}
      description={t(m.wizard.step, { step: position + 1, total: steps.length })}
      footerStart={
        position === 0 ? null : (
          <Button
            disabled={busy}
            onClick={() => {
              setProblem(null);
              setPosition(position - 1);
            }}
          >
            {t(m.wizard.back)}
          </Button>
        )
      }
      footer={
        step === 'confirm' ? (
          <Button
            variant="danger"
            disabled={busy || !confirmed || !preview.data}
            onClick={() => void merge()}
          >
            {t(busy ? m.wizard.merging : m.wizard.merge)}
          </Button>
        ) : (
          <Button
            variant="primary"
            onClick={() => {
              setPosition(position + 1);
            }}
          >
            {t(m.wizard.next)}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-4 p-1 text-sm">
        {step === 'target' ? (
          <>
            <div>
              <p id={`${id}-target`} className="font-medium">
                {t(m.wizard.target)}
              </p>
              <p className="text-muted-fg">{t(m.wizard.targetBody)}</p>
            </div>
            <RadioGroup
              aria-labelledby={`${id}-target`}
              className="grid gap-3 md:grid-cols-2"
              value={target.id}
              onValueChange={(value) => {
                setTargetId(value);
                setFromSource([]);
                setTyped('');
              }}
            >
              {pair.map((customer, index) => {
                const allowed = canStay(customer, pair[index === 0 ? 1 : 0]);
                return (
                  <label
                    key={customer.id}
                    htmlFor={`${id}-${customer.id}`}
                    className="border-border has-data-[state=checked]:glow-selected flex items-start gap-2 rounded-lg border p-3"
                  >
                    <RadioGroupItem
                      id={`${id}-${customer.id}`}
                      value={customer.id}
                      disabled={!allowed}
                    />
                    <span className="flex min-w-0 flex-col gap-1">
                      <CustomerFacts customer={customer} />
                      {allowed ? null : (
                        <span className="text-muted-fg text-xs">{t(m.wizard.guestBlocked)}</span>
                      )}
                    </span>
                  </label>
                );
              })}
            </RadioGroup>
          </>
        ) : null}
        {step === 'fields' ? (
          <>
            <div>
              <p className="font-medium">{t(m.wizard.fields)}</p>
              <p className="text-muted-fg">{t(m.wizard.fieldsBody, { email: target.email })}</p>
            </div>
            {differing.map((field) => {
              const label = m.fields[field];
              if (label === undefined) return null;
              return (
                <div key={field} className="flex flex-col gap-1">
                  <span id={`${id}-${field}`} className="text-muted-fg">
                    {t(label)}
                  </span>
                  <RadioGroup
                    aria-labelledby={`${id}-${field}`}
                    className="grid gap-2 md:grid-cols-2"
                    value={fromSource.includes(field) ? source.id : target.id}
                    onValueChange={(value) => {
                      setFromSource(
                        value === source.id
                          ? [...fromSource, field]
                          : fromSource.filter((entry) => entry !== field),
                      );
                    }}
                  >
                    {[target, source].map((customer) => (
                      <label
                        key={customer.id}
                        htmlFor={`${id}-${field}-${customer.id}`}
                        className="border-border flex items-start gap-2 rounded-md border px-3 py-2"
                      >
                        <RadioGroupItem id={`${id}-${field}-${customer.id}`} value={customer.id} />
                        <span className="min-w-0 break-words">{valueOf(customer, field)}</span>
                      </label>
                    ))}
                  </RadioGroup>
                </div>
              );
            })}
          </>
        ) : null}
        {step === 'confirm' ? (
          preview.data ? (
            <>
              <Outcome result={preview.data} email={target.email} />
              <div className="flex flex-col gap-1">
                <p className="text-bad-fg">{t(m.wizard.irreversible, { email: source.email })}</p>
                <label htmlFor={`${id}-typed`}>
                  {t(m.wizard.confirm, { email: target.email })}
                </label>
                <Input
                  id={`${id}-typed`}
                  autoComplete="off"
                  value={typed}
                  onChange={(event) => {
                    setTyped(event.target.value);
                  }}
                />
              </div>
            </>
          ) : preview.isError ? (
            <p role="alert" className="text-bad-fg">
              {reasonOf(preview.error)}
            </p>
          ) : (
            <SkeletonRegion>
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-4 w-64" />
                <Skeleton className="h-4 w-56" />
              </div>
            </SkeletonRegion>
          )
        ) : null}
        {problem ? (
          <p role="alert" className="text-bad-fg">
            {problem}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

/** What the dry run found: the counts that move, and what does not. */
function Outcome({ result, email }: { result: CustomerMergeResult; email: string }) {
  const t = useT();
  const rows = CUSTOMER_MERGE_MOVED_VALUES.filter((key) => (result.moved[key] ?? 0) !== 0);
  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="font-medium">{t(m.wizard.moves, { email })}</p>
        {rows.length === 0 ? (
          <p className="text-muted-fg">{t(m.wizard.nothing)}</p>
        ) : (
          <ul className="grid list-disc gap-x-6 gap-y-1 pl-5 md:grid-cols-2">
            {rows.map((key) => (
              <li key={key}>{t(m.moved[key], { count: result.moved[key] ?? 0 })}</li>
            ))}
          </ul>
        )}
      </div>
      {result.warnings.length === 0 ? null : (
        <div className="bg-warn-bg text-warn-fg flex flex-col gap-1 rounded-md px-3 py-2">
          <p className="font-medium">{t(m.wizard.attention)}</p>
          <ul className="list-disc pl-5">
            {result.warnings.map((warning) => (
              <li key={`${warning.code}:${warning.detail ?? ''}`}>
                {t(m.warnings[warning.code], {
                  count: warning.count,
                  detail: warning.detail ?? '',
                })}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
