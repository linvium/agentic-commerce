import { useT } from '../../../../shared/i18n';
import { StatusBadge } from '../../../../shared/ui';
import { productMessages as m } from '../../lib/messages';

/** On every section with figures from `lib/sample-statistics`, so nobody reads them as real. */
export function SampleChip() {
  const t = useT();
  return <StatusBadge tone="warn">{t(m.page.sampleData)}</StatusBadge>;
}
