import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { csrfStore } from '../src/shared/session/csrf';
import { renderDashboard } from './dashboard-fixture';
import { json, recorder } from './org-fixture';

/** The pages for people without a session (F01 §12.4–12.6): sign up and the links of our emails. */

vi.setConfig({ testTimeout: 15_000 });

const refuse = (status: number, code: string, field?: string) =>
  json(status, { errors: [{ code, message: code, ...(field && { field }) }], request_id: 'r' });

function show(path: string, answer: (url: string) => Response | undefined) {
  const rec = recorder();
  const view = renderDashboard(path, {
    handle: (url, init) => {
      if (!url.startsWith('/org/api/auth') && !url.startsWith('/org/api/invitation')) {
        return undefined;
      }
      rec.record(url, init);
      return answer(url);
    },
  });
  const bodyOf = (url: string) => rec.requests.find((request) => request.url === url)?.body;
  return { ...view, requests: rec.requests, bodyOf };
}

async function fill(user: ReturnType<typeof userEvent.setup>, password = 'violet anchor 7142') {
  await user.type(await screen.findByLabelText('Full name'), 'Jana Nova');
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByLabelText(/I agree to the Terms/));
}
const submit = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: 'Create account' }));

describe('sign up', () => {
  it('opens from sign in, and then asks to check the inbox', async () => {
    const user = userEvent.setup();
    const { bodyOf } = show('/sign-in', () => json(200, { status: 'verification_sent' }));
    await user.click(await screen.findByRole('link', { name: 'Create an account' }));
    await fill(user);
    await user.type(screen.getByLabelText('Work email'), 'jana@acme.test');
    await submit(user);
    expect(await screen.findByRole('heading', { name: 'Check your inbox' })).toBeInTheDocument();
    expect(screen.getByText(/jana@acme\.test/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send again in/ })).toBeDisabled();
    expect(bodyOf('/org/api/auth/sign-up')).toMatchObject({
      email: 'jana@acme.test',
      full_name: 'Jana Nova',
      accept_terms: true,
      marketing_opt_in: false,
    });
  });

  it('says what is missing before it asks the server', async () => {
    const user = userEvent.setup();
    const { requests } = show('/sign-up', () => undefined);
    await user.type(await screen.findByLabelText('Password'), 'short');
    await submit(user);
    expect(await screen.findByText('Enter your name.')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Use at least 12 characters.')).toBeInTheDocument();
    expect(screen.getByText('Agree to the terms to continue.')).toBeInTheDocument();
    expect(requests).toEqual([]);
  });

  it.each([
    ['PASSWORD_BREACHED', /appeared in a data breach/],
    ['PASSWORD_POLICY', /too easy to guess/],
    ['RATE_LIMITED', /Too many attempts/],
  ])('explains %s', async (code, text) => {
    const user = userEvent.setup();
    show('/sign-up', () => refuse(422, code, 'password'));
    await fill(user);
    await user.type(screen.getByLabelText('Work email'), 'jana@acme.test');
    await submit(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });
});

describe('sign up from an invitation (US-F01-02)', () => {
  const TOKEN = 'tok_abcdefgh';
  const preview = (status = 'pending') =>
    json(200, {
      organization: { name: 'Demo', logo_url: null },
      inviter: { name: 'Ana' },
      email_masked: 'j•••@acme.test',
      assignments_summary: { org_role_name: 'Admin', store_access_count: 0 },
      requires_sso: false,
      status,
      expires_at: '2099-01-01T00:00:00.000Z',
      user_exists: false,
    });
  const answers =
    (accept: () => Response) =>
    (url: string): Response | undefined =>
      url.endsWith('/preview')
        ? preview()
        : url.endsWith('/accept')
          ? accept()
          : json(200, { status: 'signed_in', csrf_token: 'csrf_new' });

  it('starts on the accept page and ends in the organization', async () => {
    const user = userEvent.setup();
    let joined = false;
    const { router, bodyOf } = show(
      `/invitations/accept?token=${TOKEN}`,
      answers(() => {
        if (!csrfStore.get()) return refuse(401, 'UNAUTHENTICATED');
        joined = true;
        return json(200, {
          organization: { id: 'org_1', name: 'Demo', slug: 'demo' },
          member_id: 'mem_1',
          dropped_assignments: [],
        });
      }),
    );
    csrfStore.set(undefined);
    await user.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    await user.click(await screen.findByRole('link', { name: 'Create account to accept' }));
    expect(await screen.findByText(/Ana invited you/)).toBeInTheDocument();
    expect(screen.getByLabelText('Work email')).toHaveValue('j•••@acme.test');
    expect(screen.getByLabelText('Work email')).toHaveAttribute('readonly');
    await fill(user);
    await submit(user);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/o/demo');
    });
    expect(joined).toBe(true);
    const sent = bodyOf('/org/api/auth/sign-up');
    expect(sent).toMatchObject({ invitation_token: TOKEN });
    expect(sent).not.toHaveProperty('email');
  });

  it('goes to the accept page when joining fails, with the account made', async () => {
    const user = userEvent.setup();
    const { router } = show(
      `/sign-up?invitation=${TOKEN}`,
      answers(() => refuse(409, 'ORG_NOT_ACCEPTING')),
    );
    await fill(user);
    await submit(user);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/invitations/accept');
    });
  });

  it('says when the invitation has ended', async () => {
    show(`/sign-up?invitation=${TOKEN}`, () => preview('revoked'));
    expect(await screen.findByRole('alert')).toHaveTextContent('no longer valid');
  });
});

describe('the links of our emails', () => {
  it.each([
    ['unlock', 'Unlock account', 'unlock', /Your account is unlocked/],
    ['report-not-me', 'Secure my account', 'report-not-me', /every device is signed out/],
    ['confirm-email-change', 'Confirm email', 'email-change-confirm', /Your email is changed/],
    ['revert-email-change', 'Restore my email', 'email-change-revert', /old address is restored/],
  ])('/%s waits for the button, then does it', async (path, button, operation, done) => {
    const user = userEvent.setup();
    const { requests } = show(`/${path}?token=tok_1`, () =>
      json(200, { ok: true, next: 'reset_password' }),
    );
    await screen.findByRole('button', { name: button });
    expect(requests).toEqual([]);
    await user.click(screen.getByRole('button', { name: button }));
    expect(await screen.findByRole('status')).toHaveTextContent(done);
    expect(requests).toMatchObject([
      { url: `/org/api/auth/${operation}`, body: { token: 'tok_1' } },
    ]);
  });

  it('says when a link no longer works', async () => {
    const user = userEvent.setup();
    show('/unlock?token=old', () => refuse(422, 'TOKEN_EXPIRED', 'token'));
    await user.click(await screen.findByRole('button', { name: 'Unlock account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('has expired or was already used');
  });

  it('confirms an address from the mailed link', async () => {
    const { bodyOf } = show('/verify-email?token=tok_1', () =>
      json(200, { status: 'verified', signed_in: false }),
    );
    expect(await screen.findByText('Email verified.')).toBeInTheDocument();
    expect(bodyOf('/org/api/auth/verify-email')).toEqual({ token: 'tok_1' });
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveAttribute('href', '/sign-in');
  });

  it('sets a new password from the mailed link, and offers a new link when it is old', async () => {
    const user = userEvent.setup();
    let fail = true;
    const { requests } = show('/reset-password?token=tok_1', () =>
      fail ? refuse(422, 'TOKEN_INVALID', 'token') : json(200, { ok: true }),
    );
    await user.type(await screen.findByLabelText('New password'), 'violet anchor 7142');
    await user.type(screen.getByLabelText('Confirm new password'), 'violet anchor 7142');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(await screen.findByRole('link', { name: 'Ask for a new link' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(await screen.findByText(/Password updated/)).toBeInTheDocument();
    expect(requests[0]?.body).toEqual({ token: 'tok_1', new_password: 'violet anchor 7142' });
  });
});

describe('someone without an organization', () => {
  it('starts with creating one', async () => {
    const { router } = renderDashboard('/', {
      handle: (url) =>
        url.startsWith('/org/api/dashboard/switch-targets')
          ? json(200, { organizations: [], stores: [], environments: [] })
          : undefined,
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding/organization');
    });
  });
});
