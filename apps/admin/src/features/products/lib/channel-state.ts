import type { Product } from '@commerce/contracts';
import type { MessageDescriptor } from '../../../shared/i18n';
import type { StatusTone } from '../../../shared/ui';
import { productMessages as m } from './messages';

export type ProductListing = Product['channel_listings'][number];

/** The state of a product in a channel, as the server computed it. */
export function channelState(listing: ProductListing | undefined): {
  label: MessageDescriptor;
  tone: StatusTone;
} {
  if (!listing) return { label: m.page.notListed, tone: 'neutral' };
  switch (listing.availability) {
    case 'available':
      return { label: m.page.visible, tone: 'ok' };
    case 'scheduled':
      return { label: m.page.scheduled, tone: 'info' };
    case 'coming_soon':
      return { label: m.page.comingSoon, tone: 'info' };
    case 'expired':
      return { label: m.page.expired, tone: 'warn' };
    case 'hidden':
      return { label: m.page.hidden, tone: 'neutral' };
  }
}
