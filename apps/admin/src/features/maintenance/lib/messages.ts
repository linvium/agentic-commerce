import { defineMessage } from '../../../shared/i18n';

const m = (key: string, source: string) =>
  defineMessage({ key: `settings.maintenance.${key}`, source });

export const maintenanceMessages = {
  title: m('title', 'Close the shop'),
  readOnly: m('read_only', 'You can see this page, but you are not allowed to close this shop.'),
  status: {
    title: m('status.title', 'Shop'),
    help: m(
      'status.help',
      'Close it while you count stock, change prices or move. Nothing is lost.',
    ),
    open: m('status.open', 'Open'),
    closed: m('status.closed', 'Closed'),
    openText: m('status.open_text', 'Customers can browse and buy.'),
    since: m('status.since', 'Closed since {time}.'),
    autoEnd: m(
      'status.auto_end',
      'It opens by itself at {time}, so that it never stays closed by mistake. Save this page again to keep it closed longer.',
    ),
  },
  notice: {
    title: m('notice.title', 'What customers see'),
    help: m('notice.help', 'Both are shown instead of the shop and the checkout.'),
    message: m('notice.message', 'Message'),
    messageHelp: m(
      'notice.message_help',
      'Shown exactly as you write it, in every language. Leave it empty to show the text your shop has for this.',
    ),
    messageLength: m('notice.message_length', '{length} of {max} characters'),
    end: m('notice.end', 'Expected to open'),
    endHelp: m(
      'notice.end_help',
      'Up to {days} days ahead. Customers see it as the expected time. Open the shop yourself when you are ready.',
    ),
    past: m('notice.past', 'Choose a time that has not passed yet.'),
    tooFar: m('notice.too_far', 'Choose a time at most {days} days ahead.'),
  },
  effects: {
    title: m('effects.title', 'While the shop is closed'),
    customers: m('effects.customers', 'Customers cannot browse, sign in, order or pay.'),
    staff: m(
      'effects.staff',
      'Staff who are not allowed to open the shop again cannot use the dashboard.',
    ),
    systems: m(
      'effects.systems',
      'Systems connected with a key, such as your ERP, and AI assistants get no data and cannot change any.',
    ),
    waits: m(
      'effects.waits',
      'Automations, one-time emails, webhooks and the start and end of discounts wait, and go on when the shop opens.',
    ),
    paid: m('effects.paid', 'Payments that have already started are still completed.'),
  },
  actions: {
    close: m('actions.close', 'Close the shop'),
    open: m('actions.open', 'Open the shop'),
    save: m('actions.save', 'Save and keep closed'),
    confirmTitle: m('actions.confirm_title', 'Close {store}?'),
    confirmBody: m(
      'actions.confirm_body',
      'Customers cannot browse, order or pay until you open it again. Staff who may not open it and connected systems, such as your ERP, are locked out too.',
    ),
    closed: m('actions.closed', 'The shop is closed'),
    opened: m('actions.opened', 'The shop is open'),
    saved: m('actions.saved', 'Saved'),
  },
  banner: {
    text: m('banner.text', 'The shop is closed for customers.'),
    textUntil: m(
      'banner.text_until',
      'The shop is closed for customers. Expected to open: {time}.',
    ),
    link: m('banner.link', 'Change or open'),
  },
} as const;
