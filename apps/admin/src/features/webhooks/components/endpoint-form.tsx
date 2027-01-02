import type { WebhookEndpoint } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { SheetSkeleton } from '../../../shared/detail';
import { deepEqual } from '../../../shared/form';
import { useT } from '../../../shared/i18n';
import {
  SettingsField,
  SettingsForm,
  SettingsNumber,
  SettingsRow,
  SettingsSection,
  SettingsSwitch,
} from '../../../shared/settings';
import {
  Button,
  ErrorPanel,
  Input,
  RadioGroup,
  RadioGroupItem,
  Textarea,
} from '../../../shared/ui';
import { eventTypesQuery } from '../api/queries';
import { useEnvironment } from '../hooks/use-environment';
import {
  checkEndpoint,
  CONCURRENCY,
  formOfEndpoint,
  NEW_ENDPOINT,
  problemOf,
  TIMEOUT_SECONDS,
  type EndpointField,
  type EndpointForm as Form,
  type Problem,
  type Problems,
} from '../lib/endpoint-form';
import { webhookMessages as m } from '../lib/messages';
import { EventFilters } from './event-filters';
import { EventPicker } from './event-picker';

type EndpointFormProps = {
  /** Without one the form makes a new endpoint. */
  endpoint?: WebhookEndpoint;
  writable: boolean;
  /** Throws what the server refused; the form shows it. */
  onSave: (form: Form) => Promise<void>;
};

/** §12.3 the create and edit form of an endpoint. */
export function EndpointForm({ endpoint, writable, onSave }: EndpointFormProps) {
  const t = useT();
  const id = useId();
  const initial = endpoint ? formOfEndpoint(endpoint) : NEW_ENDPOINT;
  const [form, setForm] = useState(initial);
  const [problems, setProblems] = useState<Problems>({});
  const [refusal, setRefusal] = useState<Problem | null>(null);
  const [saving, setSaving] = useState(false);
  const sync = endpoint?.kind === 'sync';

  const change = (patch: Partial<Form>) => {
    setForm({ ...form, ...patch });
    setRefusal(null);
    // A changed field is no longer wrong until it is checked again.
    setProblems(
      Object.fromEntries(
        Object.entries(problems).filter(([field]) => !((field.split('.')[0] ?? '') in patch)),
      ),
    );
  };
  const problem = (field: EndpointField) => {
    const found = problems[field];
    return found ? t(found.message, found.params) : undefined;
  };
  const submit = async () => {
    const found = checkEndpoint(form, endpoint?.kind);
    setProblems(found);
    setRefusal(null);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      await onSave(form);
    } catch (error) {
      const refused = problemOf(error, form);
      setProblems(refused.problems);
      setRefusal(refused.refusal);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsForm
      dirty={!deepEqual(form, initial)}
      saving={saving}
      writable={writable}
      error={refusal ? t(refusal.message, refusal.params) : null}
      errorCount={Object.keys(problems).length}
      onSubmit={() => void submit()}
      onDiscard={() => {
        setForm(initial);
        setProblems({});
        setRefusal(null);
      }}
    >
      <SettingsSection title={t(m.form.general)} description={t(m.form.generalHelp)}>
        <SettingsRow>
          <SettingsField id={`${id}-name`} label={t(m.form.name)} error={problem('name')}>
            {(control) => (
              <Input
                {...control}
                maxLength={100}
                disabled={!writable}
                value={form.name}
                onChange={(event) => {
                  change({ name: event.target.value });
                }}
              />
            )}
          </SettingsField>
          <SettingsField
            id={`${id}-url`}
            label={t(m.form.url)}
            help={t(m.form.urlHelp)}
            error={problem('url')}
          >
            {(control) => (
              <Input
                {...control}
                type="url"
                className="num"
                maxLength={2048}
                disabled={!writable}
                value={form.url}
                onChange={(event) => {
                  change({ url: event.target.value });
                }}
              />
            )}
          </SettingsField>
          <SettingsField id={`${id}-description`} label={t(m.form.description)}>
            {(control) => (
              <Textarea
                {...control}
                rows={2}
                maxLength={500}
                disabled={!writable}
                value={form.description}
                onChange={(event) => {
                  change({ description: event.target.value });
                }}
              />
            )}
          </SettingsField>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection
        title={t(m.form.events)}
        description={t(sync ? m.form.syncEvents : m.form.eventsHelp)}
      >
        <SettingsRow>
          {sync ? (
            <ul className="flex flex-wrap gap-1.5">
              {form.events.map((event) => (
                <li key={event}>
                  <code className="bg-subtle rounded px-1.5 py-0.5 text-xs">{event}</code>
                </li>
              ))}
            </ul>
          ) : (
            <EventsField
              form={form}
              problems={problems}
              writable={writable}
              onChange={change}
              error={problem('events')}
            />
          )}
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title={t(m.form.payload)} description={t(m.form.payloadHelp)}>
        <SettingsRow>
          <RadioGroup
            aria-label={t(m.form.mode)}
            disabled={!writable}
            value={form.mode}
            onValueChange={(mode) => {
              change({ mode: mode as Form['mode'] });
            }}
          >
            {(
              [
                ['full', m.form.modeFull, m.form.modeFullHelp],
                ['thin', m.form.modeThin, m.form.modeThinHelp],
              ] as const
            ).map(([mode, label, help]) => (
              <label key={mode} htmlFor={`${id}-${mode}`} className="flex gap-2 text-sm">
                <RadioGroupItem id={`${id}-${mode}`} value={mode} className="mt-0.5" />
                <span>
                  <span className="font-medium">{t(label)}</span>
                  <span className="text-muted-fg block text-xs">{t(help)}</span>
                </span>
              </label>
            ))}
          </RadioGroup>
          <SettingsField
            id={`${id}-fields`}
            label={t(m.form.fields)}
            help={t(m.form.fieldsHelp)}
            error={problem('fields')}
          >
            {(control) => (
              <Textarea
                {...control}
                rows={3}
                className="num"
                disabled={!writable}
                value={form.fields}
                onChange={(event) => {
                  change({ fields: event.target.value });
                }}
              />
            )}
          </SettingsField>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title={t(m.form.delivery)} description={t(m.form.deliveryHelp)}>
        <SettingsRow>
          <HeadersField
            id={`${id}-headers`}
            stored={endpoint?.custom_header_names ?? null}
            value={form.headers}
            error={problem('headers')}
            writable={writable}
            onChange={(headers) => {
              change({ headers });
            }}
          />
        </SettingsRow>
        <SettingsRow>
          <SettingsSwitch
            id={`${id}-ordering`}
            label={t(m.form.ordering)}
            help={t(m.form.orderingHelp)}
            disabled={!writable}
            checked={form.strictOrdering}
            onCheckedChange={(strictOrdering) => {
              change({ strictOrdering });
            }}
          />
        </SettingsRow>
        <SettingsRow columns={2}>
          <SettingsNumber
            id={`${id}-concurrency`}
            label={t(m.form.concurrency)}
            {...CONCURRENCY}
            disabled={!writable}
            invalid={problems.concurrency !== undefined}
            value={form.concurrency}
            onChange={(concurrency) => {
              change({ concurrency });
            }}
          />
          <SettingsNumber
            id={`${id}-timeout`}
            label={t(m.form.timeout)}
            unit={t(m.form.seconds)}
            {...TIMEOUT_SECONDS}
            disabled={!writable}
            invalid={problems.timeout !== undefined}
            value={form.timeout}
            onChange={(timeout) => {
              change({ timeout });
            }}
          />
        </SettingsRow>
      </SettingsSection>
    </SettingsForm>
  );
}

function EventsField({
  form,
  problems,
  writable,
  error,
  onChange,
}: {
  form: Form;
  problems: Problems;
  writable: boolean;
  error: string | undefined;
  onChange: (patch: Partial<Form>) => void;
}) {
  const { client, dashboard } = useEnvironment();
  const catalog = useQuery(eventTypesQuery(client));
  if (catalog.isError) {
    return <ErrorPanel error={catalog.error} onRetry={() => void catalog.refetch()} />;
  }
  if (catalog.isPending) return <SheetSkeleton />;
  return (
    <>
      {error === undefined ? null : (
        <p role="alert" className="text-bad-fg text-xs">
          {error}
        </p>
      )}
      <EventPicker
        catalog={catalog.data.items}
        held={new Set(dashboard.permissions)}
        value={form.events}
        disabled={!writable}
        onChange={(events) => {
          onChange({
            events,
            // A filter belongs to its event and goes with it.
            filters: Object.fromEntries(
              Object.entries(form.filters).filter(([event]) => events.includes(event)),
            ),
          });
        }}
      />
      {form.events.length === 0 ? null : (
        <EventFilters
          form={form}
          problems={problems}
          disabled={!writable}
          onChange={(filters) => {
            onChange({ filters });
          }}
        />
      )}
    </>
  );
}

/** The values of saved headers are never read back: they stay, or all of them are written again. */
function HeadersField({
  id,
  stored,
  value,
  error,
  writable,
  onChange,
}: {
  id: string;
  stored: readonly string[] | null;
  value: string | null;
  error: string | undefined;
  writable: boolean;
  onChange: (value: string | null) => void;
}) {
  const t = useT();
  if (value === null) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <span>
          <span className="block font-medium">{t(m.form.headers)}</span>
          <span className="text-muted-fg text-xs">
            {t(m.form.headersStored, { names: (stored ?? []).join(', ') })}
          </span>
        </span>
        {writable ? (
          <Button
            size="sm"
            onClick={() => {
              onChange('');
            }}
          >
            {t(m.form.headersReplace)}
          </Button>
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <SettingsField id={id} label={t(m.form.headers)} help={t(m.form.headersHelp)} error={error}>
        {(control) => (
          <Textarea
            {...control}
            rows={3}
            className="num"
            disabled={!writable}
            value={value}
            onChange={(event) => {
              onChange(event.target.value);
            }}
          />
        )}
      </SettingsField>
      {stored === null ? null : (
        <div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              onChange(null);
            }}
          >
            {t(m.form.headersKeep)}
          </Button>
        </div>
      )}
    </div>
  );
}
