import { callOperation, type ApiClientOptions } from '@commerce/api-client';
import {
  authEmailChangeConfirm,
  authEmailChangeRevert,
  authReportNotMe,
  authUnlock,
} from '@commerce/contracts';
import { useMutation } from '@tanstack/react-query';
import { useT } from '../../../shared/i18n';
import { Button } from '../../../shared/ui';
import { AuthCard } from '../components/auth-card';
import { BackToSignIn } from '../components/back-to-sign-in';
import { linkFailure } from '../lib/failures';
import { authMessages } from '../messages';

type LinkPageProps = { api: ApiClientOptions; token: string };

type Operation =
  | typeof authUnlock
  | typeof authReportNotMe
  | typeof authEmailChangeConfirm
  | typeof authEmailChangeRevert;

/**
 * The page of an emailed link that changes the account. The change waits for the button: mail
 * scanners open links, and must not lock an account or change its address.
 */
function EmailLinkPage({
  api,
  token,
  operation,
  messages: m,
}: LinkPageProps & {
  operation: Operation;
  messages: (typeof authMessages.links)[keyof typeof authMessages.links];
}) {
  const t = useT();
  const change = useMutation({ mutationFn: () => callOperation(api, operation, { token }) });
  return (
    <AuthCard title={m.title}>
      {change.isSuccess ? (
        <p role="status" className="text-sm">
          {t(m.done)}
        </p>
      ) : (
        <>
          <p className="text-muted-fg">{t(m.intro)}</p>
          {change.isError ? (
            <p role="alert" className="text-bad-fg text-sm">
              {t(linkFailure(change.error) ?? authMessages.tryAgain)}
            </p>
          ) : null}
          <Button
            variant="primary"
            disabled={change.isPending}
            onClick={() => {
              change.mutate();
            }}
          >
            {t(m.submit)}
          </Button>
        </>
      )}
      <BackToSignIn />
    </AuthCard>
  );
}

/** `/unlock?token=`, from the "account locked" email. */
export function UnlockPage(props: LinkPageProps) {
  return <EmailLinkPage {...props} operation={authUnlock} messages={authMessages.links.unlock} />;
}

/** `/report-not-me?token=`, from the emails about a new device or a changed password. */
export function ReportNotMePage(props: LinkPageProps) {
  return (
    <EmailLinkPage {...props} operation={authReportNotMe} messages={authMessages.links.notMe} />
  );
}

/** `/confirm-email-change?token=`, mailed to the new address. */
export function ConfirmEmailChangePage(props: LinkPageProps) {
  return (
    <EmailLinkPage
      {...props}
      operation={authEmailChangeConfirm}
      messages={authMessages.links.confirmEmail}
    />
  );
}

/** `/revert-email-change?token=`, mailed to the old address. */
export function RevertEmailChangePage(props: LinkPageProps) {
  return (
    <EmailLinkPage
      {...props}
      operation={authEmailChangeRevert}
      messages={authMessages.links.revertEmail}
    />
  );
}
