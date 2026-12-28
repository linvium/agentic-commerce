import type { ApiClientOptions } from '@commerce/api-client';
import { Tag } from 'lucide-react';
import { useFormContext } from 'react-hook-form';
import { can } from '../../../dashboard';
import { Card } from '../../../../shared/form';
import { useT } from '../../../../shared/i18n';
import { Button } from '../../../../shared/ui';
import { editorMessages as m } from '../../lib/editor-messages';
import { BrandField, CategoryField, TaxClassField } from './organization-pickers';

type OrganizationCardProps = {
  client: ApiClientOptions;
  environmentId: string;
  permissions: Parameters<typeof can>[0];
  productType: string;
  /** Opens the change-type dialog; without it the type is read-only (create, or no write). */
  onChangeType?: (() => void) | undefined;
};

/** Product type, primary category, brand and tax class, each picked by name (§12.3.9). */
export function OrganizationCard({
  client,
  environmentId,
  permissions,
  productType,
  onChangeType,
}: OrganizationCardProps) {
  const t = useT();
  const { control } = useFormContext();
  const access = (resource: string) => ({
    client,
    environmentId,
    canRead: can(permissions, `${resource}:read`),
    canWrite: can(permissions, `${resource}:write`),
  });
  return (
    <Card
      id="organization"
      section={{ hue: 'neutral', icon: Tag }}
      title={t(m.cards.organization)}
      control={control}
      fields={['primary_category', 'brand', 'tax_class']}
    >
      <div className="flex items-center justify-between gap-3 text-sm">
        <span>
          <span className="text-muted-fg block text-xs">{t(m.pickers.type)}</span>
          <span className="font-medium">{productType}</span>
        </span>
        {onChangeType ? (
          <Button
            variant="ghost"
            size="sm"
            className="underline"
            aria-label={t(m.pickers.changeType)}
            onClick={onChangeType}
          >
            {t(m.pickers.change)}
          </Button>
        ) : null}
      </div>
      <CategoryField {...access('categories')} />
      <BrandField {...access('brands')} />
      <TaxClassField {...access('taxes')} />
    </Card>
  );
}
