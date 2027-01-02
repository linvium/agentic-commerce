import { callOperation } from '@commerce/api-client';
import { webhookReplayJobCancel, type WebhookReplayJob } from '@commerce/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAccess } from '../../../shared/access';
import { TableSkeleton } from '../../../shared/detail';
import { useFormat, useT } from '../../../shared/i18n';
import {
  Button,
  EmptyPanel,
  ErrorPanel,
  StatusBadge,
  useFailureToast,
  type StatusTone,
} from '../../../shared/ui';
import { invalidateWebhooks, replayJobsQuery } from '../api/queries';
import { useEnvironment } from '../hooks/use-environment';
import { webhookMessages as m } from '../lib/messages';

const TONE: Record<WebhookReplayJob['status'], StatusTone> = {
  pending: 'neutral',
  running: 'info',
  completed: 'ok',
  failed: 'bad',
  cancelled: 'neutral',
};

/** §12.3 the replay jobs of an endpoint with their progress. */
export function ReplaysTab({ endpointId }: { endpointId: string }) {
  const t = useT();
  const format = useFormat();
  const failed = useFailureToast();
  const queryClient = useQueryClient();
  const { can } = useAccess();
  const { client } = useEnvironment();
  const jobs = useQuery(replayJobsQuery(client, endpointId));
  const cancel = async (id: string) => {
    try {
      await callOperation(client, webhookReplayJobCancel, { id });
    } catch (error) {
      failed(error);
    }
    await invalidateWebhooks(queryClient);
  };
  const columns = [
    m.replay.created,
    m.replay.period,
    m.replay.source,
    m.replay.status,
    m.replay.progress,
  ];
  if (jobs.isError) return <ErrorPanel error={jobs.error} onRetry={() => void jobs.refetch()} />;
  if (jobs.isPending) return <TableSkeleton headers={columns.map((column) => t(column))} />;
  if (jobs.data.items.length === 0) {
    return <EmptyPanel title={t(m.replay.empty)} body={t(m.replay.emptyBody)} />;
  }
  return (
    <div className="border-border overflow-x-auto rounded-lg border">
      <table className="data-table" aria-label={t(m.tabs.replays)}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col">
                {t(column)}
              </th>
            ))}
            <th scope="col">
              <span className="sr-only">{t(m.actions.cancel)}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {jobs.data.items.map((job) => (
            <tr key={job.id}>
              <td>{format.dateTime(job.created_at)}</td>
              <td>
                {t(m.replay.range, {
                  from: format.dateTime(job.selector.from),
                  to: format.dateTime(job.selector.to),
                })}
              </td>
              <td>{t(m.replay.sources[job.selector.source])}</td>
              <td>
                <StatusBadge tone={TONE[job.status]}>
                  {t(m.replay.statuses[job.status])}
                </StatusBadge>
              </td>
              <td>
                <Progress job={job} />
              </td>
              <td className="text-right">
                {can('webhooks:replay') &&
                (job.status === 'pending' || job.status === 'running') ? (
                  <Button size="sm" onClick={() => void cancel(job.id)}>
                    {t(m.actions.cancel)}
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Progress({ job }: { job: WebhookReplayJob }) {
  const t = useT();
  const format = useFormat();
  if (job.total === null) return null;
  const done = job.succeeded + job.failed;
  return (
    <span className="flex items-center gap-3">
      <span
        role="progressbar"
        aria-label={t(m.replay.progress)}
        aria-valuemin={0}
        aria-valuemax={job.total}
        aria-valuenow={done}
        className="bg-subtle h-1.5 w-28 overflow-hidden rounded-full"
      >
        <span
          className="bg-accent block h-full"
          style={{ width: `${String(job.total === 0 ? 100 : (100 * done) / job.total)}%` }}
        />
      </span>
      <span className="num">
        {t(m.replay.progressOf, { done: format.number(done), total: format.number(job.total) })}
      </span>
      {job.failed > 0 ? (
        <span className="text-bad-fg text-xs">{t(m.replay.failures, { count: job.failed })}</span>
      ) : null}
    </span>
  );
}
