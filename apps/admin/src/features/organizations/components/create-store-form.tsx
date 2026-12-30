import { ApiRequestError } from '@commerce/api-client';
import { storeCreate } from '@commerce/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { useT } from '../../../shared/i18n';
import { OrgError } from '../../../shared/org-access';
import { SettingsField, SettingsRow, SettingsSection } from '../../../shared/settings';
import { Button, Checkbox, Input, Textarea } from '../../../shared/ui';
import { organizationMessages } from '../messages';

const m = organizationMessages.createStore;

// FE-60: the contract's fields; an empty address or description is left out.
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? undefined : value));
const schema = storeCreate.input.pick({ name: true }).extend({
  slug: optionalText(40),
  description: optionalText(500),
  with_sandbox: z.boolean(),
});

type CreateStoreFormProps = {
  error: Error | null;
  pending: boolean;
  onSubmit: (values: z.output<typeof schema>) => void;
};

export function CreateStoreForm({ error, pending, onSubmit }: CreateStoreFormProps) {
  const t = useT();
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', slug: '', description: '', with_sandbox: true },
  });
  const { errors } = form.formState;
  const slugRefused = error instanceof ApiRequestError && error.body?.errors[0]?.field === 'slug';
  return (
    <form
      noValidate
      className="contents"
      onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
    >
      <SettingsSection title={t(m.details)} description={t(m.detailsHelp)}>
        <SettingsRow columns={2}>
          <SettingsField
            id="store-name"
            label={t(m.name)}
            error={errors.name ? t(m.nameInvalid) : undefined}
          >
            {(control) => <Input {...control} {...form.register('name')} />}
          </SettingsField>
          <SettingsField
            id="store-slug"
            label={t(m.slug)}
            help={t(m.slugHelp)}
            error={(errors.slug ?? slugRefused) ? t(m.slugRefused) : undefined}
          >
            {(control) => <Input {...control} {...form.register('slug')} />}
          </SettingsField>
        </SettingsRow>
        <SettingsRow>
          <SettingsField
            id="store-description"
            label={t(m.description)}
            error={errors.description ? t(m.descriptionTooLong) : undefined}
          >
            {(control) => <Textarea {...control} rows={3} {...form.register('description')} />}
          </SettingsField>
        </SettingsRow>
      </SettingsSection>
      <SettingsSection title={t(m.environments)} description={t(m.environmentsHelp)}>
        <SettingsRow>
          <div className="flex items-start gap-2 text-sm">
            <Checkbox id="store-production" className="mt-0.5" checked disabled />
            <div>
              <label htmlFor="store-production" className="font-medium">
                {t(m.production)}
              </label>
              <p className="text-muted-fg text-xs">{t(m.productionHelp)}</p>
            </div>
          </div>
          <Controller
            control={form.control}
            name="with_sandbox"
            render={({ field }) => (
              <div className="flex items-start gap-2 text-sm">
                <Checkbox
                  id="store-sandbox"
                  className="mt-0.5"
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
                <div>
                  <label htmlFor="store-sandbox" className="font-medium">
                    {t(m.sandbox)}
                  </label>
                  <p className="text-muted-fg text-xs">{t(m.sandboxHelp)}</p>
                </div>
              </div>
            )}
          />
        </SettingsRow>
      </SettingsSection>
      <div className="flex items-center justify-end gap-3">
        {error && !slugRefused ? <OrgError error={error} /> : null}
        <Button type="submit" variant="primary" disabled={pending}>
          {t(pending ? m.submitting : m.submit)}
        </Button>
      </div>
    </form>
  );
}
