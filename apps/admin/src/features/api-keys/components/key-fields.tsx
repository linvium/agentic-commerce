import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { useFormat, useT } from '../../../shared/i18n';
import { SettingsField } from '../../../shared/settings';
import { Checkbox, DatePicker, ErrorPanel, Input, Select, Textarea } from '../../../shared/ui';
import { permissionCatalogQuery } from '../../roles';
import { SheetSkeleton } from '../../../shared/detail';
import { EXPIRY_DAYS, type KeyForm, type KeyFormField, type Problems } from '../lib/key-form';
import { apiKeyMessages as m } from '../lib/messages';
import { PermissionPicker } from './permission-picker';
import { useEnvironment } from '../hooks/use-environment';

export type FieldsProps = {
  form: KeyForm;
  problems: Problems;
  onChange: (patch: Partial<KeyForm>) => void;
};

function useProblem(problems: Problems) {
  const t = useT();
  return (field: KeyFormField) => {
    const problem = problems[field];
    return problem ? t(problem.message, problem.params) : undefined;
  };
}

/** Name, description and how long the key lives. */
export function DetailsFields({
  form,
  problems,
  onChange,
  expiresAt = null,
}: FieldsProps & { expiresAt?: string | null }) {
  const t = useT();
  const format = useFormat();
  const id = useId();
  const problem = useProblem(problems);
  return (
    <div className="flex flex-col gap-4">
      <SettingsField
        id={`${id}-name`}
        label={t(m.form.name)}
        help={t(m.form.nameHelp)}
        error={problem('name')}
      >
        {(control) => (
          <Input
            {...control}
            maxLength={100}
            value={form.name}
            onChange={(event) => {
              onChange({ name: event.target.value });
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
            value={form.description}
            onChange={(event) => {
              onChange({ description: event.target.value });
            }}
          />
        )}
      </SettingsField>
      <SettingsField
        id={`${id}-expiry`}
        label={t(m.form.expiry)}
        help={t(m.form.expiryHelp)}
        error={problem('expiry')}
      >
        {(control) => (
          <div className="grid gap-2 sm:grid-cols-2">
            <Select
              {...control}
              value={form.expiry}
              onValueChange={(expiry) => {
                onChange({ expiry });
              }}
              options={[
                ...(expiresAt === null
                  ? []
                  : [
                      {
                        value: 'keep',
                        label: t(m.form.expiryKeep, { date: format.date(expiresAt) }),
                      },
                    ]),
                { value: 'never', label: t(m.never) },
                ...EXPIRY_DAYS.map((days) => ({
                  value: String(days),
                  label: t(m.form.expiryDays, { days }),
                })),
                { value: 'date', label: t(m.form.expiryCustom) },
              ]}
            />
            {form.expiry === 'date' ? (
              <DatePicker
                aria-label={t(m.form.expiryDate)}
                placeholder={t(m.form.expiryDate)}
                value={form.expiryDate}
                onChange={(expiryDate) => {
                  onChange({ expiryDate });
                }}
              />
            ) : null}
          </div>
        )}
      </SettingsField>
    </div>
  );
}

function PublishableFields({ form, problems, onChange }: FieldsProps) {
  const t = useT();
  const id = useId();
  const problem = useProblem(problems);
  const { channels } = useEnvironment().dashboard;
  const chosen = channels.filter((channel) => form.channelIds.includes(channel.id));
  const channelProblem = problem('channelIds');
  return (
    <>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">{t(m.form.channels)}</legend>
        {channels.map((channel) => (
          <label key={channel.id} className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={form.channelIds.includes(channel.id)}
              onCheckedChange={(checked) => {
                const channelIds = checked
                  ? [...form.channelIds, channel.id]
                  : form.channelIds.filter((other) => other !== channel.id);
                onChange({
                  channelIds,
                  ...(channelIds.includes(form.defaultChannelId) ? {} : { defaultChannelId: '' }),
                });
              }}
            />
            {channel.name}
          </label>
        ))}
        {channelProblem === undefined ? null : (
          <p role="alert" className="text-bad-fg text-xs">
            {channelProblem}
          </p>
        )}
        <p className="text-muted-fg text-xs">
          {t(channels.length === 0 ? m.form.noChannels : m.form.channelsHelp)}
        </p>
      </fieldset>
      {chosen.length > 1 ? (
        <SettingsField
          id={`${id}-default`}
          label={t(m.form.defaultChannel)}
          help={t(m.form.defaultChannelHelp)}
          error={problem('defaultChannelId')}
        >
          {(control) => (
            <Select
              {...control}
              value={form.defaultChannelId}
              onValueChange={(defaultChannelId) => {
                onChange({ defaultChannelId });
              }}
              options={[
                { value: '', label: t(m.form.noDefault) },
                ...chosen.map((channel) => ({ value: channel.id, label: channel.name })),
              ]}
            />
          )}
        </SettingsField>
      ) : null}
      <SettingsField
        id={`${id}-origins`}
        label={t(m.form.origins)}
        help={t(m.form.originsHelp)}
        error={problem('origins')}
      >
        {(control) => (
          <Textarea
            {...control}
            rows={3}
            className="num"
            value={form.origins}
            onChange={(event) => {
              onChange({ origins: event.target.value });
            }}
          />
        )}
      </SettingsField>
    </>
  );
}

function PermissionsField({ form, problems, onChange }: FieldsProps) {
  const t = useT();
  const problem = useProblem(problems)('permissions');
  const { api, orgSlug, dashboard } = useEnvironment();
  const catalog = useQuery(permissionCatalogQuery({ ...api, organization: orgSlug }));
  return (
    <section aria-label={t(m.form.permissions)} className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">{t(m.form.permissions)}</h3>
      {problem === undefined ? null : (
        <p role="alert" className="text-bad-fg text-xs">
          {problem}
        </p>
      )}
      {catalog.isError ? (
        <ErrorPanel error={catalog.error} onRetry={() => void catalog.refetch()} />
      ) : catalog.isPending ? (
        <SheetSkeleton />
      ) : (
        <PermissionPicker
          catalog={catalog.data.items}
          held={new Set(dashboard.permissions)}
          value={form.permissions}
          onChange={(permissions) => {
            onChange({ permissions });
          }}
        />
      )}
    </section>
  );
}

/** What the key may do, by its type. */
export function AccessFields(props: FieldsProps) {
  const t = useT();
  const id = useId();
  const { form, problems, onChange } = props;
  const problem = useProblem(problems);
  return (
    <div className="flex flex-col gap-4">
      {form.kind === 'publishable' ? (
        <PublishableFields {...props} />
      ) : (
        <>
          {form.kind === 'restricted' ? <PermissionsField {...props} /> : null}
          <SettingsField
            id={`${id}-ips`}
            label={t(m.form.ips)}
            help={t(m.form.ipsHelp)}
            error={problem('ips')}
          >
            {(control) => (
              <Textarea
                {...control}
                rows={2}
                className="num"
                value={form.ips}
                onChange={(event) => {
                  onChange({ ips: event.target.value });
                }}
              />
            )}
          </SettingsField>
          <SettingsField
            id={`${id}-rate`}
            label={t(m.form.rate)}
            help={t(m.form.rateHelp)}
            error={problem('rate')}
          >
            {(control) => (
              <Input
                {...control}
                inputMode="numeric"
                className="num sm:w-40"
                value={form.rate}
                onChange={(event) => {
                  onChange({ rate: event.target.value });
                }}
              />
            )}
          </SettingsField>
        </>
      )}
    </div>
  );
}
