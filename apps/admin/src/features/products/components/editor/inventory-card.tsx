import { useRouter } from '@tanstack/react-router';
import { Warehouse } from 'lucide-react';
import { SectionCard } from '../../../../shared/detail';
import { useT } from '../../../../shared/i18n';
import { Button } from '../../../../shared/ui';
import type { ProductStock } from '../../hooks/use-product-stock';
import { editorMessages as m } from '../../lib/editor-messages';

/** The real stock of the product, with the way to the inventory screens. */
export function InventoryCard({ stock, base }: { stock: ProductStock; base: string }) {
  const t = useT();
  const router = useRouter();
  const href = `${base}/inventory`;
  return (
    <SectionCard
      hue="delivery"
      icon={Warehouse}
      title={t(m.sections.inventory)}
      aside={
        <Button
          variant="ghost"
          size="sm"
          className="underline"
          onClick={() => {
            void router.navigate({ href });
          }}
        >
          {t(m.sections.inventoryOpen)}
        </Button>
      }
    >
      <p className="px-4 py-3">
        {t(m.sections.inventoryCount, { count: stock.total, warehouses: stock.warehouses })}
      </p>
    </SectionCard>
  );
}
