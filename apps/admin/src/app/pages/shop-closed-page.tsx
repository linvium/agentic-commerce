import { Link, useParams } from '@tanstack/react-router';
import { useFormat, useT } from '../../shared/i18n';
import { ActionButton, MessagePage } from '../components/message-page';
import { shellMessages } from '../messages';

type ShopClosedPageProps = { expectedEnd: string | null; onRetry: () => void };

/** `MAINTENANCE`: the shop is closed and this person may not open it (F02 BR-F02-57). */
export function ShopClosedPage({ expectedEnd, onRetry }: ShopClosedPageProps) {
  const t = useT();
  const format = useFormat();
  const { orgSlug } = useParams({ strict: false });
  return (
    <MessagePage
      title={t(shellMessages.errors.closedTitle)}
      actions={
        <>
          <ActionButton onClick={onRetry}>{t(shellMessages.errors.retry)}</ActionButton>
          {orgSlug === undefined ? null : (
            <Link
              to="/o/$orgSlug"
              params={{ orgSlug }}
              className="border-border-strong bg-subtle rounded-md border px-3 py-1.5 text-sm font-medium"
            >
              {t(shellMessages.errors.otherStores)}
            </Link>
          )}
        </>
      }
    >
      <p>{t(shellMessages.errors.closedBody)}</p>
      {expectedEnd === null ? null : (
        <p>{t(shellMessages.errors.closedUntil, { time: format.dateTime(expectedEnd) })}</p>
      )}
    </MessagePage>
  );
}
