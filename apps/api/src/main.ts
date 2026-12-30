import 'reflect-metadata';
import { configureDatabase } from '@commerce/db';
import { Logger } from '@nestjs/common';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { S3MediaStorage } from './media/storage.s3.js';
import { SmtpPlatformMailer } from './platform-email/mailer.js';

const config = loadConfig();
configureDatabase({
  appUrl: config.databaseUrlApp,
  ...(config.databaseUrlPlatform !== undefined && { platformUrl: config.databaseUrlPlatform }),
  applicationName: 'api',
});
const app = await createApp(config);
await app.listen(config.port, config.host);
if (config.mediaS3 !== undefined) {
  // A wrong key or bucket shows in the log at once instead of on the first upload.
  const log = new Logger('media-storage');
  new S3MediaStorage(config.mediaS3).check().then(
    () => {
      log.log('The media object store answers.');
    },
    (error: unknown) => {
      log.error(`The media object store does not answer: ${String(error)}`);
    },
  );
}
const mail = new Logger('platform-email');
if (config.platformEmail !== undefined) {
  new SmtpPlatformMailer(config.platformEmail).check().then(
    () => {
      mail.log('The mail server answers.');
    },
    (error: unknown) => {
      mail.error(`The mail server does not answer: ${String(error)}`);
    },
  );
} else {
  mail.warn('PLATFORM_SMTP_URL is not set: account emails and invitations are not sent.');
}
