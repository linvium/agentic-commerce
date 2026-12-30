import { authSignUp } from '@commerce/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { useT } from '../../../shared/i18n';
import { Button, Checkbox, Input } from '../../../shared/ui';
import { passwordFailure } from '../lib/failures';
import { authMessages } from '../messages';

const m = authMessages.signUp;

// FE-60: the contract's fields; the 12-character floor of BR-F01-10 is the form's.
const schema = authSignUp.input.pick({ full_name: true }).extend({
  email: authSignUp.input.shape.email.unwrap(),
  password: z.string().min(12),
  accept_terms: z.boolean().refine(Boolean),
  marketing_opt_in: z.boolean(),
});
const invitedSchema = schema.extend({ email: z.string() });
export type SignUpValues = z.output<typeof schema>;

const FIELDS = [
  { name: 'full_name', type: 'text', label: m.name, autoComplete: 'name', error: m.nameRequired },
  { name: 'email', type: 'email', label: m.email, autoComplete: 'username', error: m.emailInvalid },
  {
    name: 'password',
    type: 'password',
    label: authMessages.password,
    autoComplete: 'new-password',
    error: authMessages.changePassword.tooShort,
  },
] as const;

type SignUpFormProps = {
  /** The masked address of an invitation, shown and not editable. */
  invitedEmail?: string;
  error: Error | null;
  pending: boolean;
  onSubmit: (values: SignUpValues) => void;
};

export function SignUpForm({ invitedEmail, error, pending, onSubmit }: SignUpFormProps) {
  const t = useT();
  const form = useForm<SignUpValues>({
    resolver: zodResolver(invitedEmail === undefined ? schema : invitedSchema),
    defaultValues: {
      full_name: '',
      email: invitedEmail ?? '',
      password: '',
      accept_terms: false,
      marketing_opt_in: false,
    },
  });
  const { errors } = form.formState;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
    >
      {FIELDS.map((field) => (
        <div key={field.name} className="flex flex-col gap-1">
          <label htmlFor={field.name} className="text-sm font-medium">
            {t(field.label)}
          </label>
          <Input
            id={field.name}
            type={field.name === 'email' && invitedEmail !== undefined ? 'text' : field.type}
            autoComplete={field.autoComplete}
            readOnly={field.name === 'email' && invitedEmail !== undefined}
            aria-invalid={errors[field.name] ? true : undefined}
            {...form.register(field.name)}
          />
          {errors[field.name] ? (
            <p role="alert" className="text-bad-fg text-xs">
              {t(field.error)}
            </p>
          ) : field.name === 'password' ? (
            <p className="text-muted-fg text-xs">{t(m.passwordHint)}</p>
          ) : null}
        </div>
      ))}
      <div className="flex flex-col gap-2 text-sm">
        {(
          [
            ['accept_terms', m.terms],
            ['marketing_opt_in', m.updates],
          ] as const
        ).map(([name, label]) => (
          <Controller
            key={name}
            control={form.control}
            name={name}
            render={({ field }) => (
              <div className="flex items-start gap-2">
                <Checkbox
                  id={name}
                  className="mt-0.5"
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
                <label htmlFor={name}>{t(label)}</label>
              </div>
            )}
          />
        ))}
        {errors.accept_terms ? (
          <p role="alert" className="text-bad-fg text-xs">
            {t(m.termsRequired)}
          </p>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-bad-fg text-sm">
          {t(passwordFailure(error) ?? authMessages.tryAgain)}
        </p>
      ) : null}
      <Button type="submit" variant="primary" disabled={pending}>
        {t(pending ? m.submitting : m.submit)}
      </Button>
    </form>
  );
}
