import { ApiRequestError, callOperation } from '@commerce/api-client';
import { taxClassCreate } from '@commerce/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { useT } from '../../../shared/i18n';
import { Button, Dialog } from '../../../shared/ui';
import { taxClassesQuery } from '../api/queries';
import { taxMessages as m } from '../lib/messages';
import { EMPTY_CLASS_FORM, TaxClassFields } from './tax-class-fields';

const storeRoute = getRouteApi('/$orgSlug/$storeSlug/$envSlug');

type CreateTaxClassDialogProps = {
  initialName?: string;
  onCreated: (created: { id: string; name: string }) => void;
  onClose: () => void;
};

/**
 * F25 §12.8.2 (BR-F25-56): a new tax class as a dialog over another page, for entity pickers.
 * Mount it while it is open. The caller offers it only with `taxes:write`.
 */
export function CreateTaxClassDialog({
  initialName = '',
  onCreated,
  onClose,
}: CreateTaxClassDialogProps) {
  const t = useT();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { environmentId } = storeRoute.useRouteContext();
  const { api } = router.options.context;
  const [form, setForm] = useState({ ...EMPTY_CLASS_FORM, name: initialName });
  const create = useMutation({
    mutationFn: () =>
      callOperation({ ...api, environmentId }, taxClassCreate, {
        name: form.name.trim(),
        description: form.description.trim() === '' ? null : form.description.trim(),
        rate_category: form.rate_category,
        ...(form.code.trim() === '' ? {} : { code: form.code.trim() }),
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({
        queryKey: taxClassesQuery(api, environmentId).queryKey,
      });
      onCreated(created);
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t(m.form.createTitle)}
      footer={
        <Button
          type="button"
          variant="primary"
          disabled={create.isPending || form.name.trim() === ''}
          onClick={() => {
            create.mutate();
          }}
        >
          {t(m.actions.save)}
        </Button>
      }
    >
      <TaxClassFields form={form} onChange={setForm} />
      {create.isError ? (
        <p role="alert" className="text-bad-fg mt-2 text-xs">
          {create.error instanceof ApiRequestError ? create.error.message : t(m.failed)}
        </p>
      ) : null}
    </Dialog>
  );
}
