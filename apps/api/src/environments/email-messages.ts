import { defineMessage } from '@commerce/messages';

/** The email an hour before manual maintenance ends by itself (F02 BR-F02-57). */
export const maintenanceEndingEmail = {
  subject: defineMessage({
    key: 'emails_staff.maintenance_ending.subject',
    source: '{store_name} opens again in an hour',
    description:
      'Subject of the email to the owners of a store whose shop is closed for maintenance and will open by itself soon.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [{ name: 'store_name', type: 'string', example: 'Acme' }],
  }),
  body: defineMessage({
    key: 'emails_staff.maintenance_ending.body',
    source:
      'The shop {store_name} is closed for maintenance. It opens by itself at {ends_at}.\nIf you need more time, save the closing again with a later time.',
    description:
      'Body of the email before maintenance ends by itself, above a button that opens the settings page where the closing can be extended or ended.',
    ui_element: 'email_body',
    placeholders: [
      { name: 'store_name', type: 'string', example: 'Acme' },
      { name: 'ends_at', type: 'string', example: '12 Dec 2026, 14:00 UTC' },
    ],
  }),
};
