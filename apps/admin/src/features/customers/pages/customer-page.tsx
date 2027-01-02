import { ApiRequestError, callOperation } from '@commerce/api-client';
import {
  customerDelete,
  customerDisable,
  customerEnable,
  customerRestore,
  customerStatsRecompute,
  customerUpdate,
} from '@commerce/contracts';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, Link, useRouter } from '@tanstack/react-router';
import { BarChart3, Tag, UserRound, UserRoundPen } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { can, dashboardContextQuery } from '../../dashboard';
import { CustomerPrivacyCard } from '../../data-requests';
import { StoreCreditPanel, storeCreditMessages } from '../../store-credit';
import { CustomerExemptionsCard } from '../../taxes';
import {
  Chip,
  DetailPageBody,
  InitialsAvatar,
  KeyValue,
  KeyValueList,
  SectionCard,
} from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import {
  Button,
  ConfirmDialog,
  Dialog,
  PageHeader,
  StatusBadge,
  SurfaceCanvas,
  Tabs,
  TabsList,
  TabsTrigger,
  Input,
} from '../../../shared/ui';
import { customerQuery } from '../api/queries';
import { ActivityPanel } from '../components/activity-panel';
import { AddressesPanel } from '../components/addresses-panel';
import { DuplicatesCard } from '../components/duplicates-card';
import { MergeWithDialog } from '../components/merge-wizard';
import { OrdersCard } from '../components/orders-card';
import { mergeMessages } from '../lib/merge-messages';
import { customersMessages as m } from '../lib/messages';
import { customerName } from '../lib/types';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/customers/$customerId');
const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

type Tab = 'activity' | 'addresses' | 'store_credit' | 'profile';
type Values = {
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
  company_name: string;
  vat_id: string;
  tags: string;
  note: string;
};

const orNull = (value: string) => (value.trim() === '' ? null : value.trim());

export function CustomerPage() {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { customerId } = route.useParams();
  const params = storeRoute.useParams();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const client = { ...api, environmentId };
  const { data: customer } = useSuspenseQuery(customerQuery(api, environmentId, customerId));
  const { data: dashboard } = useSuspenseQuery(dashboardContextQuery(api, environmentId));
  const editable = customer.status === 'active' || customer.status === 'disabled';
  const canWrite = can(dashboard.permissions, 'customers:write') && editable;
  const canDelete = can(dashboard.permissions, 'customers:delete');
  const canMerge = canWrite && can(dashboard.permissions, 'customers:merge');
  const [merging, setMerging] = useState(false);
  const [tab, setTab] = useState<Tab>('activity');
  const listHref = router.history.location.pathname.replace(/\/[^/]+$/, '');
  // F13 §12.12, §12.14: the store credit card of a registered customer.
  const showCredit = can(dashboard.permissions, 'store_credit:read') && !customer.is_guest_profile;
  const [problem, setProblem] = useState<string | null>(null);
  const [disabling, setDisabling] = useState(false);
  const [reason, setReason] = useState('');
  const [deleting, setDeleting] = useState(false);

  const { register, handleSubmit, formState } = useForm<Values>({
    defaultValues: {
      email: customer.email,
      first_name: customer.first_name ?? '',
      last_name: customer.last_name ?? '',
      phone: customer.phone ?? '',
      company_name: customer.company_name ?? '',
      vat_id: customer.vat_id ?? '',
      tags: customer.tags.join(', '),
      note: customer.note ?? '',
    },
  });

  const run = async (action: () => Promise<unknown>) => {
    setProblem(null);
    try {
      await action();
      await queryClient.invalidateQueries();
    } catch (error) {
      const first = error instanceof ApiRequestError ? error.body?.errors[0] : undefined;
      setProblem(first?.message ?? t(m.detail.actionFailed));
    }
  };

  const save = handleSubmit((values) =>
    run(() =>
      callOperation(client, customerUpdate, {
        id: customer.id,
        email: values.email.trim(),
        first_name: orNull(values.first_name),
        last_name: orNull(values.last_name),
        phone: orNull(values.phone),
        company_name: orNull(values.company_name),
        vat_id: orNull(values.vat_id),
        note: orNull(values.note),
        tags: values.tags
          .split(',')
          .map((tag) => tag.trim())
          .filter((tag) => tag !== ''),
      }),
    ),
  );

  const field = (id: keyof Values, label: string) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={`customer-${id}`} className="text-sm font-medium">
        {label}
      </label>
      <Input id={`customer-${id}`} type="text" disabled={!canWrite} {...register(id)} />
    </div>
  );

  const stats = customer.stats;
  const never = t(m.stats.never);
  const segmentKey = stats.rfm.segment as keyof typeof m.stats.segments | null;
  const segment =
    segmentKey && segmentKey in m.stats.segments ? m.stats.segments[segmentKey] : null;

  return (
    <SurfaceCanvas>
      <PageHeader
        title={customerName(customer)}
        back={{
          label: t(m.title),
          href: listHref,
          onBack: () => {
            void router.navigate({ href: listHref });
          },
        }}
        actions={
          <div className="flex gap-2">
            {canWrite && customer.status === 'active' ? (
              <Button
                onClick={() => {
                  setDisabling(true);
                }}
              >
                {t(m.detail.disable)}
              </Button>
            ) : null}
            {canWrite && customer.status === 'disabled' ? (
              <Button
                onClick={() => {
                  void run(() => callOperation(client, customerEnable, { id: customer.id }));
                }}
              >
                {t(m.detail.enable)}
              </Button>
            ) : null}
            {canMerge ? (
              <Button
                onClick={() => {
                  setMerging(true);
                }}
              >
                {t(mergeMessages.action)}
              </Button>
            ) : null}
            {canDelete && editable ? (
              <Button
                onClick={() => {
                  setDeleting(true);
                }}
              >
                {t(m.detail.delete)}
              </Button>
            ) : null}
            {canDelete && customer.status === 'deleted' ? (
              <Button
                onClick={() => {
                  void run(() => callOperation(client, customerRestore, { id: customer.id }));
                }}
              >
                {t(m.detail.restore)}
              </Button>
            ) : null}
          </div>
        }
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-muted-fg text-sm">
            {t(m.detail.since, { date: format.date(customer.created_at) })}
          </span>
          {customer.is_guest_profile ? <Chip hue="customer">{t(m.badges.guest)}</Chip> : null}
          {customer.status !== 'active' ? (
            <StatusBadge tone={customer.status === 'disabled' ? 'warn' : 'bad'}>
              {t(m.status[customer.status])}
            </StatusBadge>
          ) : null}
        </span>
      </PageHeader>
      <DetailPageBody
        top={
          <>
            {customer.merged_into ? (
              <p role="status" className="bg-subtle rounded-md px-4 py-2 text-sm">
                <Link
                  to="/$orgSlug/$storeSlug/$envSlug/customers/$customerId"
                  params={{ ...params, customerId: customer.merged_into }}
                  className="underline underline-offset-2"
                >
                  {t(m.detail.mergedInto)}
                </Link>
              </p>
            ) : null}
            {customer.erasure_scheduled_for ? (
              <p role="status" className="bg-warn-bg text-warn-fg rounded-md px-4 py-2 text-sm">
                {t(m.detail.erasureScheduled, {
                  date: format.date(customer.erasure_scheduled_for),
                })}
              </p>
            ) : null}
            {problem ? (
              <p role="alert" className="text-bad-fg text-sm">
                {problem}
              </p>
            ) : null}
          </>
        }
        main={
          <>
            <Tabs
              value={tab}
              onValueChange={(value) => {
                setTab(value as Tab);
              }}
            >
              <TabsList>
                <TabsTrigger value="activity">{t(m.detail.tabs.activity)}</TabsTrigger>
                <TabsTrigger value="addresses">{t(m.detail.tabs.addresses)}</TabsTrigger>
                {showCredit ? (
                  <TabsTrigger value="store_credit">{t(storeCreditMessages.tab)}</TabsTrigger>
                ) : null}
                <TabsTrigger value="profile">{t(m.detail.tabs.profile)}</TabsTrigger>
              </TabsList>
            </Tabs>
            {tab === 'activity' ? (
              <>
                {can(dashboard.permissions, 'orders:read') ? (
                  <OrdersCard client={client} customerId={customer.id} total={stats.orders_count} />
                ) : null}
                <ActivityPanel client={client} customerId={customer.id} canWrite={canWrite} />
              </>
            ) : null}
            {tab === 'addresses' ? (
              <AddressesPanel client={client} customerId={customer.id} canWrite={canWrite} />
            ) : null}
            {tab === 'store_credit' && showCredit ? (
              <StoreCreditPanel
                client={client}
                customerId={customer.id}
                currencies={[
                  ...new Set(dashboard.channels.map((channel) => channel.currency)),
                ].sort()}
                canWrite={can(dashboard.permissions, 'store_credit:write') && editable}
                canReadSettings={can(dashboard.permissions, 'discounts:read')}
              />
            ) : null}
            {tab === 'profile' ? (
              <SectionCard hue="neutral" icon={UserRoundPen} title={t(m.profile)}>
                <form
                  className="flex max-w-xl flex-col gap-4 px-4 py-3"
                  onSubmit={(event) => {
                    void save(event);
                  }}
                >
                  {field('email', t(m.form.email))}
                  <div className="grid grid-cols-2 gap-4">
                    {field('first_name', t(m.form.firstName))}
                    {field('last_name', t(m.form.lastName))}
                  </div>
                  {field('phone', t(m.form.phone))}
                  <div className="grid grid-cols-2 gap-4">
                    {field('company_name', t(m.form.company))}
                    {field('vat_id', t(m.form.vatId))}
                  </div>
                  {field('tags', t(m.form.tags))}
                  {field('note', t(m.form.note))}
                  {canWrite ? (
                    <div>
                      <Button type="submit" variant="primary" disabled={formState.isSubmitting}>
                        {t(formState.isSubmitting ? m.form.saving : m.form.save)}
                      </Button>
                    </div>
                  ) : null}
                </form>
              </SectionCard>
            ) : null}
          </>
        }
        rail={
          <>
            <SectionCard hue="payment" icon={BarChart3} title={t(m.stats.title)}>
              <KeyValueList>
                <KeyValue label={t(m.stats.orders)} mono>
                  {format.number(stats.orders_count)}
                </KeyValue>
                <KeyValue label={t(m.stats.ltv)} mono={stats.ltv.currency !== null}>
                  {stats.ltv.currency ? format.money(stats.ltv.amount, stats.ltv.currency) : never}
                </KeyValue>
                <KeyValue label={t(m.stats.aov)} mono={stats.aov.currency !== null}>
                  {stats.aov.currency ? format.money(stats.aov.amount, stats.aov.currency) : never}
                </KeyValue>
                <KeyValue label={t(m.stats.firstOrder)}>
                  {stats.first_order_at ? format.date(stats.first_order_at) : never}
                </KeyValue>
                <KeyValue label={t(m.stats.lastOrder)}>
                  {stats.last_order_at ? format.date(stats.last_order_at) : never}
                </KeyValue>
                <KeyValue label={t(m.stats.segment)}>{segment ? t(segment) : never}</KeyValue>
                <KeyValue label={t(m.stats.refreshed)}>
                  {stats.refreshed_at ? format.date(stats.refreshed_at) : never}
                </KeyValue>
              </KeyValueList>
              {canWrite ? (
                <div className="px-4 pb-3">
                  <Button
                    className="w-full"
                    onClick={() => {
                      void run(() =>
                        callOperation(client, customerStatsRecompute, { id: customer.id }),
                      );
                    }}
                  >
                    {t(m.stats.recompute)}
                  </Button>
                </div>
              ) : null}
            </SectionCard>
            <SectionCard hue="customer" icon={UserRound} title={t(m.contact.title)}>
              <div className="flex items-center gap-3 px-4 pt-3">
                <InitialsAvatar name={customerName(customer)} />
                <span className="min-w-0 font-medium break-words">{customerName(customer)}</span>
              </div>
              <KeyValueList>
                <KeyValue label={t(m.contact.email)}>{customer.email}</KeyValue>
                <KeyValue label={t(m.contact.phone)} mono={customer.phone !== null}>
                  {customer.phone ?? t(m.contact.noPhone)}
                </KeyValue>
                <KeyValue label={t(m.contact.account)}>
                  {t(customer.is_guest_profile ? m.contact.guest : m.contact.registered)}
                </KeyValue>
              </KeyValueList>
            </SectionCard>
            {editable ? (
              <DuplicatesCard client={client} customer={customer} canMerge={canMerge} />
            ) : null}
            {can(dashboard.permissions, 'taxes:read') ? (
              <CustomerExemptionsCard
                client={client}
                customer={{ id: customer.id, name: customerName(customer) }}
                canExempt={can(dashboard.permissions, 'taxes:exempt') && editable}
              />
            ) : null}
            <CustomerPrivacyCard
              client={client}
              customer={customer}
              canExport={can(dashboard.permissions, 'customers:export')}
              canErase={can(dashboard.permissions, 'customers:erase')}
            />
            <SectionCard
              hue="neutral"
              icon={Tag}
              title={t(m.tags.title)}
              aside={
                customer.tags.length === 0 ? (
                  <span className="text-muted-fg">{t(m.tags.none)}</span>
                ) : null
              }
            >
              {customer.tags.length === 0 ? null : (
                <div className="flex flex-wrap gap-1.5 px-4 py-3">
                  {customer.tags.map((tag) => (
                    <Chip key={tag}>{tag}</Chip>
                  ))}
                </div>
              )}
            </SectionCard>
          </>
        }
      />
      {merging ? (
        <MergeWithDialog
          client={client}
          customer={customer}
          onClose={() => {
            setMerging(false);
          }}
        />
      ) : null}
      <Dialog
        open={disabling}
        onOpenChange={setDisabling}
        title={t(m.detail.disableTitle)}
        description={t(m.detail.disableBody)}
        footer={
          <>
            <Button
              onClick={() => {
                setDisabling(false);
              }}
            >
              {t(m.detail.cancel)}
            </Button>
            <Button
              variant="primary"
              disabled={reason.trim() === ''}
              onClick={() => {
                setDisabling(false);
                void run(() =>
                  callOperation(client, customerDisable, {
                    id: customer.id,
                    reason: reason.trim(),
                  }),
                );
              }}
            >
              {t(m.detail.confirmDisable)}
            </Button>
          </>
        }
      >
        <label htmlFor="disable-reason" className="mb-1 block text-sm font-medium">
          {t(m.detail.disableReason)}
        </label>
        <Input
          id="disable-reason"
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      </Dialog>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t(m.detail.deleteTitle)}
        body={t(m.detail.deleteBody)}
        confirmLabel={t(m.detail.confirmDelete)}
        destructive
        onConfirm={() => {
          setDeleting(false);
          void run(() => callOperation(client, customerDelete, { id: customer.id }));
        }}
      />
    </SurfaceCanvas>
  );
}
