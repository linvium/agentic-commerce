import { callOperation } from '@commerce/api-client';
import {
  stocktakeCancel,
  stocktakeReopen,
  stocktakeStart,
  stocktakeSubmit,
} from '@commerce/contracts';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi, Link, useRouter } from '@tanstack/react-router';
import {
  Ban,
  Boxes,
  Check,
  History,
  Play,
  Plus,
  Send,
  ShieldCheck,
  StickyNote,
  Warehouse,
} from 'lucide-react';
import { useState } from 'react';
import { downloadCsv } from '../../../shared/csv';
import {
  DetailPageBody,
  KeyValue,
  KeyValueList,
  SectionCard,
  Timeline,
  TimelineEntry,
} from '../../../shared/detail';
import { UnsavedChangesDialog, useUnsavedGuard } from '../../../shared/form';
import { useFormat, useT } from '../../../shared/i18n';
import {
  Button,
  ConfirmDialog,
  PageHeader,
  StatusBadge,
  SurfaceCanvas,
  useToast,
} from '../../../shared/ui';
import { stocktakeQuery } from '../api/count-queries';
import { StocktakeCounting } from '../components/stocktake-counting';
import { StocktakeEdit } from '../components/stocktake-edit';
import { StocktakeLinesTable } from '../components/stocktake-lines-table';
import { StocktakeReview, VarianceSummary } from '../components/stocktake-review';
import { useCountQueue } from '../hooks/use-count-queue';
import { useInventory } from '../hooks/use-inventory';
import { apiMessage } from '../lib/api-message';
import { stocktakeMessages as m } from '../lib/stocktake-messages';
import { STOCKTAKE_STATUS } from '../lib/stocktake-status';
import { varianceCsv } from '../lib/variance-csv';

const route = getRouteApi('/$orgSlug/$storeSlug/$envSlug/inventory/stocktakes/$stocktakeId');

/** §12.9 one stocktake: the draft, the counting view, the review and the posted result. */
export function StocktakePage() {
  const t = useT();
  const format = useFormat();
  const { show } = useToast();
  const queryClient = useQueryClient();
  const { stocktakeId, orgSlug, storeSlug, envSlug } = route.useParams();
  const router = useRouter();
  const { client, allowed, warehouseName } = useInventory();
  const { data: take } = useSuspenseQuery(stocktakeQuery(client, stocktakeId));
  const [step, setStep] = useState<'edit' | 'submit' | 'cancel' | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const counts = useCountQueue(client, stocktakeId, (error) => {
    setProblem(apiMessage(error, t(m.counting.rejected)));
  });
  const guard = useUnsavedGuard(counts.waiting > 0);
  const canCount = allowed('inventory:stocktake');
  const canApprove = allowed('inventory:stocktake_approve');
  const status = STOCKTAKE_STATUS[take.status];
  const open = take.status !== 'completed' && take.status !== 'cancelled';

  const run = async (
    operation:
      | typeof stocktakeStart
      | typeof stocktakeSubmit
      | typeof stocktakeReopen
      | typeof stocktakeCancel,
    done: string,
  ) => {
    setStep(null);
    setBusy(true);
    setProblem(null);
    try {
      await callOperation(client, operation, { id: take.id });
      show({ message: done });
    } catch (error) {
      setProblem(apiMessage(error, t(m.page.failed)));
    } finally {
      setBusy(false);
      await queryClient.invalidateQueries();
    }
  };
  const moments = [
    [m.page.created, take.created_at, Plus],
    [m.page.started, take.started_at, Play],
    [m.page.submitted, take.submitted_at, Send],
    [m.page.completed, take.completed_at, Check],
    [m.page.cancelled, take.cancelled_at, Ban],
  ] as const;
  const alert = problem ? (
    <p role="alert" className="text-bad-fg text-sm">
      {problem}
    </p>
  ) : null;
  const details = (
    <SectionCard hue="delivery" icon={Warehouse} title={t(m.page.details)}>
      <KeyValueList>
        <KeyValue label={t(m.columns.warehouse)}>{warehouseName(take.warehouse_id)}</KeyValue>
        <KeyValue label={t(m.columns.scope)}>{t(m.scope[take.scope.type])}</KeyValue>
      </KeyValueList>
    </SectionCard>
  );
  const listHref = `/${orgSlug}/${storeSlug}/${envSlug}/inventory/stocktakes`;

  return (
    <SurfaceCanvas>
      <PageHeader
        title={t(m.page.heading, { number: take.number, name: take.name })}
        back={{
          label: t(m.title),
          href: listHref,
          onBack: () => {
            void router.navigate({ href: listHref });
          },
        }}
        actions={
          <>
            {open && canCount ? (
              <Button
                disabled={busy}
                onClick={() => {
                  setStep('cancel');
                }}
              >
                {t(m.page.cancel)}
              </Button>
            ) : null}
            {take.status === 'draft' && canCount ? (
              <>
                <Button
                  disabled={busy}
                  onClick={() => {
                    setStep('edit');
                  }}
                >
                  {t(m.page.edit)}
                </Button>
                <Button
                  variant="primary"
                  disabled={busy}
                  onClick={() => void run(stocktakeStart, t(m.page.startedToast))}
                >
                  {t(m.page.start)}
                </Button>
              </>
            ) : null}
            {take.status === 'counting' && canCount ? (
              <Button
                variant="primary"
                disabled={busy || counts.waiting > 0 || take.counted_line_count === 0}
                onClick={() => {
                  setStep('submit');
                }}
              >
                {t(m.page.submit)}
              </Button>
            ) : null}
            {take.status === 'review' && canApprove ? (
              <Button
                disabled={busy}
                onClick={() => void run(stocktakeReopen, t(m.page.reopenedToast))}
              >
                {t(m.page.reopen)}
              </Button>
            ) : null}
            {take.status === 'completed' ? (
              <>
                <Button
                  onClick={() => {
                    downloadCsv(`${take.number}.csv`, varianceCsv(take, t));
                  }}
                >
                  {t(m.page.export)}
                </Button>
                <Button asChild>
                  <Link
                    from="/$orgSlug/$storeSlug/$envSlug/inventory/stocktakes/$stocktakeId"
                    to="/$orgSlug/$storeSlug/$envSlug/inventory/movements"
                    search={{ q: take.number }}
                  >
                    {t(m.page.movements)}
                  </Link>
                </Button>
              </>
            ) : null}
          </>
        }
      >
        <StatusBadge tone={status.tone}>{t(status.label)}</StatusBadge>
      </PageHeader>
      {take.status === 'counting' || take.status === 'review' ? (
        // The counting and review tools keep the full width.
        <div className="flex flex-col gap-5 p-6">
          <div className="text-muted-fg flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="text-fg">{warehouseName(take.warehouse_id)}</span>
            <span>{t(m.scope[take.scope.type])}</span>
            {moments.map(([label, at]) =>
              at === null ? null : (
                <span key={label.key}>
                  {t(label)} {format.dateTime(at)}
                </span>
              ),
            )}
          </div>
          {take.note ? <p className="text-sm">{take.note}</p> : null}
          {alert}
          {take.status === 'counting' ? (
            <StocktakeCounting client={client} take={take} counts={counts} canCount={canCount} />
          ) : canApprove ? (
            <StocktakeReview client={client} id={take.id} />
          ) : (
            <p className="text-sm">{t(m.page.awaiting)}</p>
          )}
        </div>
      ) : (
        <DetailPageBody
          top={alert}
          main={
            take.status === 'completed' ? (
              <SectionCard hue="items" icon={Boxes} title={t(m.page.items)} count={take.line_count}>
                <div className="px-4 py-3">
                  <StocktakeLinesTable take={take} selected={[]} />
                </div>
              </SectionCard>
            ) : (
              <>
                {details}
                {take.status === 'draft' ? (
                  <p className="text-muted-fg text-sm">{t(m.page.draftHint)}</p>
                ) : null}
              </>
            )
          }
          rail={
            <>
              {take.status === 'completed' ? (
                <>
                  <SectionCard hue="risk" icon={ShieldCheck} title={t(m.page.differences)}>
                    <div className="px-4 py-3">
                      <VarianceSummary take={take} />
                    </div>
                  </SectionCard>
                  {details}
                </>
              ) : null}
              <SectionCard hue="neutral" icon={History} title={t(m.page.history)}>
                <Timeline label={t(m.page.history)}>
                  {moments
                    .flatMap(([label, at, icon]) => (at === null ? [] : [{ label, at, icon }]))
                    .reverse()
                    .map(({ label, at, icon }, index, all) => (
                      <TimelineEntry
                        key={label.key}
                        icon={icon}
                        hue={label === m.page.cancelled ? 'bad' : 'neutral'}
                        title={t(label)}
                        time={format.dateTime(at)}
                        dateTime={at}
                        last={index === all.length - 1}
                      />
                    ))}
                </Timeline>
              </SectionCard>
              {take.note ? (
                <SectionCard hue="neutral" icon={StickyNote} title={t(m.page.note)}>
                  <p className="px-4 py-3 whitespace-pre-wrap">{take.note}</p>
                </SectionCard>
              ) : null}
            </>
          }
        />
      )}
      {step === 'edit' ? (
        <StocktakeEdit
          client={client}
          take={take}
          onClose={() => {
            setStep(null);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={step === 'submit'}
        onOpenChange={() => {
          setStep(null);
        }}
        title={t(m.page.submit)}
        body={t(m.page.submitBody, { pending: take.line_count - take.counted_line_count })}
        confirmLabel={t(m.page.submit)}
        onConfirm={() => void run(stocktakeSubmit, t(m.page.submittedToast))}
      />
      <ConfirmDialog
        open={step === 'cancel'}
        onOpenChange={() => {
          setStep(null);
        }}
        title={t(m.page.cancel)}
        body={t(m.page.cancelBody, { number: take.number })}
        confirmLabel={t(m.page.cancel)}
        destructive
        onConfirm={() => void run(stocktakeCancel, t(m.page.cancelledToast))}
      />
      <UnsavedChangesDialog guard={guard} />
    </SurfaceCanvas>
  );
}
