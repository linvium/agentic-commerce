import { checkoutBase, channelSettingsRow, settingsRow } from './settings.js';

// F30 §8.10: where a cart recovery link of a channel leads. F15 asks through its port.

export type HostedRecoveryRequest = {
  environmentId: string;
  channelId: string;
  token: string;
  /** The link of the channel's F05 `cart_recovery` template; null when it has none. */
  storefrontUrl: string | null;
};

/** The hosted checkout's recovery URL, or null when the storefront's own link applies. */
export function hostedRecoveryUrl(platformUrl: string) {
  return async (request: HostedRecoveryRequest): Promise<string | null> => {
    const settings = await settingsRow(request.environmentId);
    const channel = await channelSettingsRow(request.environmentId, request.channelId);
    if (settings.status !== 'enabled' || !channel.enabled) return null;
    const hosted =
      channel.recovery_target === 'hosted_checkout' ||
      (channel.recovery_target === 'auto' && request.storefrontUrl === null);
    if (!hosted) return null;
    return `${checkoutBase(platformUrl, request.environmentId)}/r/${request.token}`;
  };
}
