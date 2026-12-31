import type { EmailTemplateKey } from '@commerce/auth';
import { defineMessage, type MessageDescriptor } from '@commerce/messages';
import { exportReadyBody, exportReadySubject } from '../audit-log/messages.js';
import { maintenanceEndingEmail } from '../environments/email-messages.js';
import * as account from '../identity/email-messages.js';
import * as members from '../members/email-messages.js';
import { staffAlertDigestEmail, staffAlertEmail } from '../staff-notifications/messages.js';

// The platform emails (F01 §12.13, F02 §8.5, F25 §8.6.2): the texts of each template, owned by its
// module, and its buttons. A link is only ever a button, so no text a person wrote (a name, the
// note of an invitation) becomes one.

const action = {
  verify: defineMessage({
    key: 'emails_staff.action.verify_email',
    source: 'Confirm email address',
    description: 'Button of an email that confirms the address of a new account.',
    ui_element: 'button',
    max_length: 40,
  }),
  signIn: defineMessage({
    key: 'emails_staff.action.sign_in',
    source: 'Sign in',
    description: 'Button of an email that opens the sign-in page or signs in at once.',
    ui_element: 'button',
    max_length: 40,
  }),
  newPassword: defineMessage({
    key: 'emails_staff.action.new_password',
    source: 'Choose a new password',
    description: 'Button of an email that opens the page to set a new password.',
    ui_element: 'button',
    max_length: 40,
  }),
  unlock: defineMessage({
    key: 'emails_staff.action.unlock',
    source: 'Unlock account',
    description: 'Button of an email that unlocks an account after failed sign-ins.',
    ui_element: 'button',
    max_length: 40,
  }),
  notMe: defineMessage({
    key: 'emails_staff.action.not_me',
    source: 'This was not me',
    description: 'Button of an email that locks the account because someone else used it.',
    ui_element: 'button',
    max_length: 40,
  }),
  confirmNewEmail: defineMessage({
    key: 'emails_staff.action.confirm_new_email',
    source: 'Confirm new address',
    description: 'Button of an email that confirms the new address of an account.',
    ui_element: 'button',
    max_length: 40,
  }),
  undoChange: defineMessage({
    key: 'emails_staff.action.undo_change',
    source: 'Undo the change',
    description: 'Button of an email that brings the old address of an account back.',
    ui_element: 'button',
    max_length: 40,
  }),
  security: defineMessage({
    key: 'emails_staff.action.security',
    source: 'Open security settings',
    description: 'Button of an email that opens the security page of the account.',
    ui_element: 'button',
    max_length: 40,
  }),
  acceptInvitation: defineMessage({
    key: 'emails_staff.action.accept_invitation',
    source: 'Accept invitation',
    description: 'Button of an invitation email.',
    ui_element: 'button',
    max_length: 40,
  }),
  members: defineMessage({
    key: 'emails_staff.action.members',
    source: 'Open members',
    description: 'Button of an email that opens the member list of the organization.',
    ui_element: 'button',
    max_length: 40,
  }),
  access: defineMessage({
    key: 'emails_staff.action.access',
    source: 'Open your account',
    description: 'Button of an email that opens the account page of the reader.',
    ui_element: 'button',
    max_length: 40,
  }),
  acceptOwnership: defineMessage({
    key: 'emails_staff.action.accept_ownership',
    source: 'Accept ownership',
    description: 'Button of an email that accepts the ownership of an organization.',
    ui_element: 'button',
    max_length: 40,
  }),
  download: defineMessage({
    key: 'emails_staff.action.download',
    source: 'Download',
    description: 'Button of an email that downloads a finished export.',
    ui_element: 'button',
    max_length: 40,
  }),
  open: defineMessage({
    key: 'emails_staff.action.open_dashboard',
    source: 'Open in the dashboard',
    description: 'Button of a notification email that opens what it is about.',
    ui_element: 'button',
    max_length: 40,
  }),
};

/** Stands for a detail nobody knows: the place or the device of a sign-in. */
export const unknownDetail = defineMessage({
  key: 'emails_staff.detail.unknown',
  source: 'unknown',
  description: 'In an email about a sign-in, instead of a place or device that is not known.',
  ui_element: 'other',
});

export type EmailTemplate = {
  subject: MessageDescriptor;
  body: MessageDescriptor;
  /** The label of each button and the parameter that carries its address. The first is the main one. */
  actions?: readonly (readonly [label: MessageDescriptor, param: string])[];
};

export const EMAIL_TEMPLATES: Record<EmailTemplateKey, EmailTemplate> = {
  email_verification: {
    ...account.emailVerificationEmail,
    actions: [[action.verify, 'verify_url']],
  },
  signup_existing_account: {
    ...account.signupExistingAccountEmail,
    actions: [
      [action.signIn, 'sign_in_url'],
      [action.newPassword, 'reset_password_url'],
    ],
  },
  account_locked: {
    ...account.accountLockedEmail,
    actions: [
      [action.unlock, 'unlock_url'],
      [action.newPassword, 'reset_password_url'],
    ],
  },
  password_breached: {
    ...account.passwordBreachedEmail,
    actions: [[action.signIn, 'sign_in_url']],
  },
  password_reset: {
    ...account.passwordResetEmail,
    actions: [[action.newPassword, 'reset_url']],
  },
  password_changed: {
    ...account.passwordChangedEmail,
    actions: [[action.notMe, 'report_not_me_url']],
  },
  magic_link: { ...account.magicLinkEmail, actions: [[action.signIn, 'sign_in_url']] },
  email_change_confirm: {
    ...account.emailChangeConfirmEmail,
    actions: [[action.confirmNewEmail, 'confirm_url']],
  },
  email_change_notice: {
    ...account.emailChangeNoticeEmail,
    actions: [[action.undoChange, 'revert_url']],
  },
  mfa_factor_added: {
    ...account.mfaFactorAddedEmail,
    actions: [[action.security, 'security_url']],
  },
  mfa_factor_removed: {
    ...account.mfaFactorRemovedEmail,
    actions: [[action.security, 'security_url']],
  },
  recovery_code_used: {
    ...account.recoveryCodeUsedEmail,
    actions: [[action.security, 'security_url']],
  },
  new_device_sign_in: {
    ...account.newDeviceSignInEmail,
    actions: [[action.notMe, 'not_me_url']],
  },
  suspicious_sign_in_code: account.suspiciousSignInCodeEmail,
  email_otp_step_up: account.emailOtpStepUpEmail,
  sessions_revoked_everywhere: account.sessionsRevokedEverywhereEmail,
  member_invitation: {
    ...members.invitationEmail,
    actions: [[action.acceptInvitation, 'accept_url']],
  },
  invitation_accepted: {
    ...members.invitationAcceptedEmail,
    actions: [[action.members, 'members_url']],
  },
  member_access_changed: {
    ...members.accessChangedEmail,
    actions: [[action.access, 'access_url']],
  },
  member_access_expiring: members.accessExpiringEmail,
  member_access_expired: members.accessExpiredEmail,
  ownership_transfer_requested: {
    ...members.ownershipRequestedEmail,
    actions: [[action.acceptOwnership, 'accept_url']],
  },
  ownership_transferred: members.ownershipTransferredEmail,
  member_mfa_reset: members.mfaResetEmail,
  organization_mfa_required: {
    ...members.mfaRequiredEmail,
    actions: [[action.security, 'security_url']],
  },
  audit_export_ready: {
    subject: exportReadySubject,
    body: exportReadyBody,
    actions: [[action.download, 'download_url']],
  },
  maintenance_ending: { ...maintenanceEndingEmail, actions: [[action.open, 'open_url']] },
  staff_alert: { ...staffAlertEmail, actions: [[action.open, 'open_url']] },
  staff_alert_digest: { ...staffAlertDigestEmail, actions: [[action.open, 'open_url']] },
};
