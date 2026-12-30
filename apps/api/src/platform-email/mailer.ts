import { randomUUID } from 'node:crypto';
import type { EmailMessage, PlatformMailer } from '@commerce/auth';
import { afterCommit, currentScope } from '@commerce/db';
import { PermanentWorkError, startWorkQueue, type WorkQueue } from '@commerce/events';
import type { Redis } from 'ioredis';
import type { AdapterContext } from '../integrations/adapters.js';
import { createSmtpAdapter, type SmtpSecurity } from '../integrations/connectors/messaging/smtp.js';
import type { SendEmailInput } from '../integrations/messaging-contract.js';
import { renderPlatformEmail } from './render.js';

// The platform's own emails (04 §6.2): any provider that takes SMTP, through the F24 connector.

export type PlatformEmailConfig = {
  host: string;
  port: number;
  security: SmtpSecurity;
  username: string;
  password: string;
  from: { email: string; name: string };
};

const TIMEOUT_MS = 30_000;
/** 10 s, 20 s, 40 s … about 20 minutes in all: longer than a provider's hiccup. */
const ATTEMPTS = 8;
const BACKOFF_MS = 10_000;

export class SmtpPlatformMailer implements PlatformMailer {
  readonly #adapter;
  readonly #queue: WorkQueue<EmailMessage> | null;
  readonly #onError: (message: string) => void;

  /** Without `connection` (no Redis) a message has one attempt, in this process. */
  constructor(
    private readonly config: PlatformEmailConfig,
    options: {
      connection?: Redis | undefined;
      backoffMs?: number;
      onError?: (message: string) => void;
    } = {},
  ) {
    this.#onError =
      options.onError ??
      ((message) => {
        console.error(message);
      });
    this.#adapter = createSmtpAdapter({ heloName: config.from.email.split('@')[1] ?? 'localhost' });
    this.#queue = options.connection
      ? startWorkQueue<EmailMessage>('platform_email', (message) => this.deliver(message), {
          connection: options.connection,
          attempts: ATTEMPTS,
          backoffMs: options.backoffMs ?? BACKOFF_MS,
          onFailure: (error, final) => {
            this.#onError(
              `platform email ${final ? 'given up' : 'not sent yet, trying again'}: ${error.message}`,
            );
          },
        })
      : null;
  }

  /**
   * Hands the message over and returns at once: the answer to a sign-up or a reset never waits for
   * the provider, nor shows by its time whether an account exists. Inside a transaction the
   * message leaves after the commit (TN-10).
   */
  send(message: EmailMessage): Promise<void> {
    const handOver = () => {
      const sent = this.#queue ? this.#queue.add(message) : this.deliver(message);
      sent.catch((error: unknown) => {
        this.#onError(`platform email ${message.template} not sent: ${String(error)}`);
      });
    };
    if (currentScope()) afterCommit(handOver);
    else handOver();
    return Promise.resolve();
  }

  /** Throws when the server cannot be reached or refuses the account. */
  async check(): Promise<void> {
    await this.#call('test_connection', {});
  }

  async stop(): Promise<void> {
    await this.#queue?.stop();
  }

  private async deliver(message: EmailMessage): Promise<void> {
    const email: SendEmailInput = {
      message_id: randomUUID(),
      from: this.config.from,
      to: [{ email: message.to }],
      ...renderPlatformEmail(message, this.config.from.name),
      headers: { 'Auto-Submitted': 'auto-generated' },
    };
    await this.#call('send_email', email);
  }

  async #call(method: string, input: unknown): Promise<void> {
    const { host, port, security, username, password } = this.config;
    const context: AdapterContext = {
      connectionId: 'platform',
      environmentId: 'platform',
      organizationId: 'platform',
      definitionKey: 'smtp',
      mode: 'live',
      settings: {},
      credentials: { host, port: String(port), security, username, password },
      deadlineAt: Date.now() + TIMEOUT_MS,
      idempotencyKey: randomUUID(),
      requestId: 'platform_email',
    };
    const result = (await this.#adapter.call(method, context, input)) as {
      error?: { code: string; message: string; retryable: boolean };
    };
    if (!result.error) return;
    const text = `${result.error.code} ${result.error.message}`;
    // A wrong password is worth another try: it can be corrected before the attempts run out.
    if (result.error.retryable || result.error.code === 'AUTH_FAILED') throw new Error(text);
    throw new PermanentWorkError(text);
  }
}
