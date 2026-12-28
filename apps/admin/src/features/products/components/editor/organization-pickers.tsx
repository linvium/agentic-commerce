import { operationQueryOptions, type ApiClientOptions } from '@commerce/api-client';
import { brandList, type CategoryNode } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useState, type ComponentType } from 'react';
import { useController, useFormContext } from 'react-hook-form';
import { brandQuery, CreateBrandDialog } from '../../../brands';
import { categoryTreeQuery, CreateCategoryDialog } from '../../../categories';
import { CreateTaxClassDialog, taxClassesQuery } from '../../../taxes';
import { useReadOnly } from '../../../../shared/access';
import { useT } from '../../../../shared/i18n';
import {
  Button,
  Combobox,
  Skeleton,
  SkeletonRegion,
  type ComboboxOption,
} from '../../../../shared/ui';
import { editorMessages as m } from '../../lib/editor-messages';

type PickerProps = {
  client: ApiClientOptions;
  environmentId: string;
  canRead: boolean;
  canWrite: boolean;
};

type Created = { id: string; name: string };

type CreateDialogProps = {
  initialName: string;
  onCreated: (created: Created) => void;
  onClose: () => void;
};

function CategoryDialog(props: CreateDialogProps) {
  return <CreateCategoryDialog open {...props} />;
}

function BrandDialog(props: CreateDialogProps) {
  return <CreateBrandDialog open {...props} />;
}

type FieldProps = {
  name: 'primary_category' | 'brand' | 'tax_class';
  label: string;
  canRead: boolean;
  loading: boolean;
  options: readonly ComboboxOption[];
  onQueryChange?: (query: string) => void;
  /** The name of the value when it is not among the options. */
  selectedName?: string | undefined;
  /** Without it nothing can be created from the picker. */
  create?: { label: string; Dialog: ComponentType<CreateDialogProps> } | undefined;
};

/** One ID field picked by name; "Create …" opens a dialog over the page (FE-48b). */
function PickerField({
  name,
  label,
  canRead,
  loading,
  options,
  onQueryChange,
  selectedName,
  create,
}: FieldProps) {
  const t = useT();
  const readOnly = useReadOnly();
  const { control } = useFormContext();
  const { field, fieldState } = useController({ name, control });
  const value = field.value as string;
  const [creating, setCreating] = useState<string | null>(null);
  const [made, setMade] = useState<Created | null>(null);
  const known =
    options.find((option) => option.value === value)?.label ??
    selectedName ??
    (made?.id === value ? made.name : undefined);

  return (
    <div className="flex flex-col gap-1">
      <span aria-hidden="true" className="text-sm font-medium">
        {label}
      </span>
      {!canRead ? (
        <p className="text-muted-fg text-sm">{t(m.pickers.noAccess)}</p>
      ) : loading ? (
        <SkeletonRegion>
          <Skeleton className="h-8 w-full rounded-md" />
        </SkeletonRegion>
      ) : (
        <Combobox
          label={label}
          disabled={readOnly}
          value={value === '' ? [] : [value]}
          options={options}
          {...(onQueryChange === undefined ? {} : { onQueryChange })}
          labelOf={() => known ?? '…'}
          emptyLabel={t(m.pickers.empty)}
          placeholder={t(m.pickers.choose)}
          invalid={fieldState.error !== undefined}
          onBlur={field.onBlur}
          onChange={([next]) => {
            field.onChange(next ?? '');
          }}
          {...(create === undefined || readOnly
            ? {}
            : {
                createAlways: true,
                createLabel: () => create.label,
                onCreate: setCreating,
              })}
          trailing={
            value === '' || readOnly ? null : (
              <Button
                variant="ghost"
                size="sm"
                aria-label={t(m.pickers.clear, { field: label })}
                onClick={() => {
                  field.onChange('');
                }}
              >
                <X aria-hidden="true" className="size-3.5" />
              </Button>
            )
          }
        />
      )}
      {fieldState.error?.message ? (
        <p role="alert" className="text-bad-fg text-xs">
          {fieldState.error.message}
        </p>
      ) : null}
      {creating !== null && create ? (
        <create.Dialog
          initialName={creating}
          onCreated={(created) => {
            setMade(created);
            field.onChange(created.id);
            setCreating(null);
          }}
          onClose={() => {
            setCreating(null);
          }}
        />
      ) : null}
    </div>
  );
}

/** Every category as an option labelled with its path. */
function categoryPaths(nodes: readonly CategoryNode[], above = ''): ComboboxOption[] {
  return nodes.flatMap((node) => {
    const label = above === '' ? node.name : `${above} › ${node.name}`;
    return [{ value: node.id, label }, ...categoryPaths(node.children, label)];
  });
}

export function CategoryField({ client, environmentId, canRead, canWrite }: PickerProps) {
  const t = useT();
  const tree = useQuery({ ...categoryTreeQuery(client, environmentId), enabled: canRead });
  return (
    <PickerField
      name="primary_category"
      label={t(m.pickers.category)}
      canRead={canRead}
      loading={canRead ? tree.isPending : false}
      options={categoryPaths(tree.data?.items ?? [])}
      create={canWrite ? { label: t(m.pickers.createCategory), Dialog: CategoryDialog } : undefined}
    />
  );
}

export function BrandField({ client, environmentId, canRead, canWrite }: PickerProps) {
  const t = useT();
  const { control } = useFormContext();
  const value = useController({ name: 'brand', control }).field.value as string;
  const [search, setSearch] = useState('');
  const page = useQuery({
    ...operationQueryOptions({ ...client, environmentId }, brandList, {
      first: 20,
      ...(search === '' ? {} : { search }),
    }),
    enabled: canRead,
    placeholderData: (previous) => previous,
  });
  const selected = useQuery({
    ...brandQuery(client, environmentId, value),
    enabled: canRead && value !== '',
  });
  return (
    <PickerField
      name="brand"
      label={t(m.pickers.brand)}
      canRead={canRead}
      loading={canRead ? page.isPending : false}
      options={(page.data?.items ?? []).map((brand) => ({ value: brand.id, label: brand.name }))}
      onQueryChange={setSearch}
      selectedName={selected.data?.name}
      create={canWrite ? { label: t(m.pickers.createBrand), Dialog: BrandDialog } : undefined}
    />
  );
}

export function TaxClassField({ client, environmentId, canRead, canWrite }: PickerProps) {
  const t = useT();
  const classes = useQuery({ ...taxClassesQuery(client, environmentId), enabled: canRead });
  return (
    <PickerField
      name="tax_class"
      label={t(m.pickers.taxClass)}
      canRead={canRead}
      loading={canRead ? classes.isPending : false}
      options={(classes.data?.items ?? []).map((item) => ({ value: item.id, label: item.name }))}
      create={
        canWrite ? { label: t(m.pickers.createTaxClass), Dialog: CreateTaxClassDialog } : undefined
      }
    />
  );
}
