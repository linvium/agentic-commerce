import { callOperation } from '@commerce/api-client';
import { assetSignedUrl, taxExemptionApprove, type TaxExemption } from '@commerce/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useFormat, useT } from '../../../shared/i18n';
import { Button, ErrorPanel, Sheet } from '../../../shared/ui';
import {
  certificateQuery,
  countriesQuery,
  exemptionQuery,
  taxClassesQuery,
  type Client,
} from '../api/queries';
import { problemText } from '../lib/errors';
import { exemptionMessages as m } from '../lib/exemption-messages';
import { isEditable } from '../lib/exemptions';
import { taxMessages } from '../lib/messages';
import { RejectDialog, RevokeDialog, revokeExemption } from './exemption-decisions';
import { ExemptionStatus, Validity } from './exemption-cells';
import { KeyValue, KeyValueList, SectionCard, SheetSkeleton } from '../../../shared/detail';
import { FileText, MapPin, ShieldCheck } from 'lucide-react';

function Certificate({
  client,
  assetId,
  onProblem,
}: {
  client: Client;
  assetId: string;
  onProblem: (problem: string) => void;
}) {
  const t = useT();
  const asset = useQuery(certificateQuery(client, assetId)).data;
  const open = async () => {
    try {
      const { url } = await callOperation(client, assetSignedUrl, {
        id: assetId,
        type: 'original',
        ttl_s: 900,
      });
      window.open(url, '_blank', 'noopener');
    } catch (error) {
      onProblem(problemText(error, t(taxMessages.failed)));
    }
  };
  return (
    <span className="flex flex-col items-end gap-1">
      {asset ? <span>{asset.name}</span> : null}
      <Button size="sm" onClick={() => void open()}>
        {t(m.detail.openFile)}
      </Button>
    </span>
  );
}

function Details({
  client,
  exemption,
  onProblem,
}: {
  client: Client;
  exemption: TaxExemption;
  onProblem: (problem: string) => void;
}) {
  const t = useT();
  const format = useFormat();
  const countries = useQuery(countriesQuery(client)).data?.items ?? [];
  const classes = useQuery(taxClassesQuery(client, client.environmentId)).data?.items ?? [];
  const countryName = (code: string) =>
    countries.find((country) => country.code === code)?.name ?? code;
  const issuer = [
    exemption.issuing_country === null ? null : countryName(exemption.issuing_country),
    exemption.issuing_subdivision,
  ].filter((part) => part !== null);
  return (
    <div className="flex flex-col gap-4">
      <SectionCard
        hue="risk"
        icon={ShieldCheck}
        title={t(m.detail.exemption)}
        aside={<ExemptionStatus exemption={exemption} />}
      >
        <KeyValueList>
          {exemption.rejection_reason === null ? null : (
            <KeyValue label={t(m.detail.rejection)}>{exemption.rejection_reason}</KeyValue>
          )}
          <KeyValue label={t(m.columns.kind)}>{t(m.kinds[exemption.kind])}</KeyValue>
          <KeyValue label={t(m.columns.reason)}>{t(m.reasons[exemption.reason])}</KeyValue>
          {exemption.reason_note === null ? null : (
            <KeyValue label={t(m.detail.note)}>{exemption.reason_note}</KeyValue>
          )}
          <KeyValue label={t(m.columns.valid)}>
            <Validity exemption={exemption} />
          </KeyValue>
          {exemption.reviewed_at === null ? null : (
            <KeyValue label={t(m.detail.reviewed)}>
              {format.dateTime(exemption.reviewed_at)}
            </KeyValue>
          )}
        </KeyValueList>
      </SectionCard>
      <SectionCard hue="delivery" icon={MapPin} title={t(m.columns.where)}>
        <KeyValueList>
          <KeyValue label={t(m.columns.where)}>
            {exemption.countries.length === 0
              ? t(m.everywhere)
              : [...exemption.countries.map(countryName), ...exemption.subdivisions].join(', ')}
          </KeyValue>
          <KeyValue label={t(m.detail.classes)}>
            {exemption.tax_class_ids.length === 0
              ? t(m.allClasses)
              : exemption.tax_class_ids
                  .map((id) => classes.find((row) => row.id === id)?.name ?? id)
                  .join(', ')}
          </KeyValue>
          <KeyValue label={t(m.detail.shipping)}>
            {t(exemption.applies_to_shipping ? m.detail.shippingYes : m.detail.shippingNo)}
          </KeyValue>
        </KeyValueList>
      </SectionCard>
      <SectionCard hue="invoice" icon={FileText} title={t(m.detail.file)}>
        <KeyValueList>
          {exemption.certificate_number === null ? null : (
            <KeyValue label={t(m.columns.certificate)} mono>
              {exemption.certificate_number}
            </KeyValue>
          )}
          {issuer.length === 0 ? null : (
            <KeyValue label={t(m.detail.issuedBy)}>{issuer.join(', ')}</KeyValue>
          )}
          <KeyValue label={t(m.detail.file)}>
            {exemption.certificate_asset_id === null ? (
              t(m.detail.noFile)
            ) : (
              <Certificate
                client={client}
                assetId={exemption.certificate_asset_id}
                onProblem={onProblem}
              />
            )}
          </KeyValue>
        </KeyValueList>
      </SectionCard>
    </div>
  );
}

/** §12.5 one exemption: the certificate and its scope, and the decisions about it. */
export function ExemptionSheet({
  client,
  id,
  name,
  canExempt,
  onEdit,
  onClose,
}: {
  client: Client;
  id: string;
  /** Who it applies to. */
  name: string;
  canExempt: boolean;
  onEdit: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const query = useQuery(exemptionQuery(client, id));
  const exemption = query.data;
  const [asking, setAsking] = useState<'reject' | 'revoke' | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      await action();
      await queryClient.invalidateQueries();
    } catch (error) {
      setProblem(problemText(error, t(taxMessages.failed)));
    }
    setBusy(false);
  };
  const waiting = exemption?.status === 'pending_review';
  const actions =
    canExempt && exemption && isEditable(exemption) ? (
      <>
        <Button onClick={onEdit}>{t(exemption.status === 'expired' ? m.extend : m.edit)}</Button>
        {waiting ? (
          <>
            <Button
              onClick={() => {
                setAsking('reject');
              }}
            >
              {t(m.reject)}
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() =>
                void run(() => callOperation(client, taxExemptionApprove, { id: exemption.id }))
              }
            >
              {t(m.approve)}
            </Button>
          </>
        ) : null}
        {exemption.status === 'active' ? (
          <Button
            variant="danger-outline"
            disabled={busy}
            onClick={() => {
              setAsking('revoke');
            }}
          >
            {t(m.revoke)}
          </Button>
        ) : null}
      </>
    ) : null;
  return (
    <>
      <Sheet
        open
        size="md"
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title={name}
        {...(actions === null ? {} : { footer: actions })}
      >
        {problem === null ? null : (
          <p role="alert" className="text-bad-fg mb-3 text-sm">
            {problem}
          </p>
        )}
        {query.isError ? <ErrorPanel error={query.error} /> : null}
        {query.isPending ? <SheetSkeleton /> : null}
        {exemption ? (
          <Details client={client} exemption={exemption} onProblem={setProblem} />
        ) : null}
      </Sheet>
      {asking === 'reject' && exemption ? (
        <RejectDialog
          client={client}
          exemption={exemption}
          onClose={() => {
            setAsking(null);
          }}
        />
      ) : null}
      {asking === 'revoke' && exemption ? (
        <RevokeDialog
          count={1}
          onClose={() => {
            setAsking(null);
          }}
          onConfirm={() => {
            setAsking(null);
            void run(() => revokeExemption(client, exemption.id));
          }}
        />
      ) : null}
    </>
  );
}
