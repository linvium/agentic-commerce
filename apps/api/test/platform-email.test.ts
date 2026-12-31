import type { EmailMessage, EmailTemplateKey } from '@commerce/auth';
import { closeDatabase, configureDatabase, runInScope } from '@commerce/db';
import { startTestDatabase, type TestDatabase } from '@commerce/db/testing';
import { createRedis } from '@commerce/events';
import { RedisContainer, type StartedRedisContainer } from '@testcontainers/redis';
import type { Redis } from 'ioredis';
import { createServer, type AddressInfo, type Server } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { SmtpPlatformMailer, type PlatformEmailConfig } from '../src/platform-email/mailer.js';
import { renderPlatformEmail } from '../src/platform-email/render.js';
import { EMAIL_TEMPLATES } from '../src/platform-email/templates.js';

/** The platform's own emails (F01 §12.13, 04 §6.2) against a mail server in this process. */

const URL_ = 'https://dash.test/x?token=a_b&n=1';
const PARAMS: Record<EmailTemplateKey, Record<string, string>> = {
  email_verification: { verify_url: URL_ },
  maintenance_ending: {
    store_name: 'Shop',
    ends_at: '2026-12-05T10:12:00.000Z',
    open_url: URL_,
  },
  signup_existing_account: { sign_in_url: URL_, reset_password_url: URL_ },
  account_locked: { unlock_url: URL_, reset_password_url: URL_, locked_minutes: '15' },
  password_breached: { sign_in_url: URL_ },
  password_reset: { reset_url: URL_, mode: 'reset' },
  password_changed: {
    changed_at: '2026-12-05T10:12:00.000Z',
    user_agent: '',
    report_not_me_url: URL_,
  },
  magic_link: { sign_in_url: URL_, requested_ip: '203.0.113.0/24', requested_user_agent: '' },
  email_change_confirm: { confirm_url: URL_, new_email: 'new@example.test' },
  email_change_notice: { revert_url: URL_, new_email: 'new@example.test' },
  mfa_factor_added: { factor_name: 'Phone', factor_type: 'totp', security_url: URL_ },
  mfa_factor_removed: { factor_name: 'Phone', factor_type: 'sms', security_url: URL_ },
  recovery_code_used: { remaining: '7', security_url: URL_ },
  new_device_sign_in: {
    browser: 'Chrome 131',
    os: 'Windows',
    location: '',
    signed_in_at: '2026-12-05T10:12:00.000Z',
    ip_masked: '203.0.113.0/24',
    not_me_url: URL_,
  },
  suspicious_sign_in_code: { code: '123456', expires_in_minutes: '10' },
  email_otp_step_up: { code: '123456', expires_in_minutes: '10' },
  sessions_revoked_everywhere: { revoked_count: '3', user_agent: '' },
  member_invitation: {
    inviter_name: 'Ana',
    organization_name: 'Acme',
    role_summary: 'Admin',
    personal_message: '',
    accept_url: URL_,
    expires_on: '2026-12-12',
  },
  invitation_accepted: {
    member_name: 'Jan',
    organization_name: 'Acme',
    dropped_count: '2',
    members_url: URL_,
  },
  member_access_changed: { organization_name: 'Acme', org_role: 'Admin', access_url: URL_ },
  member_access_expiring: { role_name: 'A', organization_name: 'Acme', expires_on: '2026-12-12' },
  member_access_expired: { role_name: 'A', organization_name: 'Acme' },
  ownership_transfer_requested: {
    owner_name: 'Ana',
    organization_name: 'Acme',
    accept_url: URL_,
    expires_on: '2026-12-12',
  },
  ownership_transferred: { organization_name: 'Acme', new_owner_name: 'Jan' },
  member_mfa_reset: { organization_name: 'Acme' },
  organization_mfa_required: {
    organization_name: 'Acme',
    deadline: '2026-12-12',
    security_url: URL_,
  },
  audit_export_ready: {
    organization_name: 'Acme',
    export_id: 'aex_1',
    format: 'csv',
    row_count: '1250',
    download_url: URL_,
    expires_at: '2026-12-05T10:12:00.000Z',
  },
  staff_alert: { title: 'New order #1042', body: '', open_url: URL_ },
  staff_alert_digest: { store_name: 'Acme', count: '2', items: 'One\nTwo', open_url: URL_ },
};
const message = (template: EmailTemplateKey, locale = 'en', params = {}): EmailMessage => ({
  template,
  to: 'ana@example.test',
  locale,
  params: { ...PARAMS[template], ...params },
});
const render = (...args: Parameters<typeof message>) =>
  renderPlatformEmail(message(...args), 'Olymp');

describe('the text of a platform email', () => {
  it.each(['en', 'bs', 'hr', 'sr'])('renders every template in %s', (locale) => {
    for (const template of Object.keys(EMAIL_TEMPLATES) as EmailTemplateKey[]) {
      const email = render(template, locale);
      expect(email.subject, template).not.toBe('');
      expect(email.subject + email.text, template).not.toMatch(
        /[{}]|undefined|\p{Script=Cyrillic}/u,
      );
      const buttons = EMAIL_TEMPLATES[template].actions?.length ?? 0;
      expect(
        email.html.match(/<a href="https:\/\/dash\.test\/x\?token=a_b&amp;n=1"/g) ?? [],
      ).toHaveLength(buttons);
      expect(email.text.split(URL_)).toHaveLength(buttons + 1);
    }
  });

  it('is in the language of the recipient, English when there is none', () => {
    expect(render('password_reset', 'bs').subject).toBe('Postavite novu lozinku');
    expect(render('password_reset', 'sr-Latn-BA').subject).toBe('Postavite novu lozinku');
    expect(render('password_reset', 'pl').subject).toBe('Choose a new password');
  });

  it('writes dates, devices and what is not known for people', () => {
    const chrome =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const changed = render('password_changed', 'en', { user_agent: chrome }).text;
    expect(changed).toContain('Time: 5 Dec 2026, 10:12 UTC');
    expect(changed).toContain('Device: Chrome 131, Windows');
    expect(render('member_invitation', 'bs').text).toMatch(/do 12\. dec 2026\.$/m);
    expect(render('new_device_sign_in').text).toContain('Place: unknown (203.0.113.0/24)');
  });

  it('never turns what a person wrote into markup, a link or a header', () => {
    const { subject, html } = render('member_invitation', 'en', {
      inviter_name: 'Ana\r\nBcc: all@example.test',
      personal_message: '<a href="https://evil.test">click</a> https://evil.test',
    });
    expect(subject).toBe('Ana Bcc: all@example.test invited you to join Acme');
    expect(html).toContain('&lt;a href=&quot;https://evil.test&quot;&gt;');
    expect(html.match(/<a /g)).toHaveLength(1);
  });
});

describe('PLATFORM_SMTP_URL', () => {
  const read = (url?: string, from?: string) =>
    loadConfig({
      DATABASE_URL_APP: 'postgres://app@localhost/app',
      PLATFORM_DOMAIN: 'example.test',
      ...(url && { PLATFORM_SMTP_URL: url }),
      ...(from && { PLATFORM_EMAIL_FROM: from }),
    }).platformEmail;

  it('names the server, its security and the account', () => {
    expect(read()).toBeUndefined();
    expect(read('smtps://resend:p%40ss@smtp.example.test')).toEqual({
      host: 'smtp.example.test',
      port: 465,
      security: 'tls',
      username: 'resend',
      password: 'p@ss',
      from: { email: 'no-reply@example.test', name: 'Commerce' },
    });
    expect(read('smtp://u:p@h.test')).toMatchObject({ port: 587, security: 'starttls' });
    expect(read('smtp://localhost:1025?security=none', 'Olymp <hi@olymp.test>')).toMatchObject({
      port: 1025,
      security: 'none',
      from: { email: 'hi@olymp.test', name: 'Olymp' },
    });
    expect(() => read('https://h.test')).toThrow('PLATFORM_SMTP_URL');
    expect(() => read('smtp://h.test', 'hi@olymp.test')).toThrow('PLATFORM_EMAIL_FROM');
  });
});

describe('sending', () => {
  let database: TestDatabase;
  let container: StartedRedisContainer;
  let redis: Redis;
  let server: Server;
  let config: PlatformEmailConfig;
  /** What the server got, and its answers to the next recipients (250 when there is none). */
  let received: string[] = [];
  let answers: string[] = [];
  let mailer: SmtpPlatformMailer | undefined;
  const errors: string[] = [];

  beforeAll(async () => {
    server = createServer((socket) => {
      let body: string | null = null;
      let buffer = '';
      socket.setEncoding('utf8');
      socket.write('220 test\r\n');
      socket.on('data', (chunk: string) => {
        buffer += chunk;
        for (let end = buffer.indexOf('\r\n'); end >= 0; end = buffer.indexOf('\r\n')) {
          const line = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          if (body !== null) {
            if (line === '.') {
              received.push(body);
              body = null;
              socket.write('250 ok\r\n');
            } else body += `${line}\r\n`;
          } else if (line.startsWith('DATA')) {
            body = '';
            socket.write('354 go\r\n');
          } else if (line.startsWith('RCPT')) {
            socket.write(`${answers.shift() ?? '250 ok'}\r\n`);
          } else if (line.startsWith('QUIT')) socket.end('221 bye\r\n');
          else socket.write('250 ok\r\n');
        }
      });
      socket.on('error', () => undefined);
    });
    [database, container] = await Promise.all([
      startTestDatabase(),
      new RedisContainer('redis:7-alpine').start(),
      new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve)),
    ]);
    configureDatabase({ appUrl: database.appUrl, applicationName: 'platform-email-test' });
    redis = createRedis(container.getConnectionUrl());
    config = {
      host: '127.0.0.1',
      port: (server.address() as AddressInfo).port,
      security: 'none',
      username: '',
      password: '',
      from: { email: 'no-reply@example.test', name: 'Olymp' },
    };
  });
  afterEach(async () => {
    await mailer?.stop();
    mailer = undefined;
    received = [];
    answers = [];
    errors.length = 0;
  });
  afterAll(async () => {
    await redis.quit();
    server.close();
    await closeDatabase();
    await Promise.all([database.stop(), container.stop()]);
  });

  const start = (queued = true) =>
    (mailer = new SmtpPlatformMailer(config, {
      connection: queued ? redis : undefined,
      backoffMs: 50,
      onError: (error) => errors.push(error),
    }));
  const arrived = (count: number) =>
    vi.waitFor(
      () => {
        expect(received).toHaveLength(count);
      },
      { timeout: 10_000 },
    );

  it.each([true, false])('delivers the email (through Redis: %s)', async (queued) => {
    await start(queued).check();
    await mailer?.send(message('email_verification'));
    await arrived(1);
    expect(received[0]).toContain('From: "Olymp" <no-reply@example.test>');
    expect(received[0]).toContain('To: <ana@example.test>');
    expect(received[0]).toContain('Subject: Confirm your email address');
    expect(received[0]).toContain('multipart/alternative');
  });

  it('tries again when the server is busy', async () => {
    answers = ['451 later', '451 later'];
    await start().send(message('email_verification'));
    await arrived(1);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('trying again');
  });

  it('gives up at once when the address is refused, and keeps nothing', async () => {
    answers = ['550 no such user'];
    await start().send(message('email_verification'));
    await vi.waitFor(
      () => {
        expect(errors[0]).toContain('given up');
      },
      { timeout: 10_000 },
    );
    expect(errors).toHaveLength(1);
    // No one-time link stays behind in Redis.
    expect(await redis.keys('bull:work.platform_email:[0-9]*')).toEqual([]);
  });

  it('waits for the commit and drops what was rolled back (TN-10)', async () => {
    const scope = { kind: 'platform' } as const;
    start();
    await expect(
      runInScope(scope, async () => {
        await mailer?.send(message('password_reset'));
        throw new Error('rolled back');
      }),
    ).rejects.toThrow('rolled back');
    await runInScope(scope, async () => {
      await mailer?.send(message('email_verification'));
    });
    await arrived(1);
    expect(received[0]).toContain('Subject: Confirm your email address');
  });
});
