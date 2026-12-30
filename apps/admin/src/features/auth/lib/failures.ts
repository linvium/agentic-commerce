import { ApiRequestError } from '@commerce/api-client';
import type { MessageDescriptor } from '../../../shared/i18n';
import { authMessages } from '../messages';

const REFUSED: Record<string, MessageDescriptor> = {
  PASSWORD_BREACHED: authMessages.signUp.breached,
  PASSWORD_POLICY: authMessages.signUp.tooWeak,
  RATE_LIMITED: authMessages.rateLimited,
};

const codeOf = (error: unknown) => (error instanceof ApiRequestError ? error.code : undefined);

/** Why an emailed link did not work, or null for a failure that has nothing to do with it. */
export function linkFailure(error: unknown): MessageDescriptor | null {
  const field = error instanceof ApiRequestError ? error.body?.errors[0]?.field : undefined;
  return field === 'token' ? authMessages.linkExpired : null;
}

/** Why the server refused a new password, or null for any other failure. */
export function passwordFailure(error: unknown): MessageDescriptor | null {
  return REFUSED[codeOf(error) ?? ''] ?? null;
}
