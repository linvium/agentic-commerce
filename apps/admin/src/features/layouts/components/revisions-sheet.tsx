import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useFormat, useT } from '../../../shared/i18n';
import { Button, ConfirmDialog, ErrorPanel, Sheet, StatusBadge } from '../../../shared/ui';
import { revisionsQuery, type Client } from '../api/queries';
import type { LayoutEditor } from '../hooks/use-layout-editor';
import { layoutsMessages as m } from '../lib/messages';
import {
  SkeletonRegion,
  TimelineRowsShape,
  SectionCard,
  Timeline,
  TimelineEntry,
} from '../../../shared/detail';
import { History, Rocket } from 'lucide-react';

/** The published versions of a layout, newest first, with restore into the draft (F27 §12.3). */
export function RevisionsSheet({
  layoutId,
  client,
  editor,
  canRestore,
  open,
  onOpenChange,
}: {
  layoutId: string;
  client: Client;
  editor: LayoutEditor;
  canRestore: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT();
  const format = useFormat();
  const revisions = useInfiniteQuery({ ...revisionsQuery(client, layoutId), enabled: open });
  const rows = revisions.data?.pages.flatMap((page) => page.items) ?? [];
  const [restoring, setRestoring] = useState<{ id: string; number: number } | null>(null);
  const number = restoring?.number ?? 0;
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t(m.revisions.title)}>
      {revisions.isError ? (
        <ErrorPanel error={revisions.error} onRetry={() => void revisions.refetch()} />
      ) : null}
      {revisions.isPending ? (
        <SkeletonRegion>
          <TimelineRowsShape rows={4} />
        </SkeletonRegion>
      ) : null}
      {revisions.isSuccess && rows.length === 0 ? (
        <p className="text-muted-fg text-sm">{t(m.revisions.none)}</p>
      ) : null}
      {rows.length === 0 ? null : (
        <SectionCard hue="neutral" icon={History} title={t(m.revisions.title)}>
          <Timeline label={t(m.revisions.title)}>
            {rows.map((row, index) => (
              <TimelineEntry
                key={row.id}
                icon={Rocket}
                hue="neutral"
                title={
                  <>
                    {t(m.revisions.number, { number: row.number })}
                    {row.current ? (
                      <StatusBadge tone="ok">{t(m.revisions.current)}</StatusBadge>
                    ) : null}
                  </>
                }
                time={format.dateTime(row.published_at)}
                dateTime={row.published_at}
                last={index === rows.length - 1}
              >
                {canRestore ? (
                  <Button
                    size="sm"
                    className="mt-1"
                    aria-label={t(m.revisions.restoreName, { number: row.number })}
                    onClick={() => {
                      setRestoring({ id: row.id, number: row.number });
                    }}
                  >
                    {t(m.revisions.restore)}
                  </Button>
                ) : null}
              </TimelineEntry>
            ))}
          </Timeline>
        </SectionCard>
      )}
      {revisions.hasNextPage ? (
        <Button
          className="mt-3"
          disabled={revisions.isFetchingNextPage}
          onClick={() => void revisions.fetchNextPage()}
        >
          {t(m.loadMore)}
        </Button>
      ) : null}
      <ConfirmDialog
        open={restoring !== null}
        onOpenChange={(next) => {
          if (!next) setRestoring(null);
        }}
        title={t(m.revisions.restoreTitle, { number })}
        body={t(m.revisions.restoreBody)}
        confirmLabel={t(m.revisions.restore)}
        onConfirm={() => {
          if (!restoring) return;
          onOpenChange(false);
          void editor.restore(restoring);
        }}
      />
    </Sheet>
  );
}
