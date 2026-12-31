import { ApiError, encodePublicId } from '@commerce/contracts';
import { db, runCrossEnv, runInScope, schema, sql } from '@commerce/db';
import { emitEvent } from '@commerce/events';
import { layoutFacts, publicTargetId, type LayoutRow } from './layout-store.js';
import type { LayoutAssetUsages } from './ports.js';

// F27.12 BR-F27-24, BR-F27-36: a whole draft published at a set time, and the version before it
// coming back at another. Shoppers get both on the second, because the Storefront read looks at the
// schedule (`effectiveRevisionId`); the tick then moves `published_revision_id` and announces it.

/** The worker schedules this job (apps/worker/src/jobs); the API runs it. */
export const LAYOUT_SCHEDULE_JOB = 'layouts.schedule';

export const NO_SCHEDULE = {
  scheduled_revision_id: null,
  scheduled_publish_at: null,
  scheduled_return_at: null,
  return_revision_id: null,
};

const isDue = (row: LayoutRow, at: Date) =>
  [row.scheduled_publish_at, row.scheduled_return_at].some((time) => time !== null && time <= at);

/** Between a scheduled time and the tick that follows it, the row does not say yet what is live. */
export function assertSettled(row: LayoutRow, at: Date): void {
  if (isDue(row, at)) {
    throw new ApiError({
      code: 'STATE_TRANSITION',
      field: 'id',
      details: { reason: 'schedule_running' },
    });
  }
}

/** The asset ids of a stored document (asset field values are `{ asset_id }`, §8.2). */
export function assetIdsIn(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((entry) => assetIdsIn(entry, out));
  else if (value !== null && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      if (key === 'asset_id' && typeof entry === 'string') out.push(entry);
      else assetIdsIn(entry, out);
    }
  }
  return out;
}

/** `storefront_layout.published`: F04 purges `lay_<id>` for it (C-24 a). */
export async function emitPublished(
  row: LayoutRow,
  revision: { id: string; number: number },
  clientKey: string,
  source: Pick<Parameters<typeof emitEvent>[0], 'actor' | 'actorVia' | 'correlationId'>,
): Promise<void> {
  await emitEvent({
    type: 'storefront_layout.published',
    subject: { id: row.id },
    data: {
      layout_id: encodePublicId('lay', row.id),
      revision_id: encodePublicId('lrv', revision.id),
      revision_number: revision.number,
      client_key: clientKey,
      target: {
        type: row.target_type,
        id: publicTargetId(row.target_type, row.target_id),
        key: row.target_key,
      },
      channel_id: row.channel_id === null ? null : encodePublicId('chn', row.channel_id),
    },
    ...source,
  });
}

export function layoutScheduler(assets: LayoutAssetUsages, now: () => Date = () => new Date()) {
  async function revisionOf(id: string) {
    const [revision] = await db
      .select()
      .from(schema.storefrontLayoutRevision)
      .where(sql`${schema.storefrontLayoutRevision.id} = ${id}`);
    if (!revision) throw new Error(`Layout revision ${id} of a schedule does not exist`);
    return revision;
  }

  /** One step: the scheduled version goes live, or the one before it comes back. */
  async function move(row: LayoutRow): Promise<LayoutRow | undefined> {
    const goesLive = row.scheduled_revision_id !== null;
    const live = row.scheduled_revision_id ?? row.return_revision_id;
    if (live === null) return undefined;
    const kept = goesLive && row.scheduled_return_at !== null ? row.published_revision_id : null;
    const [updated] = await db
      .update(schema.storefrontLayout)
      .set({
        ...NO_SCHEDULE,
        published_revision_id: live,
        ...(kept === null
          ? {}
          : { return_revision_id: kept, scheduled_return_at: row.scheduled_return_at }),
        // The draft still holds the version that just left the shop.
        ...(goesLive ? {} : { has_unpublished_changes: true }),
      })
      .where(sql`${schema.storefrontLayout.id} = ${row.id}`)
      .returning();
    if (!updated) return undefined;
    const revision = await revisionOf(live);
    await assets.sync(row.id, 'layout.revision', assetIdsIn(revision.document));
    await assets.sync(
      row.id,
      'layout.scheduled',
      kept === null ? [] : assetIdsIn((await revisionOf(kept)).document),
    );
    await emitPublished(updated, revision, (await layoutFacts(updated)).clientKey, {
      actor: { type: 'system', id: null },
    });
    return updated;
  }

  return {
    /** Moves every layout whose time has come; returns how many steps it made. */
    async tick(): Promise<number> {
      const at = now();
      const due = await runCrossEnv('layout_schedule', () =>
        db.execute<{ organization_id: string; environment_id: string; id: string }>(sql`
          select e.organization_id, l.environment_id, l.id
            from storefront_layout l join environment e on e.id = l.environment_id
           where least(l.scheduled_publish_at, l.scheduled_return_at) <= ${at}
             and (l.scheduled_publish_at is not null or l.scheduled_return_at is not null)
           order by least(l.scheduled_publish_at, l.scheduled_return_at)
           limit 500`),
      );
      let moved = 0;
      for (const {
        organization_id: organizationId,
        environment_id: environmentId,
        id,
      } of due.rows) {
        moved += await runInScope(
          { kind: 'environment', organizationId, environmentId },
          async () => {
            let [row] = await db
              .select()
              .from(schema.storefrontLayout)
              .where(sql`${schema.storefrontLayout.id} = ${id}`)
              .for('update', { skipLocked: true });
            let steps = 0;
            // Two steps when both times passed while nothing ran.
            while (row && isDue(row, at)) {
              row = await move(row);
              steps += 1;
            }
            return steps;
          },
        );
      }
      return moved;
    },
  };
}
