import type { ApiClientOptions } from '@commerce/api-client';
import type { Product } from '@commerce/contracts';
import { useQuery } from '@tanstack/react-query';
import { Image as ImageIcon } from 'lucide-react';
import { SectionCard, thumbnailsQuery } from '../../../../shared/detail';
import { useT } from '../../../../shared/i18n';
import { productMessages as m } from '../../lib/messages';

const SHOWN = 8;

export function MediaDescription({
  client,
  environmentId,
  product,
}: {
  client: ApiClientOptions;
  environmentId: string;
  product: Product;
}) {
  const t = useT();
  const media = [...product.media].sort((a, b) => a.sort_order - b.sort_order);
  const shown = media.slice(0, SHOWN);
  const thumbnails = useQuery(
    thumbnailsQuery(
      client,
      environmentId,
      shown.map((item) => item.asset),
    ),
  );
  const description = product.description_plaintext?.trim() ?? '';
  const empty = media.length === 0 && description === '';
  return (
    <SectionCard
      hue="invoice"
      icon={ImageIcon}
      title={t(m.page.media)}
      count={media.length > 0 ? t(m.page.photos, { count: media.length }) : null}
      aside={empty ? <span className="text-muted-fg">{t(m.page.none)}</span> : null}
    >
      {empty ? null : (
        <div className="flex flex-wrap gap-4 p-4">
          {shown.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {shown.map((item, index) => {
                const url = thumbnails.data?.get(item.asset);
                const name = item.alt ?? t(m.page.mediaPosition, { position: index + 1 });
                return (
                  <li
                    key={item.id}
                    className="bg-subtle text-muted-fg flex size-22 items-center justify-center overflow-hidden rounded-md"
                  >
                    {url ? (
                      <img src={url} alt={name} className="size-full object-cover" />
                    ) : (
                      <ImageIcon role="img" aria-label={name} className="size-5" />
                    )}
                  </li>
                );
              })}
            </ul>
          ) : null}
          <p className="min-w-64 flex-1 whitespace-pre-line">
            {description === '' ? (
              <span className="text-muted-fg">{t(m.page.noDescription)}</span>
            ) : (
              description
            )}
          </p>
        </div>
      )}
    </SectionCard>
  );
}
