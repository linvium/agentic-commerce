import type { ApiKey } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { Activity, History, KeyRound, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useAccess } from '../../../shared/access';
import {
  KeyValue,
  KeyValueList,
  LinesSkeleton,
  SectionCard,
  SheetSkeleton,
} from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import { Button, CopyButton, ErrorPanel, Sheet, StatusBadge } from '../../../shared/ui';
import { ResourceHistory } from '../../audit-log';
import { apiKeyQuery, keyRequestsQuery } from '../api/queries';
import { useEnvironment } from '../hooks/use-environment';
import { apiKeyMessages as m } from '../lib/messages';
import { accessLabel, creatorLabel, isLive, KEY_STATUS, kindLabel, tokenOf } from '../lib/present';

function KeySection({ apiKey }: { apiKey: ApiKey }) {
  const t = useT();
  const format = useFormat();
  const status = KEY_STATUS[apiKey.status];
  const used = apiKey.last_used_at;
  return (
    <SectionCard
      hue="neutral"
      icon={KeyRound}
      title={t(m.sheet.key)}
      aside={<StatusBadge tone={status.tone}>{t(status.label)}</StatusBadge>}
    >
      <KeyValueList>
        <KeyValue label={t(m.columns.token)} mono>
          <span className="flex items-center justify-end gap-2">
            <code className="text-xs break-all">{tokenOf(apiKey)}</code>
            {apiKey.token ? <CopyButton text={apiKey.token} label={t(m.actions.copyKey)} /> : null}
          </span>
        </KeyValue>
        <KeyValue label={t(m.columns.kind)}>{t(kindLabel(apiKey))}</KeyValue>
        {apiKey.mode ? (
          <KeyValue label={t(m.columns.mode)}>{t(m.modes[apiKey.mode])}</KeyValue>
        ) : null}
        {apiKey.description ? (
          <KeyValue label={t(m.form.description)}>{apiKey.description}</KeyValue>
        ) : null}
        <KeyValue label={t(m.columns.lastUsed)}>
          {used === null
            ? t(m.neverUsed)
            : apiKey.last_used_ip === null
              ? format.dateTime(used)
              : t(m.sheet.fromIp, { time: format.dateTime(used), ip: apiKey.last_used_ip })}
        </KeyValue>
        {apiKey.status === 'rolling_expiry' && apiKey.overlap_ends_at ? (
          <KeyValue label={t(m.columns.status)}>
            {t(m.worksUntil, { date: format.dateTime(apiKey.overlap_ends_at) })}
          </KeyValue>
        ) : null}
        <KeyValue label={t(m.columns.expires)}>
          {apiKey.expires_at === null ? t(m.never) : format.dateTime(apiKey.expires_at)}
        </KeyValue>
        {apiKey.revoked_at ? (
          <KeyValue label={t(m.sheet.revoked)}>{format.dateTime(apiKey.revoked_at)}</KeyValue>
        ) : null}
        {apiKey.created_by ? (
          <KeyValue label={t(m.columns.createdBy)}>{creatorLabel(t, apiKey)}</KeyValue>
        ) : null}
        <KeyValue label={t(m.columns.created)}>{format.dateTime(apiKey.created_at)}</KeyValue>
        <KeyValue label={t(m.sheet.id)} mono>
          {apiKey.id}
        </KeyValue>
      </KeyValueList>
    </SectionCard>
  );
}

function AccessSection({ apiKey }: { apiKey: ApiKey }) {
  const t = useT();
  const { channels } = useEnvironment().dashboard;
  const nameOf = (id: string) => channels.find((channel) => channel.id === id)?.name ?? id;
  const origins = apiKey.allowed_origins ?? [];
  const addresses = apiKey.ip_allowlist ?? [];
  return (
    <SectionCard
      hue="risk"
      icon={ShieldCheck}
      title={t(m.sheet.access)}
      aside={<span className="text-muted-fg">{accessLabel(t, apiKey)}</span>}
    >
      <KeyValueList>
        {apiKey.kind === 'publishable' ? (
          <>
            <KeyValue label={t(m.columns.channels)}>
              {(apiKey.channel_ids ?? []).map(nameOf).join(', ')}
            </KeyValue>
            {apiKey.default_channel_id ? (
              <KeyValue label={t(m.form.defaultChannel)}>
                {nameOf(apiKey.default_channel_id)}
              </KeyValue>
            ) : null}
            <KeyValue label={t(m.form.origins)}>
              {origins.includes('*')
                ? t(m.sheet.anyWebsite)
                : origins.length === 0
                  ? t(m.sheet.noWebsite)
                  : origins.join(', ')}
            </KeyValue>
          </>
        ) : (
          <>
            <KeyValue label={t(m.form.ips)}>
              {addresses.length === 0 ? t(m.sheet.anyAddress) : addresses.join(', ')}
            </KeyValue>
            <KeyValue label={t(m.form.rate)}>
              {apiKey.server_rate_per_second === null
                ? t(m.sheet.planRate)
                : t(m.sheet.perSecond, { count: apiKey.server_rate_per_second })}
            </KeyValue>
          </>
        )}
      </KeyValueList>
      {apiKey.kind === 'restricted' ? (
        <ul className="border-border flex flex-wrap gap-1.5 border-t px-4 py-3">
          {(apiKey.permissions ?? []).map((code) => (
            <li key={code}>
              <code className="bg-subtle rounded px-1.5 py-0.5 text-xs">{code}</code>
            </li>
          ))}
        </ul>
      ) : null}
    </SectionCard>
  );
}

function RequestsSection({ id }: { id: string }) {
  const t = useT();
  const format = useFormat();
  const { client } = useEnvironment();
  const found = useQuery(keyRequestsQuery(client, id));
  return (
    <SectionCard
      hue="neutral"
      icon={Activity}
      title={t(m.sheet.requests)}
      loading={found.isPending}
      skeleton={<LinesSkeleton />}
    >
      {found.isError ? (
        <div className="p-4">
          <ErrorPanel error={found.error} onRetry={() => void found.refetch()} />
        </div>
      ) : found.data?.items.length === 0 ? (
        <p className="text-muted-fg px-4 py-3">{t(m.sheet.requestsEmpty)}</p>
      ) : (
        <ul className="divide-border divide-y">
          {found.data?.items.map((log) => (
            <li key={log.id} className="flex items-center gap-3 px-4 py-2">
              <StatusBadge tone={log.status_code >= 400 ? 'bad' : 'ok'}>
                {log.status_code}
              </StatusBadge>
              <span className="min-w-0 flex-1">
                <code className="block truncate text-xs">{log.operation ?? log.path}</code>
                {log.error_code ? (
                  <span className="text-muted-fg text-xs">{log.error_code}</span>
                ) : null}
              </span>
              <span className="num text-muted-fg text-xs">
                {t(m.sheet.duration, { ms: log.duration_ms })}
              </span>
              <time className="text-muted-fg text-xs" dateTime={log.started_at}>
                {format.relative(log.started_at)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function HistorySection({ id }: { id: string }) {
  const t = useT();
  const { orgSlug, environmentId } = useEnvironment();
  const [open, setOpen] = useState(false);
  return (
    <SectionCard
      hue="neutral"
      icon={History}
      title={t(m.sheet.history)}
      aside={
        <Button
          size="sm"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          {t(open ? m.sheet.hideHistory : m.sheet.showHistory)}
        </Button>
      }
    >
      {open ? (
        <div className="overflow-x-auto px-4 py-3">
          <ResourceHistory
            organization={orgSlug}
            environmentId={environmentId}
            resourceType="api_key"
            resourceId={id}
          />
        </div>
      ) : null}
    </SectionCard>
  );
}

type KeySheetProps = {
  id: string;
  onClose: () => void;
  onEdit: (key: ApiKey) => void;
  onRotate: (key: ApiKey) => void;
  onRevoke: (key: ApiKey) => void;
};

/** §12.2 one key: what it is, what it may do, its last requests and its history. */
export function KeySheet({ id, onClose, onEdit, onRotate, onRevoke }: KeySheetProps) {
  const t = useT();
  const { can } = useAccess();
  const { client } = useEnvironment();
  const found = useQuery(apiKeyQuery(client, id));
  const key = found.data;
  const live = key !== undefined && isLive(key);
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="md"
      title={key?.name ?? t(m.title)}
      {...(live && can('api_keys:write')
        ? {
            footer: (
              <>
                {key.status === 'active' ? (
                  <Button
                    onClick={() => {
                      onRotate(key);
                    }}
                  >
                    {t(m.actions.rotate)}
                  </Button>
                ) : null}
                <Button
                  variant="primary"
                  onClick={() => {
                    onEdit(key);
                  }}
                >
                  {t(m.actions.edit)}
                </Button>
              </>
            ),
          }
        : {})}
      {...(live && can('api_keys:revoke')
        ? {
            footerStart: (
              <Button
                variant="danger-outline"
                onClick={() => {
                  onRevoke(key);
                }}
              >
                {t(m.actions.revoke)}
              </Button>
            ),
          }
        : {})}
    >
      {found.isError ? (
        <ErrorPanel error={found.error} onRetry={() => void found.refetch()} />
      ) : null}
      {found.isPending ? <SheetSkeleton /> : null}
      {key ? (
        <div className="flex flex-col gap-4">
          <KeySection apiKey={key} />
          <AccessSection apiKey={key} />
          {can('developer_logs:read') ? <RequestsSection id={key.id} /> : null}
          <HistorySection id={key.id} />
        </div>
      ) : null}
    </Sheet>
  );
}
