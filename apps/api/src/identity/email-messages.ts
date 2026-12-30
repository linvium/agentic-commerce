import { defineMessage } from '@commerce/messages';

// The text of the account emails (F01 §12.13). The mailer renders `emails_staff.<template>.subject`
// and `.body` in the recipient's language with the params the code passes (`EmailMessage.params`).
// Links are never in a text: they are the buttons of `platform-email/templates.ts`.

export const mfaFactorAddedEmail = {
  subject: defineMessage({
    key: 'emails_staff.mfa_factor_added.subject',
    source: 'A new sign-in method was added to your account',
    description:
      'Subject of the email that tells a user a second sign-in factor was added to their account.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.mfa_factor_added.body',
    source:
      '{factor_name} ({factor_type, select, totp {authenticator app} webauthn {passkey or security key} sms {text message} other {other}}) was added as a second step for signing in. If this was not you, secure your account now.',
    description:
      'Body of the email after a second factor was added. {factor_name} is the name the user gave it, {factor_type} its kind.',
    ui_element: 'email_body',
    placeholders: [
      { name: 'factor_name', type: 'string', example: 'Work phone' },
      { name: 'factor_type', type: 'select', example: 'totp' },
    ],
  }),
};

export const mfaFactorRemovedEmail = {
  subject: defineMessage({
    key: 'emails_staff.mfa_factor_removed.subject',
    source: 'A sign-in method was removed from your account',
    description:
      'Subject of the email that tells a user a second sign-in factor was removed from their account.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.mfa_factor_removed.body',
    source:
      '{factor_name} ({factor_type, select, totp {authenticator app} webauthn {passkey or security key} sms {text message} other {other}}) was removed from your account and your other sessions were signed out. If this was not you, secure your account now.',
    description:
      'Body of the email after a second factor was removed. {factor_name} is its name, {factor_type} its kind.',
    ui_element: 'email_body',
    placeholders: [
      { name: 'factor_name', type: 'string', example: 'Work phone' },
      { name: 'factor_type', type: 'select', example: 'totp' },
    ],
  }),
};

export const recoveryCodeUsedEmail = {
  subject: defineMessage({
    key: 'emails_staff.recovery_code_used.subject',
    source: 'A recovery code was used on your account',
    description: 'Subject of the email that tells a user a recovery code was used to sign in.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.recovery_code_used.body',
    source:
      'A recovery code was used to sign in to your account. You have {remaining} recovery codes left. If this was not you, secure your account now.',
    description:
      'Body of the email after a recovery code was used. {remaining} is how many unused codes are left.',
    ui_element: 'email_body',
    placeholders: [{ name: 'remaining', type: 'string', example: '7' }],
  }),
};

export const newDeviceSignInEmail = {
  subject: defineMessage({
    key: 'emails_staff.new_device_sign_in.subject',
    source: 'New sign-in to your account',
    description:
      'Subject of the email that tells a user someone signed in from a device not seen before.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.new_device_sign_in.body',
    source:
      'Your account was signed in to from a new device.\nDevice: {browser}, {os}\nPlace: {location} ({ip_masked})\nTime: {signed_in_at}\nIf this was not you, secure your account now.',
    description:
      'Body of the email about a sign-in from a new device. {browser} and {os} name the device, {location} is the approximate place, {ip_masked} the network with its last part hidden, {signed_in_at} the time. A button locks the account and starts a password reset.',
    ui_element: 'email_body',
    placeholders: [
      { name: 'browser', type: 'string', example: 'Chrome' },
      { name: 'os', type: 'string', example: 'macOS' },
      { name: 'location', type: 'string', example: 'Sarajevo, BA' },
      { name: 'ip_masked', type: 'string', example: '203.0.113.0/24' },
      { name: 'signed_in_at', type: 'string', example: '5 Dec 2026, 10:12' },
    ],
  }),
};

export const suspiciousSignInCodeEmail = {
  subject: defineMessage({
    key: 'emails_staff.suspicious_sign_in_code.subject',
    source: 'Your sign-in code',
    description: 'Subject of the email that carries the code for a sign-in that looked unusual.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.suspicious_sign_in_code.body',
    source:
      'Your sign-in code is {code}. It works for {expires_in_minutes} minutes. If you did not try to sign in, change your password.',
    description:
      'Body of the email with the 6-digit code that confirms a sign-in from an unusual place or device. {code} is the code and {expires_in_minutes} how many minutes it works.',
    ui_element: 'email_body',
    placeholders: [
      { name: 'code', type: 'string', example: '123456' },
      { name: 'expires_in_minutes', type: 'string', example: '10' },
    ],
  }),
};

export const emailOtpStepUpEmail = {
  subject: defineMessage({
    key: 'emails_staff.email_otp_step_up.subject',
    source: 'Your confirmation code',
    description:
      'Subject of the email that carries the code a user needs to confirm a sensitive action.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.email_otp_step_up.body',
    source:
      'Your confirmation code is {code}. It works for {expires_in_minutes} minutes. If you did not ask for it, ignore this email and consider changing your password.',
    description:
      'Body of the email with the 6-digit code that re-confirms a user without a password before a sensitive action. {code} is the code and {expires_in_minutes} how many minutes it works.',
    ui_element: 'email_body',
    placeholders: [
      { name: 'code', type: 'string', example: '123456' },
      { name: 'expires_in_minutes', type: 'string', example: '10' },
    ],
  }),
};

export const sessionsRevokedEverywhereEmail = {
  subject: defineMessage({
    key: 'emails_staff.sessions_revoked_everywhere.subject',
    source: 'You were signed out of your sessions',
    description: 'Subject of the email that tells a user their sessions were ended.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.sessions_revoked_everywhere.body',
    source:
      '{revoked_count} sessions of your account were ended from {user_agent}. If this was not you, reset your password now.',
    description:
      'Body of the email after a user signed out of all sessions. {revoked_count} is how many ended, {user_agent} the browser that asked.',
    ui_element: 'email_body',
    placeholders: [
      { name: 'revoked_count', type: 'string', example: '3' },
      { name: 'user_agent', type: 'string', example: 'Chrome on macOS' },
    ],
  }),
};

export const emailVerificationEmail = {
  subject: defineMessage({
    key: 'emails_staff.email_verification.subject',
    source: 'Confirm your email address',
    description: 'Subject of the email that confirms the address of a new account.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.email_verification.body',
    source:
      'Confirm this address to finish creating your account. The button works for 24 hours. If you did not create an account, ignore this email.',
    description: 'Body of the email after sign-up, above a button that confirms the address.',
    ui_element: 'email_body',
    placeholders: [],
  }),
};

export const signupExistingAccountEmail = {
  subject: defineMessage({
    key: 'emails_staff.signup_existing_account.subject',
    source: 'You already have an account',
    description:
      'Subject of the email to someone who signed up with an address that has an account.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.signup_existing_account.body',
    source:
      'Someone tried to create an account with this address, but it already has one. If it was you, sign in, or choose a new password if you forgot yours. If it was not you, there is nothing to do.',
    description:
      'Body of the email after a sign-up with an address that has an account, above the buttons to sign in and to reset the password.',
    ui_element: 'email_body',
    placeholders: [],
  }),
};

export const passwordResetEmail = {
  subject: defineMessage({
    key: 'emails_staff.password_reset.subject',
    source: 'Choose a new password',
    description: 'Subject of the email with the password reset link.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.password_reset.body',
    source:
      '{mode, select, set {Your account has no password yet. Use the button to set one.} recover {Your account is locked because a sign-in or a change was reported as not yours. Choose a new password to open it again.} other {We got a request to reset the password of your account.}} The button works for 60 minutes. If you did not ask for this, ignore this email.',
    description:
      'Body of the password reset email. {mode} is set (the account has no password), recover (the account was locked after a report) or reset.',
    ui_element: 'email_body',
    placeholders: [{ name: 'mode', type: 'select', example: 'reset' }],
  }),
};

export const passwordChangedEmail = {
  subject: defineMessage({
    key: 'emails_staff.password_changed.subject',
    source: 'Your password was changed',
    description: 'Subject of the email that tells a user their password was changed.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.password_changed.body',
    source:
      'The password of your account was changed.\nTime: {changed_at}\nDevice: {user_agent}\nIf this was not you, lock your account now.',
    description:
      'Body of the email after a password change. {changed_at} is the time, {user_agent} the browser and system. A button locks the account.',
    ui_element: 'email_body',
    placeholders: [
      { name: 'changed_at', type: 'string', example: '5 Dec 2026, 10:12 UTC' },
      { name: 'user_agent', type: 'string', example: 'Chrome 131, macOS 15' },
    ],
  }),
};

export const passwordBreachedEmail = {
  subject: defineMessage({
    key: 'emails_staff.password_breached.subject',
    source: 'Change your password',
    description: 'Subject of the email after a sign-in with a password known from a data breach.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.password_breached.body',
    source:
      'The password you use appeared in a data breach of another website, so others may know it. Sign in and choose a new one.',
    description:
      'Body of the email after a sign-in with a leaked password, above a button that opens the sign-in page.',
    ui_element: 'email_body',
    placeholders: [],
  }),
};

export const accountLockedEmail = {
  subject: defineMessage({
    key: 'emails_staff.account_locked.subject',
    source: 'Your account is locked for a while',
    description: 'Subject of the email after too many failed sign-ins.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.account_locked.body',
    source:
      'There were too many failed sign-ins, so your account is locked for {locked_minutes, plural, one {# minute} other {# minutes}}. If it was you, unlock it now with the button, which works for 24 hours. If it was not you, choose a new password.',
    description:
      'Body of the email after a lockout, above the buttons to unlock the account and to reset the password. {locked_minutes} is how long the lock lasts.',
    ui_element: 'email_body',
    placeholders: [{ name: 'locked_minutes', type: 'plural', example: 15 }],
  }),
};

export const magicLinkEmail = {
  subject: defineMessage({
    key: 'emails_staff.magic_link.subject',
    source: 'Your sign-in link',
    description: 'Subject of the email with a one-time sign-in link.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.magic_link.body',
    source:
      'Use the button to sign in. It works once, for 15 minutes.\nRequested from: {requested_user_agent} ({requested_ip})\nIf you did not ask for it, ignore this email.',
    description:
      'Body of the email with the sign-in link. {requested_user_agent} is the browser and system that asked, {requested_ip} its network with the last part hidden.',
    ui_element: 'email_body',
    placeholders: [
      { name: 'requested_user_agent', type: 'string', example: 'Chrome 131, macOS 15' },
      { name: 'requested_ip', type: 'string', example: '203.0.113.0/24' },
    ],
  }),
};

export const emailChangeConfirmEmail = {
  subject: defineMessage({
    key: 'emails_staff.email_change_confirm.subject',
    source: 'Confirm your new email address',
    description: 'Subject of the email to the new address after an address change was asked for.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.email_change_confirm.body',
    source:
      'Confirm that {new_email} is the new address of your account. The button works for 24 hours. Until then you sign in with the old address.',
    description: 'Body of the email to the new address. {new_email} is that address.',
    ui_element: 'email_body',
    placeholders: [{ name: 'new_email', type: 'string', example: 'anna@example.test' }],
  }),
};

export const emailChangeNoticeEmail = {
  subject: defineMessage({
    key: 'emails_staff.email_change_notice.subject',
    source: 'The email address of your account is changing',
    description: 'Subject of the email to the old address after an address change was asked for.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [],
  }),
  body: defineMessage({
    key: 'emails_staff.email_change_notice.body',
    source:
      'Someone asked to change the address of your account to {new_email}. If this was not you, undo it now. The button works for 7 days, also after the change.',
    description:
      'Body of the email to the old address. {new_email} is the new one. A button undoes the change and locks the account.',
    ui_element: 'email_body',
    placeholders: [{ name: 'new_email', type: 'string', example: 'anna@example.test' }],
  }),
};
