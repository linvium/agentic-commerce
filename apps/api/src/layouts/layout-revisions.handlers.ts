import {
  ApiError,
  assertExpectedVersion,
  decodePublicId,
  encodePublicId,
  resolveList,
  type LayoutRevisionSummary,
  type ListSpec,
  type StorefrontLayout,
  type storefrontLayoutCancelSchedule,
  type storefrontLayoutDiscardDraft,
  type storefrontLayoutPreviewToken,
  type storefrontLayoutPublish,
  type storefrontLayoutRestoreRevision,
  type storefrontLayoutRevisions,
  type storefrontLayoutRotatePreviewSecret,
  type storefrontLayoutSchedule,
} from '@commerce/contracts';
import { db, schema, sql } from '@commerce/db';
import { emitEvent } from '@commerce/events';
import {
  classifyChange,
  publishedForm,
  validateDocument,
  type LayoutDocument,
} from '@commerce/layouts';
import type { OperationContext, OperationHandler } from '../gateway/handlers.js';
import { buildPage, keysetWhere, orderBy, type SortColumns } from '../lists/index.js';
import { documentIssues, layoutError, presentIssue } from './errors.js';
import {
  activeDefinitions,
  eventSnapshot,
  layoutFacts,
  loadClientRow,
  loadLayout,
  newPreviewSecret,
  presentLayout,
  type LayoutRow,
} from './layout-store.js';
import { assertSettled, assetIdsIn, emitPublished, NO_SCHEDULE } from './layout-schedule.js';
import type { LayoutsDependencies } from './ports.js';
import {
  publishedTranslations,
  restoreTranslations,
  type TranslationSnapshot,
} from './layout-translations.js';
import { PREVIEW_TTL, signPreviewToken } from './preview.js';
import type { LayoutCore } from './storefront-layouts.handlers.js';

// F27 §9.1 (slice F27.4): publish, discard, revisions, restore and preview links. A publish
// validates the draft in the publish phase (§8.4), writes the next immutable revision (§5.4) and
// emits `storefront_layout.published`, which F04 maps to a purge of `lay_<id>` (C-24 a).

type RevisionRow = typeof schema.storefrontLayoutRevision.$inferSelect;

const LIST: ListSpec = {
  sortable: ['number'],
  defaultSort: [{ field: 'number', direction: 'desc' }],
};
const COLUMNS: SortColumns = { id: sql`r.id`, number: sql`r.number` };

const iso = (value: Date | string) => new Date(value).toISOString();

export function layoutRevisionHandlers(deps: LayoutsDependencies, core: LayoutCore) {
  const now = () => deps.now?.() ?? new Date();

  async function presentRevision(
    row: RevisionRow,
    layout: LayoutRow,
  ): Promise<LayoutRevisionSummary> {
    const version = await db.execute<{ number: number }>(
      sql`select number from layout_definition_version where id = ${row.definition_version_id}`,
    );
    return {
      id: encodePublicId('lrv', row.id),
      layout_id: encodePublicId('lay', row.storefront_layout_id),
      number: row.number,
      definition_version: {
        id: encodePublicId('ldv', row.definition_version_id),
        number: version.rows[0]?.number ?? 0,
      },
      restored_from_revision_id:
        row.restored_from_revision_id === null
          ? null
          : encodePublicId('lrv', row.restored_from_revision_id),
      current: layout.published_revision_id === row.id,
      published_at: iso(row.published_at),
      published_by: { type: row.published_by_type, id: row.published_by_id },
    };
  }

  async function loadRevision(layout: LayoutRow, publicId: string): Promise<RevisionRow> {
    const id = decodePublicId('lrv', publicId);
    const rows =
      id === undefined
        ? []
        : await db
            .select()
            .from(schema.storefrontLayoutRevision)
            .where(
              sql`${schema.storefrontLayoutRevision.id} = ${id} and ${schema.storefrontLayoutRevision.storefront_layout_id} = ${layout.id}`,
            )
            .limit(1);
    const row = rows[0];
    if (!row) throw new ApiError({ code: 'NOT_FOUND', field: 'revision_id' });
    return row;
  }

  // ---- publish (BR-F27-16) ----

  /**
   * The checks of a publish, then the draft as the next revision. `at` is when shoppers see it:
   * now, or the time of a schedule.
   */
  async function freezeDraft(row: LayoutRow, context: OperationContext, at: Date) {
    if (row.attention_state === 'needs_attention') {
      throw layoutError('NEEDS_ATTENTION', 'id', { reasons: row.attention_reasons });
    }
    const client = await loadClientRow(row.storefront_client_id);
    const { version, definitions } = await activeDefinitions(client);
    const draft = row.draft_document as unknown as LayoutDocument;
    const checked = validateDocument(draft, definitions, {
      templateKey: row.template_key,
      targetType: row.target_type,
      phase: 'publish',
      previous: draft,
    });
    if (!checked.valid || !checked.document) throw documentIssues(checked.issues);
    const refs = await core.checkRefs(checked.references);
    if (refs.issues.length > 0) throw documentIssues(refs.issues);
    const document = publishedForm(checked.document);
    const next = await db.execute<{ n: number }>(sql`
      select coalesce(max(number), 0)::int + 1 as n
        from storefront_layout_revision where storefront_layout_id = ${row.id}`);
    const actor = context.principal.actor;
    const [revision] = await db
      .insert(schema.storefrontLayoutRevision)
      .values({
        environment_id: row.environment_id,
        storefront_layout_id: row.id,
        number: next.rows[0]?.n ?? 1,
        document: document,
        // BR-F27-16: the published translations of the values this revision has.
        translations: await publishedTranslations(row.id, document, definitions),
        definition_version_id: version.id,
        restored_from_revision_id: row.draft_restored_from_revision_id,
        published_at: at,
        published_by_type: actor.type,
        published_by_id: actor.id,
      })
      .returning();
    if (!revision) throw new ApiError({ code: 'INTERNAL' });
    return {
      revision,
      assets: core.assetIds(checked.references),
      warnings: [...checked.warnings, ...refs.warnings].map((issue) => presentIssue(issue)),
      /** What the draft becomes: everything in it is in the revision. */
      set: {
        has_unpublished_changes: false,
        draft_restored_from_revision_id: null,
        draft_definition_version_id: version.id,
        version: sql`${schema.storefrontLayout.version} + 1`,
        updated_by_type: actor.type,
        updated_by_id: actor.id,
      },
    };
  }

  async function updateLayout(
    row: LayoutRow,
    set: Parameters<ReturnType<typeof db.update<typeof schema.storefrontLayout>>['set']>[0],
  ): Promise<LayoutRow> {
    const [updated] = await db
      .update(schema.storefrontLayout)
      .set(set)
      .where(sql`${schema.storefrontLayout.id} = ${row.id}`)
      .returning();
    if (!updated) throw new ApiError({ code: 'NOT_FOUND', field: 'id' });
    return updated;
  }

  /** The version that waited is gone: nothing points at it any more. */
  async function dropScheduled(row: LayoutRow): Promise<void> {
    if (row.scheduled_revision_id === null) return;
    await db
      .delete(schema.storefrontLayoutRevision)
      .where(sql`${schema.storefrontLayoutRevision.id} = ${row.scheduled_revision_id}`);
  }

  const publish: OperationHandler<typeof storefrontLayoutPublish> = async (input, context) => {
    const row = await loadLayout(input.id, { lock: true });
    assertExpectedVersion(row.version, input.expected_version);
    await core.assertChannelWrite(context, row.channel_id);
    assertSettled(row, now());
    const waiting = row.scheduled_revision_id !== null;
    if (row.published_revision_id !== null && !row.has_unpublished_changes && !waiting) {
      throw new ApiError({
        code: 'STATE_TRANSITION',
        field: 'id',
        details: { state: 'published', reason: 'no_unpublished_changes' },
      });
    }
    const frozen = await freezeDraft(row, context, now());
    const { revision } = frozen;
    const updated = await updateLayout(row, {
      ...frozen.set,
      published_revision_id: revision.id,
      // BR-F27-24: a publish replaces what waits; a return that is ahead stays.
      ...(waiting ? NO_SCHEDULE : {}),
    });
    if (waiting) {
      await dropScheduled(row);
      await deps.assets.sync(row.id, 'layout.scheduled', []);
    }
    await deps.assets.sync(row.id, 'layout.revision', frozen.assets);
    const facts = await layoutFacts(updated);
    await emitPublished(updated, revision, facts.clientKey, {
      actor: core.actorOf(context),
      ...core.via(context),
      correlationId: context.requestId,
    });
    await core.audit(
      context,
      'storefront_layout.publish',
      'update',
      row,
      updated,
      facts.clientKey,
      {
        revision_id: encodePublicId('lrv', revision.id),
        revision_number: revision.number,
        ...(revision.restored_from_revision_id === null
          ? {}
          : {
              restored_from_revision_id: encodePublicId('lrv', revision.restored_from_revision_id),
            }),
      },
    );
    return {
      layout: presentLayout(updated, facts),
      revision: await presentRevision(revision, updated),
      warnings: frozen.warnings,
    };
  };

  // ---- schedule (BR-F27-24) ----

  /** Tells the storefront and the audit log that the schedule changed. */
  async function announceSchedule(
    context: OperationContext,
    operation: string,
    before: LayoutRow,
    after: LayoutRow,
  ): Promise<StorefrontLayout> {
    const facts = await layoutFacts(after);
    const layout = presentLayout(after, facts);
    await emitEvent({
      type: 'storefront_layout.updated',
      subject: { id: after.id },
      data: { ...eventSnapshot(layout), change_class: 'none' },
      actor: core.actorOf(context),
      ...core.via(context),
      correlationId: context.requestId,
    });
    await core.audit(context, operation, 'update', before, after, facts.clientKey, {
      schedule: layout.schedule,
    });
    return layout;
  }

  const schedule: OperationHandler<typeof storefrontLayoutSchedule> = async (input, context) => {
    const row = await loadLayout(input.id, { lock: true });
    assertExpectedVersion(row.version, input.expected_version);
    await core.assertChannelWrite(context, row.channel_id);
    assertSettled(row, now());
    const publishAt = new Date(input.publish_at);
    const returnAt = input.return_at ? new Date(input.return_at) : null;
    const invalid = (field: string, reason: string) =>
      new ApiError({ code: 'INVALID', field, details: { reason } });
    if (publishAt <= now()) throw invalid('publish_at', 'not_future');
    if (returnAt !== null && returnAt <= publishAt) throw invalid('return_at', 'before_publish');
    if (returnAt !== null && row.published_revision_id === null) {
      throw invalid('return_at', 'never_published');
    }
    if (row.return_revision_id !== null) {
      throw new ApiError({
        code: 'STATE_TRANSITION',
        field: 'id',
        details: { state: 'published', reason: 'return_ahead' },
      });
    }
    const waiting = row.scheduled_revision_id !== null;
    if (row.published_revision_id !== null && !row.has_unpublished_changes && !waiting) {
      throw new ApiError({
        code: 'STATE_TRANSITION',
        field: 'id',
        details: { state: 'published', reason: 'no_unpublished_changes' },
      });
    }
    const frozen = await freezeDraft(row, context, publishAt);
    const updated = await updateLayout(row, {
      ...frozen.set,
      scheduled_revision_id: frozen.revision.id,
      scheduled_publish_at: publishAt,
      scheduled_return_at: returnAt,
    });
    await dropScheduled(row);
    await deps.assets.sync(row.id, 'layout.scheduled', frozen.assets);
    return announceSchedule(context, 'storefront_layout.schedule', row, updated);
  };

  const cancelSchedule: OperationHandler<typeof storefrontLayoutCancelSchedule> = async (
    input,
    context,
  ) => {
    const row = await loadLayout(input.id, { lock: true });
    assertExpectedVersion(row.version, input.expected_version);
    await core.assertChannelWrite(context, row.channel_id);
    assertSettled(row, now());
    if (row.scheduled_publish_at === null && row.scheduled_return_at === null) {
      throw new ApiError({
        code: 'STATE_TRANSITION',
        field: 'id',
        details: { reason: 'nothing_scheduled' },
      });
    }
    const actor = context.principal.actor;
    const updated = await updateLayout(row, {
      ...NO_SCHEDULE,
      // What waited is only in the draft now.
      ...(row.scheduled_revision_id === null ? {} : { has_unpublished_changes: true }),
      version: sql`${schema.storefrontLayout.version} + 1`,
      updated_by_type: actor.type,
      updated_by_id: actor.id,
    });
    await dropScheduled(row);
    await deps.assets.sync(row.id, 'layout.scheduled', []);
    return announceSchedule(context, 'storefront_layout.cancel_schedule', row, updated);
  };

  // ---- discard ----

  const discardDraft: OperationHandler<typeof storefrontLayoutDiscardDraft> = async (
    input,
    context,
  ) => {
    const row = await loadLayout(input.id, { lock: true });
    assertExpectedVersion(row.version, input.expected_version);
    await core.assertChannelWrite(context, row.channel_id);
    const target = row.scheduled_revision_id ?? row.published_revision_id;
    if (target === null) {
      throw new ApiError({
        code: 'STATE_TRANSITION',
        field: 'id',
        details: { state: 'draft', reason: 'never_published' },
      });
    }
    const current = await loadRevision(row, encodePublicId('lrv', target));
    const document = current.document as unknown as LayoutDocument;
    const changeClass = classifyChange(row.draft_document as unknown as LayoutDocument, document);
    const actor = context.principal.actor;
    const [updated] = await db
      .update(schema.storefrontLayout)
      .set({
        draft_document: current.document,
        draft_definition_version_id: current.definition_version_id,
        has_unpublished_changes: false,
        draft_restored_from_revision_id: null,
        version: sql`${schema.storefrontLayout.version} + 1`,
        updated_by_type: actor.type,
        updated_by_id: actor.id,
        updated_event_at: sql`now()`,
      })
      .where(sql`${schema.storefrontLayout.id} = ${row.id}`)
      .returning();
    if (!updated) throw new ApiError({ code: 'NOT_FOUND', field: 'id' });
    await deps.assets.sync(row.id, 'layout.draft', [...new Set(assetIdsIn(document))]);
    const facts = await layoutFacts(updated);
    const layout = presentLayout(updated, facts);
    await emitEvent({
      type: 'storefront_layout.updated',
      subject: { id: row.id },
      data: { ...eventSnapshot(layout), change_class: changeClass },
      actor: core.actorOf(context),
      ...core.via(context),
      correlationId: context.requestId,
    });
    await core.audit(
      context,
      'storefront_layout.discard_draft',
      'update',
      row,
      updated,
      facts.clientKey,
      { change_class: changeClass },
    );
    return layout;
  };

  // ---- revisions ----

  const revisions: OperationHandler<typeof storefrontLayoutRevisions> = async (input, context) => {
    const layout = await loadLayout(input.id);
    await core.assertChannelRead(context, layout);
    const resolved = resolveList(input, LIST);
    const cursorQuery = {
      op: 'storefront_layout.revisions',
      filter: { id: input.id },
      sort: resolved.sort,
    };
    const after = resolved.after ? context.cursors.verify(resolved.after, cursorQuery) : undefined;
    const found = await db.execute<{ id: string; number: number }>(sql`
      select r.id, r.number from storefront_layout_revision r
       where r.storefront_layout_id = ${layout.id}
         and r.id is distinct from ${layout.scheduled_revision_id}::uuid
         ${after ? sql`and ${keysetWhere(resolved.sort, after, COLUMNS)}` : sql``}
       order by ${orderBy(resolved.sort, COLUMNS)}
       limit ${resolved.first + 1}`);
    const page = buildPage(found.rows, resolved, cursorQuery, context.cursors);
    const items: LayoutRevisionSummary[] = [];
    for (const { id } of page.items) {
      const rows = await db
        .select()
        .from(schema.storefrontLayoutRevision)
        .where(sql`${schema.storefrontLayoutRevision.id} = ${id}`)
        .limit(1);
      if (rows[0]) items.push(await presentRevision(rows[0], layout));
    }
    return { items, page_info: page.page_info };
  };

  // ---- restore (BR-F27-22) ----

  const restoreRevision: OperationHandler<typeof storefrontLayoutRestoreRevision> = async (
    input,
    context,
  ) => {
    const row = await loadLayout(input.id, { lock: true });
    const revision = await loadRevision(row, input.revision_id);
    const document = revision.document as unknown as LayoutDocument;
    const { result } = await core.writeDraft(context, row, document, {
      fixed: 'structure',
      expectedVersion: input.expected_version,
      operation: 'storefront_layout.restore_revision',
      // The revision's node ids stay (BR-F27-13): they are known, not new.
      known: document,
      auditContext: { revision_id: input.revision_id, revision_number: revision.number },
      set: { draft_restored_from_revision_id: revision.id },
    });
    // BR-F27-22: the revision's translations come back with its document.
    const definitions = (await activeDefinitions(await loadClientRow(row.storefront_client_id)))
      .definitions;
    await restoreTranslations(
      row.id,
      row.environment_id,
      revision.translations as TranslationSnapshot,
      document,
      definitions,
      context.principal.actor,
    );
    return result;
  };

  // ---- preview (BR-F27-33) ----

  const previewToken: OperationHandler<typeof storefrontLayoutPreviewToken> = async (
    input,
    context,
  ) => {
    const environment = core.environmentOf(context);
    const row = await loadLayout(input.id);
    await core.assertChannelRead(context, row);
    const client = await loadClientRow(row.storefront_client_id);
    const channelId = await core.resolveLayoutChannel(client, input.channel_id);
    if (channelId === null || (row.channel_id !== null && row.channel_id !== channelId)) {
      throw new ApiError({
        code: 'INVALID',
        field: 'channel_id',
        details: { reason: 'channel_mismatch' },
      });
    }
    const allowed = await deps.channelAccess.allowed(context);
    if (allowed !== null && !allowed.has(channelId)) {
      throw new ApiError({
        code: 'PERMISSION_DENIED',
        field: 'channel_id',
        details: { reason: 'channel_restricted' },
      });
    }
    const ttl = input.ttl_s ?? PREVIEW_TTL.default;
    const expiresAt = Math.floor(Date.now() / 1000) + ttl;
    const token = signPreviewToken(
      {
        entityId: encodePublicId('lay', row.id),
        expiresAt,
        channelId: encodePublicId('chn', channelId),
        locale: input.locale ?? null,
      },
      deps.previewKeys.environmentKey(environment.id),
      row.preview_secret,
    );
    // The storefront path is known for `home` only until F21.4 URL patterns and F27.6 hrefs exist.
    const path = row.target_type === 'home' ? '/' : null;
    const template = client.preview_url_template;
    const previewUrl =
      template === null || path === null
        ? null
        : template
            .replaceAll('{path}', encodeURIComponent(path))
            .replaceAll('{token}', encodeURIComponent(token));
    await core.audit(context, 'storefront_layout.preview_token', 'execute', row, row, client.key, {
      channel_id: encodePublicId('chn', channelId),
      locale: input.locale ?? null,
      expires_at: new Date(expiresAt * 1000).toISOString(),
    });
    return { token, preview_url: previewUrl, expires_at: new Date(expiresAt * 1000).toISOString() };
  };

  const rotatePreviewSecret: OperationHandler<typeof storefrontLayoutRotatePreviewSecret> = async (
    input,
    context,
  ) => {
    const row = await loadLayout(input.id, { lock: true });
    await core.assertChannelWrite(context, row.channel_id);
    await db
      .update(schema.storefrontLayout)
      .set({ preview_secret: newPreviewSecret() })
      .where(sql`${schema.storefrontLayout.id} = ${row.id}`);
    const facts = await layoutFacts(row);
    await core.audit(
      context,
      'storefront_layout.rotate_preview_secret',
      'update',
      row,
      row,
      facts.clientKey,
      { preview_secret: 'rotated' },
    );
    return { id: encodePublicId('lay', row.id), rotated: true };
  };

  return {
    publish,
    schedule,
    cancelSchedule,
    discardDraft,
    revisions,
    restoreRevision,
    previewToken,
    rotatePreviewSecret,
  };
}
