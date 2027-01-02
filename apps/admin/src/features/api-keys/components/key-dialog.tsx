import { callOperation } from '@commerce/api-client';
import { apiKeyCreate, apiKeyUpdate, type ApiKey } from '@commerce/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useT } from '../../../shared/i18n';
import { Button, Dialog, RadioGroup, RadioGroupItem } from '../../../shared/ui';
import { invalidateKeys } from '../api/queries';
import { useEnvironment } from '../hooks/use-environment';
import {
  checkAccess,
  checkDetails,
  createInput,
  formOfKey,
  KEY_KINDS,
  newKeyForm,
  problemOf,
  updateInput,
  type KeyForm,
  type KeyFormField,
  type KeyKind,
  type Problem,
  type Problems,
} from '../lib/key-form';
import { apiKeyMessages as m } from '../lib/messages';
import { AccessFields, DetailsFields } from './key-fields';

function useKeyForm(initial: KeyForm) {
  const [form, setForm] = useState(initial);
  const [problems, setProblems] = useState<Problems>({});
  const [refusal, setRefusal] = useState<Problem | null>(null);
  const [saving, setSaving] = useState(false);
  const change = (patch: Partial<KeyForm>) => {
    setForm({ ...form, ...patch });
    // A changed field is no longer wrong until it is checked again.
    setProblems(
      Object.fromEntries(Object.entries(problems).filter(([field]) => !(field in patch))),
    );
  };
  /** True when nothing is wrong; otherwise the fields show it. */
  const passes = (found: Problems) => {
    setProblems(found);
    return Object.keys(found).length === 0;
  };
  /** Runs the save; a refusal goes to its field, or to the foot of the dialog. */
  const save = async (
    action: () => Promise<void>,
    onRefused?: (field: KeyFormField | null) => void,
  ): Promise<void> => {
    setSaving(true);
    setRefusal(null);
    try {
      await action();
    } catch (error) {
      const { field, problem } = problemOf(error, form.kind);
      if (field === null) setRefusal(problem);
      else setProblems({ [field]: problem });
      onRefused?.(field);
    } finally {
      setSaving(false);
    }
  };
  return { form, problems, refusal, saving, change, passes, save };
}

function Refusal({ problem }: { problem: Problem | null }) {
  const t = useT();
  return problem ? (
    <p role="alert" className="text-bad-fg text-sm">
      {t(problem.message, problem.params)}
    </p>
  ) : null;
}

function KindCards({ value, onChange }: { value: KeyKind; onChange: (kind: KeyKind) => void }) {
  const t = useT();
  const id = useId();
  return (
    <RadioGroup
      aria-label={t(m.form.kind)}
      value={value}
      onValueChange={(kind) => {
        onChange(kind as KeyKind);
      }}
    >
      {KEY_KINDS.map((kind) => (
        <label
          key={kind}
          htmlFor={`${id}-${kind}`}
          className="border-border has-data-[state=checked]:border-accent hover:bg-subtle flex cursor-pointer gap-3 rounded-md border p-3 text-sm"
        >
          <RadioGroupItem
            id={`${id}-${kind}`}
            value={kind}
            className="mt-0.5"
            aria-describedby={`${id}-${kind}-help`}
          />
          <span className="flex flex-col gap-0.5">
            <span className="font-medium">{t(m.kinds[kind])}</span>
            <span id={`${id}-${kind}-help`} className="text-muted-fg text-xs">
              {t(m.kindHelp[kind])}
            </span>
          </span>
        </label>
      ))}
    </RadioGroup>
  );
}

type Created = { key: ApiKey; token: string };

/** §12.2 create: the type, the details, then what the key may do. */
export function CreateKeyDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (created: Created) => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const { client, dashboard } = useEnvironment();
  const state = useKeyForm(newKeyForm(dashboard.channels.map((channel) => channel.id)));
  const { form, problems, change } = state;
  const [step, setStep] = useState<'kind' | 'details' | 'access'>('kind');

  const create = () =>
    state.save(
      async () => {
        const { secret, ...key } = await callOperation(client, apiKeyCreate, createInput(form));
        await invalidateKeys(queryClient);
        onCreated({ key, token: secret ?? key.token ?? '' });
      },
      (field) => {
        // Back to the step that has the refused field.
        if (field === 'name' || field === 'expiry') setStep('details');
      },
    );
  const forward = () => {
    if (step === 'kind') setStep('details');
    else if (step === 'details') {
      if (!state.passes(checkDetails(form))) return;
      setStep('access');
    } else if (state.passes(checkAccess(form))) void create();
  };
  const back = () => {
    setStep(step === 'access' ? 'details' : 'kind');
  };

  return (
    <Dialog
      open
      variant="large"
      onOpenChange={(open) => {
        if (!open && !state.saving) onClose();
      }}
      title={t(m.form.createTitle)}
      footer={
        <>
          {step === 'kind' ? (
            <Button onClick={onClose}>{t(m.actions.cancel)}</Button>
          ) : (
            <Button disabled={state.saving} onClick={back}>
              {t(m.actions.back)}
            </Button>
          )}
          <Button variant="primary" disabled={state.saving} onClick={forward}>
            {t(step === 'access' ? m.create : m.actions.next)}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {step === 'kind' ? (
          <KindCards
            value={form.kind}
            onChange={(kind) => {
              change({ kind });
            }}
          />
        ) : null}
        {step === 'details' ? (
          <DetailsFields form={form} problems={problems} onChange={change} />
        ) : null}
        {step === 'access' ? (
          <AccessFields form={form} problems={problems} onChange={change} />
        ) : null}
        <Refusal problem={state.refusal} />
      </div>
    </Dialog>
  );
}

/** Everything of a key can change except its type and the token. */
export function EditKeyDialog({ apiKey, onClose }: { apiKey: ApiKey; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const { client } = useEnvironment();
  const state = useKeyForm(formOfKey(apiKey));
  const { form, problems, change } = state;
  const save = () =>
    state.save(async () => {
      await callOperation(client, apiKeyUpdate, updateInput(apiKey, form));
      await invalidateKeys(queryClient);
      onClose();
    });
  return (
    <Dialog
      open
      variant="large"
      onOpenChange={(open) => {
        if (!open && !state.saving) onClose();
      }}
      title={t(m.form.editTitle, { name: apiKey.name })}
      footer={
        <>
          <Button disabled={state.saving} onClick={onClose}>
            {t(m.actions.cancel)}
          </Button>
          <Button
            variant="primary"
            disabled={state.saving}
            onClick={() => {
              if (state.passes({ ...checkDetails(form), ...checkAccess(form) })) void save();
            }}
          >
            {t(m.actions.save)}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <DetailsFields
          form={form}
          problems={problems}
          onChange={change}
          expiresAt={apiKey.expires_at}
        />
        <AccessFields form={form} problems={problems} onChange={change} />
        <Refusal problem={state.refusal} />
      </div>
    </Dialog>
  );
}
