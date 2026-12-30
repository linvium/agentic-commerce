import { callOperation, type ApiClientOptions } from '@commerce/api-client';
import {
  authPasswordResetComplete,
  authPasswordResetRequest,
  authResendVerification,
  authVerifyEmail,
} from '@commerce/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useT } from '../../../shared/i18n';
import { csrfStore } from '../../../shared/session/csrf';
import { Button, Input, useFailureToast } from '../../../shared/ui';
import { AuthCard } from '../components/auth-card';
import { BackToSignIn } from '../components/back-to-sign-in';
import { linkFailure, passwordFailure } from '../lib/failures';
import { authMessages } from '../messages';
import { LinesSkeleton } from '../../../shared/detail';

const m = authMessages.recovery;

/** `/forgot-password` (F01 §12.6): always the same answer, whether or not the address has an account. */
export function ForgotPasswordPage({ api }: { api: ApiClientOptions }) {
  const t = useT();
  const [email, setEmail] = useState('');
  const request = useMutation({
    mutationFn: () => callOperation(api, authPasswordResetRequest, { email: email.trim() }),
  });
  return (
    <AuthCard title={m.forgotTitle}>
      {request.isSuccess ? (
        <p role="status" className="text-sm">
          {t(m.forgotSent, { email: email.trim() })}
        </p>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (email.trim() !== '') request.mutate();
          }}
        >
          <p className="text-muted-fg">{t(m.forgotIntro)}</p>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{t(authMessages.email)}</span>
            <Input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
              }}
            />
          </label>
          {request.isError ? (
            <p role="alert" className="text-bad-fg text-sm">
              {t(authMessages.failed)}
            </p>
          ) : null}
          <Button type="submit" variant="primary" disabled={request.isPending}>
            {t(m.forgotSubmit)}
          </Button>
        </form>
      )}
      <BackToSignIn />
    </AuthCard>
  );
}

/** `/reset-password?token=` (F01 §12.6). */
export function ResetPasswordPage({ api, token }: { api: ApiClientOptions; token: string }) {
  const t = useT();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const complete = useMutation({
    mutationFn: () =>
      callOperation(api, authPasswordResetComplete, { token, new_password: password }),
  });
  const tooShort = password !== '' && password.length < 12;
  const mismatch = confirm !== '' && confirm !== password;
  const expired = linkFailure(complete.error) !== null;
  return (
    <AuthCard title={m.resetTitle}>
      {complete.isSuccess ? (
        <p role="status" className="text-sm">
          {t(m.resetDone)}
        </p>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!tooShort && !mismatch && password !== '' && confirm !== '') complete.mutate();
          }}
        >
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{t(authMessages.changePassword.next)}</span>
            <Input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
              }}
            />
            {tooShort ? (
              <span role="alert" className="text-bad-fg text-xs">
                {t(authMessages.changePassword.tooShort)}
              </span>
            ) : null}
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{t(authMessages.changePassword.confirm)}</span>
            <Input
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => {
                setConfirm(event.target.value);
              }}
            />
            {mismatch ? (
              <span role="alert" className="text-bad-fg text-xs">
                {t(authMessages.changePassword.mismatch)}
              </span>
            ) : null}
          </label>
          {complete.isError ? (
            <p role="alert" className="text-bad-fg text-sm">
              {t(
                linkFailure(complete.error) ??
                  passwordFailure(complete.error) ??
                  authMessages.tryAgain,
              )}
            </p>
          ) : null}
          <Button type="submit" variant="primary" disabled={complete.isPending}>
            {t(m.resetSubmit)}
          </Button>
        </form>
      )}
      {expired ? (
        <Link to="/forgot-password" className="text-accent-fg text-sm underline">
          {t(m.askAgain)}
        </Link>
      ) : null}
      {complete.isSuccess || expired ? <BackToSignIn /> : null}
    </AuthCard>
  );
}

/** `/verify-email?token=` (F01 §12.5): consumes the link once on load. */
export function VerifyEmailPage({ api, token }: { api: ApiClientOptions; token: string }) {
  const t = useT();
  const verify = useQuery({
    queryKey: ['auth.verify_email', token, api],
    queryFn: async () => {
      const result = await callOperation(api, authVerifyEmail, { token });
      if (result.signed_in) csrfStore.set(result.csrf_token);
      return result;
    },
    retry: false,
    staleTime: Infinity,
  });
  const [email, setEmail] = useState('');
  const failed = useFailureToast();
  const resend = useMutation({
    mutationFn: () => callOperation(api, authResendVerification, { email: email.trim() }),
    onError: failed,
  });
  return (
    <AuthCard title={m.verifyTitle}>
      {verify.isPending ? <LinesSkeleton lines={2} /> : null}
      {verify.isSuccess ? (
        <>
          <p role="status" className="text-sm">
            {t(m.verified)}
          </p>
          <Link
            to={verify.data.signed_in ? '/' : '/sign-in'}
            className="text-accent-fg text-sm underline"
          >
            {t(m.continue)}
          </Link>
        </>
      ) : null}
      {verify.isError ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (email.trim() !== '') resend.mutate();
          }}
        >
          <p role="alert" className="text-bad-fg text-sm">
            {t(m.verifyExpired)}
          </p>
          {resend.isSuccess ? (
            <p role="status" className="text-sm">
              {t(m.resent)}
            </p>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{t(authMessages.email)}</span>
                <Input
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                  }}
                />
              </label>
              <Button type="submit" variant="primary" disabled={resend.isPending}>
                {t(m.resend)}
              </Button>
            </>
          )}
        </form>
      ) : null}
    </AuthCard>
  );
}
