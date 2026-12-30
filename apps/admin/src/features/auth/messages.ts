import { defineMessage } from '../../shared/i18n';

export const authMessages = {
  brand: defineMessage({ key: 'auth.sign_in.brand', source: 'Commerce' }),
  intro: defineMessage({
    key: 'auth.sign_in.intro',
    source: 'Sign in to open your dashboard.',
  }),
  title: defineMessage({ key: 'auth.sign_in.title', source: 'Sign in' }),
  email: defineMessage({ key: 'auth.sign_in.email', source: 'Email' }),
  password: defineMessage({ key: 'auth.sign_in.password', source: 'Password' }),
  remember: defineMessage({ key: 'auth.sign_in.remember', source: 'Keep me signed in' }),
  submit: defineMessage({ key: 'auth.sign_in.submit', source: 'Sign in' }),
  submitting: defineMessage({ key: 'auth.sign_in.submitting', source: 'Signing in…' }),
  required: defineMessage({ key: 'auth.sign_in.required', source: 'Enter a value.' }),
  invalidCredentials: defineMessage({
    key: 'auth.sign_in.invalid_credentials',
    source: 'The email or password is not correct.',
  }),
  rateLimited: defineMessage({
    key: 'auth.sign_in.rate_limited',
    source: 'Too many attempts. Try again in a few minutes.',
  }),
  failed: defineMessage({
    key: 'auth.sign_in.failed',
    source: 'Sign-in failed. Try again.',
  }),
  requestId: defineMessage({ key: 'auth.sign_in.request_id', source: 'Request ID: {id}' }),
  forgot: defineMessage({ key: 'auth.sign_in.forgot', source: 'Forgot password?' }),
  passkey: defineMessage({ key: 'auth.sign_in.passkey', source: 'Sign in with a passkey' }),
  passkeyFailed: defineMessage({
    key: 'auth.sign_in.passkey_failed',
    source: 'The passkey was not accepted. Try again or use your password.',
  }),
  mfa: {
    title: defineMessage({ key: 'auth.mfa.title', source: 'Two-step verification' }),
    totpHint: defineMessage({
      key: 'auth.mfa.totp_hint',
      source: 'Enter the code from your authenticator app.',
    }),
    codeLabel: defineMessage({ key: 'auth.mfa.code_label', source: 'Verification code' }),
    recoveryHint: defineMessage({
      key: 'auth.mfa.recovery_hint',
      source: 'Enter one of your recovery codes. Each works once.',
    }),
    recoveryLabel: defineMessage({ key: 'auth.mfa.recovery_label', source: 'Recovery code' }),
    webauthnHint: defineMessage({
      key: 'auth.mfa.webauthn_hint',
      source: 'Use your security key or passkey.',
    }),
    webauthnButton: defineMessage({ key: 'auth.mfa.webauthn_button', source: 'Use security key' }),
    smsHint: defineMessage({ key: 'auth.mfa.sms_hint', source: 'We sent a code to {phone}.' }),
    smsSend: defineMessage({ key: 'auth.mfa.sms_send', source: 'Text me a code' }),
    emailHint: defineMessage({
      key: 'auth.mfa.email_hint',
      source: 'This sign-in looks unusual. Enter the code we emailed you.',
    }),
    emailLabel: defineMessage({ key: 'auth.mfa.email_label', source: 'Code from the email' }),
    verify: defineMessage({ key: 'auth.mfa.verify', source: 'Verify' }),
    verifying: defineMessage({ key: 'auth.mfa.verifying', source: 'Verifying…' }),
    another: defineMessage({ key: 'auth.mfa.another', source: 'Try another method' }),
    useRecovery: defineMessage({ key: 'auth.mfa.use_recovery', source: 'Use a recovery code' }),
    invalid: defineMessage({
      key: 'auth.mfa.invalid',
      source: "That code didn't work.",
    }),
    invalidLeft: defineMessage({
      key: 'auth.mfa.invalid_left',
      source: "That code didn't work. {count, plural, one {# attempt} other {# attempts}} left.",
    }),
    expired: defineMessage({
      key: 'auth.mfa.expired',
      source: 'This sign-in attempt expired. Start again.',
    }),
    startAgain: defineMessage({ key: 'auth.mfa.start_again', source: 'Back to sign in' }),
    factorTotp: defineMessage({ key: 'auth.mfa.factor_totp', source: 'Authenticator app: {name}' }),
    factorWebauthn: defineMessage({
      key: 'auth.mfa.factor_webauthn',
      source: 'Security key or passkey: {name}',
    }),
    factorSms: defineMessage({ key: 'auth.mfa.factor_sms', source: 'Text message: {name}' }),
    recoveryLeft: defineMessage({
      key: 'auth.mfa.recovery_left',
      source:
        'You have {count, plural, one {# recovery code} other {# recovery codes}} left. Generate new ones in your account security settings.',
    }),
    continue: defineMessage({ key: 'auth.mfa.continue', source: 'Continue' }),
  },
  changePassword: {
    title: defineMessage({ key: 'auth.change_password.title', source: 'Choose a new password' }),
    intro: defineMessage({
      key: 'auth.change_password.intro',
      source: 'Your password appeared in a data breach. Choose a new one before you continue.',
    }),
    current: defineMessage({ key: 'auth.change_password.current', source: 'Current password' }),
    next: defineMessage({ key: 'auth.change_password.new', source: 'New password' }),
    confirm: defineMessage({ key: 'auth.change_password.confirm', source: 'Confirm new password' }),
    tooShort: defineMessage({
      key: 'auth.change_password.too_short',
      source: 'Use at least 12 characters.',
    }),
    mismatch: defineMessage({
      key: 'auth.change_password.mismatch',
      source: "Passwords don't match.",
    }),
    submit: defineMessage({ key: 'auth.change_password.submit', source: 'Change password' }),
    failed: defineMessage({
      key: 'auth.change_password.failed',
      source: 'The password was not accepted. Choose a different one.',
    }),
  },
  recovery: {
    backToSignIn: defineMessage({
      key: 'auth.recovery.back_to_sign_in',
      source: 'Back to sign in',
    }),
    forgotTitle: defineMessage({
      key: 'auth.recovery.forgot_title',
      source: 'Reset your password',
    }),
    forgotIntro: defineMessage({
      key: 'auth.recovery.forgot_intro',
      source: 'Enter your email and we will send you a link to choose a new password.',
    }),
    forgotSubmit: defineMessage({ key: 'auth.recovery.forgot_submit', source: 'Send reset link' }),
    forgotSent: defineMessage({
      key: 'auth.recovery.forgot_sent',
      source: 'If an account exists for {email}, we sent a reset link.',
    }),
    resetTitle: defineMessage({
      key: 'auth.recovery.reset_title',
      source: 'Choose a new password',
    }),
    resetSubmit: defineMessage({ key: 'auth.recovery.reset_submit', source: 'Set new password' }),
    resetDone: defineMessage({
      key: 'auth.recovery.reset_done',
      source: 'Password updated. Sign in with your new password.',
    }),
    askAgain: defineMessage({ key: 'auth.recovery.ask_again', source: 'Ask for a new link' }),
    verifyTitle: defineMessage({ key: 'auth.recovery.verify_title', source: 'Verify your email' }),
    verifying: defineMessage({ key: 'auth.recovery.verifying', source: 'Verifying…' }),
    verified: defineMessage({ key: 'auth.recovery.verified', source: 'Email verified.' }),
    continue: defineMessage({ key: 'auth.recovery.continue', source: 'Continue' }),
    verifyExpired: defineMessage({
      key: 'auth.recovery.verify_expired',
      source: 'This link has expired or was already used.',
    }),
    resend: defineMessage({ key: 'auth.recovery.resend', source: 'Send a new link' }),
    resent: defineMessage({
      key: 'auth.recovery.resent',
      source: 'If the address needs verifying, we sent a new link.',
    }),
  },
  tryAgain: defineMessage({ key: 'auth.try_again', source: 'That did not work. Try again.' }),
  signUp: {
    link: defineMessage({ key: 'auth.sign_up.link', source: 'Create an account' }),
    title: defineMessage({ key: 'auth.sign_up.title', source: 'Create your account' }),
    intro: defineMessage({
      key: 'auth.sign_up.intro',
      source: 'One account for all your organizations.',
    }),
    invited: defineMessage({
      key: 'auth.sign_up.invited',
      source: '{inviter} invited you. Create an account to join {organization}.',
    }),
    invitedAnonymous: defineMessage({
      key: 'auth.sign_up.invited_anonymous',
      source: 'Create an account to join {organization}.',
    }),
    name: defineMessage({ key: 'auth.sign_up.name', source: 'Full name' }),
    nameRequired: defineMessage({ key: 'auth.sign_up.name_required', source: 'Enter your name.' }),
    email: defineMessage({ key: 'auth.sign_up.email', source: 'Work email' }),
    emailInvalid: defineMessage({
      key: 'auth.sign_up.email_invalid',
      source: 'Enter a valid email address.',
    }),
    passwordHint: defineMessage({
      key: 'auth.sign_up.password_hint',
      source: 'At least 12 characters. A few unrelated words work well.',
    }),
    terms: defineMessage({
      key: 'auth.sign_up.terms',
      source: 'I agree to the Terms of Service and the Privacy Policy',
    }),
    termsRequired: defineMessage({
      key: 'auth.sign_up.terms_required',
      source: 'Agree to the terms to continue.',
    }),
    updates: defineMessage({ key: 'auth.sign_up.updates', source: 'Send me product updates' }),
    submit: defineMessage({ key: 'auth.sign_up.submit', source: 'Create account' }),
    submitting: defineMessage({ key: 'auth.sign_up.submitting', source: 'Creating account…' }),
    haveAccount: defineMessage({
      key: 'auth.sign_up.have_account',
      source: 'I already have an account',
    }),
    breached: defineMessage({
      key: 'auth.sign_up.breached',
      source: 'This password has appeared in a data breach. Choose a different one.',
    }),
    tooWeak: defineMessage({
      key: 'auth.sign_up.too_weak',
      source: 'This password is too easy to guess. Choose a longer or less common one.',
    }),
    invitationEnded: defineMessage({
      key: 'auth.sign_up.invitation_ended',
      source: 'This invitation is no longer valid. Ask for a new one.',
    }),
    inboxTitle: defineMessage({ key: 'auth.sign_up.inbox_title', source: 'Check your inbox' }),
    inbox: defineMessage({
      key: 'auth.sign_up.inbox',
      source: 'We sent a link to {email}. Open it to finish creating your account.',
    }),
    resend: defineMessage({ key: 'auth.sign_up.resend', source: 'Send the email again' }),
    resendIn: defineMessage({ key: 'auth.sign_up.resend_in', source: 'Send again in {seconds} s' }),
    changeEmail: defineMessage({
      key: 'auth.sign_up.change_email',
      source: 'Use a different email',
    }),
  },
  linkExpired: defineMessage({
    key: 'auth.link_expired',
    source: 'This link has expired or was already used.',
  }),
  links: {
    unlock: {
      title: defineMessage({ key: 'auth.links.unlock_title', source: 'Unlock your account' }),
      intro: defineMessage({
        key: 'auth.links.unlock_intro',
        source: 'Your account was locked after too many failed sign-ins.',
      }),
      submit: defineMessage({ key: 'auth.links.unlock_submit', source: 'Unlock account' }),
      done: defineMessage({
        key: 'auth.links.unlock_done',
        source: 'Your account is unlocked. You can sign in again.',
      }),
    },
    notMe: {
      title: defineMessage({ key: 'auth.links.not_me_title', source: "This wasn't you?" }),
      intro: defineMessage({
        key: 'auth.links.not_me_intro',
        source:
          'We will sign out every device and lock the account until you choose a new password. The link for it comes by email.',
      }),
      submit: defineMessage({ key: 'auth.links.not_me_submit', source: 'Secure my account' }),
      done: defineMessage({
        key: 'auth.links.not_me_done',
        source:
          'Your account is locked and every device is signed out. We emailed you a link to choose a new password.',
      }),
    },
    confirmEmail: {
      title: defineMessage({
        key: 'auth.links.confirm_email_title',
        source: 'Confirm your new email',
      }),
      intro: defineMessage({
        key: 'auth.links.confirm_email_intro',
        source: 'From now on you will sign in with this address.',
      }),
      submit: defineMessage({ key: 'auth.links.confirm_email_submit', source: 'Confirm email' }),
      done: defineMessage({
        key: 'auth.links.confirm_email_done',
        source: 'Your email is changed. Sign in with the new address.',
      }),
    },
    revertEmail: {
      title: defineMessage({
        key: 'auth.links.revert_email_title',
        source: 'Undo the email change',
      }),
      intro: defineMessage({
        key: 'auth.links.revert_email_intro',
        source:
          'We will restore your old address and sign out every device. Then you choose a new password.',
      }),
      submit: defineMessage({ key: 'auth.links.revert_email_submit', source: 'Restore my email' }),
      done: defineMessage({
        key: 'auth.links.revert_email_done',
        source: 'Your old address is restored. We emailed you a link to choose a new password.',
      }),
    },
  },
} as const;
