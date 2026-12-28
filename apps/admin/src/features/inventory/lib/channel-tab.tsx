import { Suspense } from 'react';
import { FormSectionSkeleton } from '../../../shared/detail';
import { registerChannelTab, type ChannelTabProps } from '../../channels';
import { ChannelInventoryTab } from '../components/channel-inventory-tab';
import { inventoryMessages } from './messages';

function InventoryChannelTab({ channel, canWrite }: ChannelTabProps) {
  // Its own boundary: the channel page stays while the tab's data is pending (FE-52).
  return (
    <Suspense
      fallback={
        <div className="flex max-w-3xl flex-col gap-8 p-6">
          <FormSectionSkeleton />
          <FormSectionSkeleton />
        </div>
      }
    >
      <ChannelInventoryTab channelId={channel.id} canWrite={canWrite} />
    </Suspense>
  );
}

// F10 §12.5: the channel detail shows an Inventory tab to everyone who can read warehouses.
registerChannelTab({
  key: 'inventory',
  label: inventoryMessages.channel.tab,
  permission: 'warehouses:read',
  component: InventoryChannelTab,
});
