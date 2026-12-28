import { Tag } from 'lucide-react';
import { Chip, SectionCard } from '../../../shared/detail';
import { useT } from '../../../shared/i18n';
import { orderMessages as m } from '../messages';

export function OrderTags({ tags }: { tags: readonly string[] }) {
  const t = useT();
  return (
    <SectionCard
      hue="neutral"
      icon={Tag}
      title={t(m.detail.tags)}
      aside={tags.length === 0 ? <span className="text-muted-fg">{t(m.detail.noTags)}</span> : null}
    >
      {tags.length === 0 ? null : (
        <ul className="flex flex-wrap gap-1.5 px-4 py-3">
          {tags.map((tag) => (
            <li key={tag}>
              <Chip>{tag}</Chip>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
