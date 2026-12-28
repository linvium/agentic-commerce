import { TAX_RATE_CATEGORIES, type TaxClass } from '@commerce/contracts';
import { useT } from '../../../shared/i18n';
import { Input, Select } from '../../../shared/ui';
import { taxMessages as m } from '../lib/messages';

export type ClassForm = {
  id: string | null;
  name: string;
  code: string;
  description: string;
  rate_category: TaxClass['rate_category'];
};

export const EMPTY_CLASS_FORM: ClassForm = {
  id: null,
  name: '',
  code: '',
  description: '',
  rate_category: 'custom',
};

/** The fields of a tax class, shared by the taxes settings and the create dialog of pickers. */
export function TaxClassFields({
  form,
  onChange,
}: {
  form: ClassForm;
  onChange: (form: ClassForm) => void;
}) {
  const t = useT();
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t(m.classes.name)}
        <Input
          value={form.name}
          onChange={(event) => {
            onChange({ ...form, name: event.target.value });
          }}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t(m.classes.code)}
        <Input
          value={form.code}
          onChange={(event) => {
            onChange({ ...form, code: event.target.value });
          }}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t(m.classes.category)}
        <Select
          value={form.rate_category}
          onValueChange={(next) => {
            onChange({ ...form, rate_category: next as ClassForm['rate_category'] });
          }}
          options={TAX_RATE_CATEGORIES.map((category) => ({
            value: category,
            label: t(m.categories[category]),
          }))}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t(m.classes.description)}
        <Input
          value={form.description}
          onChange={(event) => {
            onChange({ ...form, description: event.target.value });
          }}
        />
      </label>
    </div>
  );
}
