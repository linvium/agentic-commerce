import { callOperation, type ApiClientOptions } from '@commerce/api-client';
import {
  authResendVerification,
  authSignUp,
  invitationAccept,
  invitationPreview,
} from '@commerce/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useT } from '../../../shared/i18n';
import { LinesSkeleton } from '../../../shared/detail';
import { csrfStore } from '../../../shared/session/csrf';
import { Button, useFailureToast } from '../../../shared/ui';
import { AuthCard } from '../components/auth-card';
import { BackToSignIn } from '../components/back-to-sign-in';
import { SignUpForm, type SignUpValues } from '../components/sign-up-form';
import { authMessages } from '../messages';

const m = authMessages.signUp;
/** The version of the terms the checkbox agrees to; change it when the terms change. */
const TERMS_VERSION = '2026-12';
const RESEND_AFTER_SECONDS = 60;

type SignUpPageProps = { api: ApiClientOptions; invitation: string | undefined };

/** `/sign-up` (F01 §12.4), also from an invitation: `/sign-up?invitation=`. */
export function SignUpPage({ api, invitation }: SignUpPageProps) {
  return invitation === undefined ? (
    <OpenSignUp api={api} />
  ) : (
    <InvitedSignUp api={api} token={invitation} />
  );
}

function useSignUp(api: ApiClientOptions, invitation?: string) {
  return useMutation({
    mutationFn: (values: SignUpValues) =>
      callOperation(api, authSignUp, {
        ...(invitation === undefined ? { email: values.email } : { invitation_token: invitation }),
        full_name: values.full_name,
        password: values.password,
        accept_terms: true,
        terms_version: TERMS_VERSION,
        marketing_opt_in: values.marketing_opt_in,
        dashboard_language: navigator.language.split('-')[0]?.toLowerCase() ?? 'en',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
  });
}

function OpenSignUp({ api }: { api: ApiClientOptions }) {
  const t = useT();
  const signUp = useSignUp(api);
  if (signUp.isSuccess) {
    return <CheckInbox api={api} email={signUp.variables.email} onChangeEmail={signUp.reset} />;
  }
  return (
    <AuthCard title={m.title}>
      <p className="text-muted-fg">{t(m.intro)}</p>
      <SignUpForm error={signUp.error} pending={signUp.isPending} onSubmit={signUp.mutate} />
      <HaveAccount />
    </AuthCard>
  );
}

function HaveAccount() {
  const t = useT();
  return (
    <Link to="/sign-in" className="text-accent-fg text-sm underline">
      {t(m.haveAccount)}
    </Link>
  );
}

/** Whether or not the address had an account, the answer is the same (F01 §9.2). */
function CheckInbox({
  api,
  email,
  onChangeEmail,
}: {
  api: ApiClientOptions;
  email: string;
  onChangeEmail: () => void;
}) {
  const t = useT();
  const failed = useFailureToast();
  const [wait, setWait] = useState(RESEND_AFTER_SECONDS);
  useEffect(() => {
    // Synchronizes with the clock: one tick a second until the email may be sent again.
    if (wait === 0) return;
    const timer = setTimeout(() => {
      setWait(wait - 1);
    }, 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [wait]);
  const resend = useMutation({
    mutationFn: () => callOperation(api, authResendVerification, { email }),
    onSuccess: () => {
      setWait(RESEND_AFTER_SECONDS);
    },
    onError: failed,
  });
  return (
    <AuthCard title={m.inboxTitle}>
      <p role="status" className="text-sm">
        {t(m.inbox, { email })}
      </p>
      <Button
        variant="secondary"
        disabled={wait > 0 || resend.isPending}
        onClick={() => {
          resend.mutate();
        }}
      >
        {wait > 0 ? t(m.resendIn, { seconds: wait }) : t(m.resend)}
      </Button>
      <Button variant="ghost" onClick={onChangeEmail}>
        {t(m.changeEmail)}
      </Button>
    </AuthCard>
  );
}

/** The invitation proves the address: no verification email, straight into the organization. */
function InvitedSignUp({ api, token }: { api: ApiClientOptions; token: string }) {
  const t = useT();
  const router = useRouter();
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- FE-30: the token identifies the answer; `api` is the service object
  const preview = useQuery({
    queryKey: [invitationPreview.name, token] as const,
    queryFn: () => callOperation(api, invitationPreview, { token }),
    retry: false,
  });
  const signUp = useSignUp(api, token);
  const join = async () => {
    try {
      const { organization } = await callOperation(api, invitationAccept, { token });
      await router.navigate({ to: '/o/$orgSlug', params: { orgSlug: organization.slug } });
    } catch {
      // The accept page says why, and lets them try again; the account exists by now.
      await router.navigate({ to: '/invitations/accept', search: { token } });
    }
  };
  const submit = (values: SignUpValues) => {
    signUp.mutate(values, {
      onSuccess: (result) => {
        if (result.csrf_token !== undefined) csrfStore.set(result.csrf_token);
        void join();
      },
    });
  };
  if (preview.isPending) {
    return (
      <AuthCard title={m.title}>
        <LinesSkeleton lines={3} />
      </AuthCard>
    );
  }
  if (preview.isError || preview.data.status !== 'pending') {
    return (
      <AuthCard title={m.title}>
        <p role="alert" className="text-sm">
          {t(m.invitationEnded)}
        </p>
        <BackToSignIn />
      </AuthCard>
    );
  }
  const { inviter, organization, email_masked: email } = preview.data;
  return (
    <AuthCard title={m.title}>
      <p className="text-muted-fg">
        {inviter.name === null
          ? t(m.invitedAnonymous, { organization: organization.name })
          : t(m.invited, { inviter: inviter.name, organization: organization.name })}
      </p>
      <SignUpForm
        invitedEmail={email}
        error={signUp.error}
        pending={signUp.isPending || signUp.isSuccess}
        onSubmit={submit}
      />
      <HaveAccount />
    </AuthCard>
  );
}
