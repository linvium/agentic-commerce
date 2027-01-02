import { ApiRequestError, callOperation } from '@commerce/api-client';
import {
  gdprRequestCancel,
  gdprRequestDownloadUrl,
  gdprRequestReject,
  gdprRequestRetry,
  type GdprRequest,
} from '@commerce/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ListChecks, ShieldCheck } from 'lucide-react';
import { useId, useState } from 'react';
import { KeyValue, KeyValueList, SectionCard, SheetSkeleton } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import {
  Button,
  ConfirmDialog,
  Dialog,
  ErrorPanel,
  Sheet,
  StatusBadge,
  Textarea,
} from '../../../shared/ui';
import { dataRequestQuery, type Client } from '../api/queries';
import { dataRequestMessages as m } from '../lib/messages';
import { failureOf, REQUEST_STATUS, sectionLabel } from '../lib/present';
import { RequestSubject } from './request-cells';

function useSectionName() {
  const t = useT();
  return (section: string) => {
    const label = sectionLabel(section);
    return label ? t(label) : section;
  };
}

function Sections({ sections }: { sections: GdprRequest['sections'] }) {
  const t = useT();
  const nameOf = useSectionName();
  return (
    <SectionCard hue="risk" icon={ListChecks} title={t(m.sheet.sections)}>
      {sections.length === 0 ? (
        <p className="text-muted-fg px-4 py-3">{t(m.sheet.noSections)}</p>
      ) : (
        <ul className="divide-border divide-y">
          {sections.map((section) => (
            <li key={section.section} className="flex justify-between gap-4 px-4 py-2">
              <span>{nameOf(section.section)}</span>
              {section.status === 'failed' ? (
                <StatusBadge tone="bad">{t(m.sheet.sectionFailed)}</StatusBadge>
              ) : (
                <span className="text-right">
                  <span className="num">{t(m.sheet.records, { count: section.records })}</span>
                  {section.retained > 0 && section.retained_reason ? (
                    <span className="text-muted-fg block text-xs">
                      {t(m.sheet.kept, {
                        count: section.retained,
                        reason: t(m.retained[section.retained_reason]),
                      })}
                    </span>
                  ) : null}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function RejectDialog({
  onClose,
  onReject,
}: {
  onClose: () => void;
  onReject: (reason: string) => void;
}) {
  const t = useT();
  const id = useId();
  const [reason, setReason] = useState('');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t(m.sheet.rejectTitle)}
      description={t(m.sheet.rejectBody)}
      footer={
        <Button
          variant="primary"
          disabled={reason.trim() === ''}
          onClick={() => {
            onReject(reason.trim());
          }}
        >
          {t(m.sheet.reject)}
        </Button>
      }
    >
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor={id}>{t(m.sheet.rejectReason)}</label>
        <Textarea
          id={id}
          rows={2}
          maxLength={1000}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      </div>
    </Dialog>
  );
}

function RequestDetails({
  client,
  request,
  canExport,
  canErase,
}: {
  client: Client;
  request: GdprRequest;
  canExport: boolean;
  canErase: boolean;
}) {
  const t = useT();
  const format = useFormat();
  const nameOf = useSectionName();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState<'cancel' | 'reject' | null>(null);
  const status = REQUEST_STATUS[request.status];
  const waiting = request.status === 'pending' || request.status === 'scheduled';
  const failure = request.failure_reason ? failureOf(request.failure_reason) : null;

  const run = async (action: () => Promise<unknown>) => {
    setAsking(null);
    setBusy(true);
    setProblem(null);
    try {
      await action();
      await queryClient.invalidateQueries();
    } catch (error) {
      const first = error instanceof ApiRequestError ? error.body?.errors[0] : undefined;
      setProblem(
        first?.code === 'ASSET_NOT_DELIVERABLE'
          ? t(m.sheet.preparing)
          : (first?.message ?? t(m.sheet.failed)),
      );
    } finally {
      setBusy(false);
    }
  };
  const download = async () => {
    const { url } = await callOperation(client, gdprRequestDownloadUrl, { id: request.id });
    window.open(url, '_blank', 'noopener');
  };

  return (
    <div className="flex flex-col gap-4 text-sm">
      {request.is_waiting_for_orders ? (
        <p role="status" className="text-warn-fg text-sm">
          {t(m.sheet.waitingForOrders)}
        </p>
      ) : null}
      {request.status === 'pending_verification' ? (
        <p role="status" className="text-muted-fg text-sm">
          {t(m.sheet.unverified)}
        </p>
      ) : null}
      {failure ? (
        <p role="status" className="text-bad-fg text-sm">
          {t(failure.message, { section: nameOf(failure.section ?? '') })}
        </p>
      ) : null}
      <SectionCard
        hue="risk"
        icon={ShieldCheck}
        title={t(m.sheet.request)}
        aside={<StatusBadge tone={status.tone}>{t(status.label)}</StatusBadge>}
      >
        <KeyValueList>
          <KeyValue label={t(m.sheet.id)} mono>
            {request.id}
          </KeyValue>
          <KeyValue label={t(m.columns.subject)}>
            <RequestSubject request={request} />
          </KeyValue>
          <KeyValue label={t(m.columns.source)}>{t(m.sources[request.source])}</KeyValue>
          <KeyValue label={t(m.columns.created)}>{format.dateTime(request.created_at)}</KeyValue>
          {request.scheduled_for ? (
            <KeyValue label={t(m.columns.scheduled)}>
              {format.dateTime(request.scheduled_for)}
            </KeyValue>
          ) : null}
          {request.completed_at ? (
            <KeyValue label={t(m.columns.completed)}>
              {format.dateTime(request.completed_at)}
            </KeyValue>
          ) : null}
          {request.legal_basis_note ? (
            <KeyValue label={t(m.sheet.note)}>{request.legal_basis_note}</KeyValue>
          ) : null}
          {request.rejection_reason ? (
            <KeyValue label={t(m.sheet.rejection)}>{request.rejection_reason}</KeyValue>
          ) : null}
          {request.is_downloadable && request.export_expires_at ? (
            <KeyValue label={t(m.sheet.expires)}>
              {format.dateTime(request.export_expires_at)}
            </KeyValue>
          ) : null}
          {request.type === 'export' && request.status === 'completed' ? (
            <KeyValue label={t(m.sheet.downloads)}>
              {format.number(request.download_count)}
            </KeyValue>
          ) : null}
        </KeyValueList>
      </SectionCard>
      {request.type === 'export' && request.status === 'completed' && !request.is_downloadable ? (
        <p className="text-muted-fg text-sm">{t(m.sheet.expired)}</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {request.is_downloadable && canExport ? (
          <Button variant="primary" disabled={busy} onClick={() => void run(download)}>
            {t(m.sheet.download)}
          </Button>
        ) : null}
        {request.status === 'failed' && canErase ? (
          <Button
            variant="primary"
            disabled={busy}
            onClick={() =>
              void run(() => callOperation(client, gdprRequestRetry, { id: request.id }))
            }
          >
            {t(m.sheet.retry)}
          </Button>
        ) : null}
        {waiting && canErase ? (
          <>
            <Button
              disabled={busy}
              onClick={() => {
                setAsking('cancel');
              }}
            >
              {t(m.sheet.cancel)}
            </Button>
            <Button
              disabled={busy}
              onClick={() => {
                setAsking('reject');
              }}
            >
              {t(m.sheet.reject)}
            </Button>
          </>
        ) : null}
      </div>
      {problem ? (
        <p role="alert" className="text-bad-fg text-sm">
          {problem}
        </p>
      ) : null}
      <Sections sections={request.sections} />
      <ConfirmDialog
        open={asking === 'cancel'}
        onOpenChange={() => {
          setAsking(null);
        }}
        title={t(m.sheet.cancel)}
        body={t(m.sheet.cancelBody)}
        confirmLabel={t(m.sheet.cancel)}
        onConfirm={() =>
          void run(() => callOperation(client, gdprRequestCancel, { id: request.id }))
        }
      />
      {asking === 'reject' ? (
        <RejectDialog
          onClose={() => {
            setAsking(null);
          }}
          onReject={(reason) =>
            void run(() => callOperation(client, gdprRequestReject, { id: request.id, reason }))
          }
        />
      ) : null}
    </div>
  );
}

/** §12.5 one data request: its state, what every module did, the file and the actions. */
export function DataRequestSheet({
  client,
  id,
  canExport,
  canErase,
  onClose,
}: {
  client: Client;
  id: string;
  canExport: boolean;
  canErase: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const found = useQuery(dataRequestQuery(client, id));
  const request = found.data;
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="md"
      title={request ? t(m.sheet.title, { type: t(m.types[request.type]) }) : t(m.title)}
    >
      {found.isError ? (
        <ErrorPanel
          error={found.error}
          onRetry={() => {
            void found.refetch();
          }}
        />
      ) : null}
      {found.isPending ? <SheetSkeleton /> : null}
      {request ? (
        <RequestDetails
          client={client}
          request={request}
          canExport={canExport}
          canErase={canErase}
        />
      ) : null}
    </Sheet>
  );
}
