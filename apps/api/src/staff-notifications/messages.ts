import { defineMessage, type MessageDescriptor } from '@commerce/messages';

// The texts of the staff notifications (F25 §8.6.1 rendering) in the recipient's dashboard
// language. `count` is how many things one notification stands for (§8.6.3).

export type AlertText = { title: MessageDescriptor; body?: MessageDescriptor };

export const ALERT_TEXTS = {
  'order.new': {
    title: defineMessage({
      key: 'notifications.order_new.title',
      source: 'New order #{number}',
      description: 'Staff notification. An order was placed.',
      ui_element: 'message',
      placeholders: [{ name: 'number', type: 'string', example: '1042' }],
    }),
    body: defineMessage({
      key: 'notifications.order_new.body',
      source: '{total} · {channel}',
      description: 'Staff notification. The total of the order and its sales channel.',
      ui_element: 'message',
      placeholders: [
        { name: 'total', type: 'string', example: '129,90 KM' },
        { name: 'channel', type: 'string', example: 'Web' },
      ],
    }),
  },
  'order.high_value': {
    title: defineMessage({
      key: 'notifications.order_high_value.title',
      source: 'Large order #{number}',
      description: 'Staff notification. An order much larger than usual was placed.',
      ui_element: 'message',
      placeholders: [{ name: 'number', type: 'string', example: '1042' }],
    }),
    body: defineMessage({
      key: 'notifications.order_high_value.body',
      source: '{total} · {channel}',
      description: 'Staff notification. The total of the order and its sales channel.',
      ui_element: 'message',
      placeholders: [
        { name: 'total', type: 'string', example: '129,90 KM' },
        { name: 'channel', type: 'string', example: 'Web' },
      ],
    }),
  },
  'order.payment_failed': {
    title: defineMessage({
      key: 'notifications.order_payment_failed.title',
      source: 'Payment failed for order #{number}',
      description: 'Staff notification. The payment of an order was refused.',
      ui_element: 'message',
      placeholders: [{ name: 'number', type: 'string', example: '1042' }],
    }),
    body: defineMessage({
      key: 'notifications.order_payment_failed.body',
      source: '{total}',
      description: 'Staff notification. The amount that was not paid.',
      ui_element: 'message',
      placeholders: [{ name: 'total', type: 'string', example: '129,90 KM' }],
    }),
  },
  'order.awaiting_fulfillment_overdue': {
    title: defineMessage({
      key: 'notifications.order_overdue.title',
      source: 'Order #{number} is still waiting to be packed',
      description: 'Staff notification. Nobody has packed an order for a long time.',
      ui_element: 'message',
      placeholders: [{ name: 'number', type: 'string', example: '1042' }],
    }),
    body: defineMessage({
      key: 'notifications.order_overdue.body',
      source: 'Waiting for {hours, plural, one {# hour} other {# hours}}',
      description: 'Staff notification. How long the order has been waiting.',
      ui_element: 'message',
      placeholders: [{ name: 'hours', type: 'integer', example: 50 }],
    }),
  },
  'order.cancelled_by_customer': {
    title: defineMessage({
      key: 'notifications.order_cancelled.title',
      source: 'The customer cancelled order #{number}',
      description: 'Staff notification. The customer cancelled their own order.',
      ui_element: 'message',
      placeholders: [{ name: 'number', type: 'string', example: '1042' }],
    }),
    body: defineMessage({
      key: 'notifications.order_cancelled.body',
      source: '{total} · {channel}',
      description: 'Staff notification. The total of the order and its sales channel.',
      ui_element: 'message',
      placeholders: [
        { name: 'total', type: 'string', example: '129,90 KM' },
        { name: 'channel', type: 'string', example: 'Web' },
      ],
    }),
  },
  'order.return_requested': {
    title: defineMessage({
      key: 'notifications.return_requested.title',
      source: 'Return {number} was requested',
      description:
        'Staff notification. A customer wants to send goods back; {number} is the return.',
      ui_element: 'message',
      placeholders: [{ name: 'number', type: 'string', example: 'R-1001' }],
    }),
    body: defineMessage({
      key: 'notifications.return_requested.body',
      source: 'For order #{order}',
      description: 'Staff notification. The order the return belongs to.',
      ui_element: 'message',
      placeholders: [{ name: 'order', type: 'string', example: '1042' }],
    }),
  },
  'payment.dispute_opened': {
    title: defineMessage({
      key: 'notifications.dispute_opened.title',
      source: 'A customer disputes a payment of {total}',
      description:
        'Staff notification. The bank of a customer asks for a payment back (chargeback).',
      ui_element: 'message',
      placeholders: [{ name: 'total', type: 'string', example: '129,90 KM' }],
    }),
    body: defineMessage({
      key: 'notifications.dispute_opened.body',
      source: 'Order #{number}. Answer the bank before its deadline.',
      description: 'Staff notification. The order of the disputed payment and what to do.',
      ui_element: 'message',
      placeholders: [{ name: 'number', type: 'string', example: '1042' }],
    }),
  },
  'checkout.payment_stuck': {
    title: defineMessage({
      key: 'notifications.payment_stuck.title',
      source: 'A paid purchase did not become an order',
      description: 'Staff notification. The money was taken, but no order was made.',
      ui_element: 'message',
    }),
    body: defineMessage({
      key: 'notifications.payment_stuck.body',
      source: 'Checkout {checkout}, reason: {code}',
      description: 'Staff notification. Which checkout it was and the technical reason.',
      ui_element: 'message',
      placeholders: [
        { name: 'checkout', type: 'string', example: 'chk_1' },
        { name: 'code', type: 'string', example: 'STOCK_INSUFFICIENT' },
      ],
    }),
  },
  'stock.low': {
    title: defineMessage({
      key: 'notifications.stock_low.title',
      source: '{count, plural, one {Low stock: {name}} other {# items are low on stock}}',
      description: 'Staff notification. Items are at or under their reorder point.',
      ui_element: 'message',
      placeholders: [
        { name: 'count', type: 'integer', example: 3 },
        { name: 'name', type: 'string', example: 'Whey 1 kg' },
      ],
    }),
    body: defineMessage({
      key: 'notifications.stock_low.body',
      source:
        '{count, plural, one {{left} left, reorder at {point}} other {The latest: {name}, {left} left}}',
      description:
        'Staff notification. How many pieces are left; for several items, of the latest one.',
      ui_element: 'message',
      placeholders: [
        { name: 'count', type: 'integer', example: 3 },
        { name: 'left', type: 'string', example: '2' },
        { name: 'point', type: 'string', example: '5' },
        { name: 'name', type: 'string', example: 'Whey 1 kg' },
      ],
    }),
  },
  'variant.out_of_stock': {
    title: defineMessage({
      key: 'notifications.out_of_stock.title',
      source: '{count, plural, one {Sold out: {name}} other {# items are sold out}}',
      description: 'Staff notification. Items can no longer be bought.',
      ui_element: 'message',
      placeholders: [
        { name: 'count', type: 'integer', example: 3 },
        { name: 'name', type: 'string', example: 'Whey 1 kg' },
      ],
    }),
  },
  'review.submitted': {
    title: defineMessage({
      key: 'notifications.review_submitted.title',
      source: '{count, plural, one {New review: {rating} of 5} other {# new reviews}}',
      description: 'Staff notification. Customers wrote reviews; {rating} is the number of stars.',
      ui_element: 'message',
      placeholders: [
        { name: 'count', type: 'integer', example: 3 },
        { name: 'rating', type: 'string', example: '2' },
      ],
    }),
  },
  'customer.gdpr_request': {
    title: defineMessage({
      key: 'notifications.gdpr_request.title',
      source: 'A customer asked for a copy of their data',
      description: 'Staff notification. A customer asked for an export of their personal data.',
      ui_element: 'message',
    }),
  },
  'gift_card.large_issue': {
    title: defineMessage({
      key: 'notifications.gift_card_issued.title',
      source: 'A gift card of {total} was issued',
      description: 'Staff notification. A gift card of a large amount was issued.',
      ui_element: 'message',
      placeholders: [{ name: 'total', type: 'string', example: '129,90 KM' }],
    }),
  },
  'price_rule.run_finished': {
    title: defineMessage({
      key: 'notifications.price_rule_finished.title',
      source: 'Automatic prices were updated',
      description: 'Staff notification. A run of the pricing rules has finished.',
      ui_element: 'message',
    }),
  },
  'price_rule.failed': {
    title: defineMessage({
      key: 'notifications.price_rule_failed.title',
      source: 'Automatic prices could not be updated',
      description: 'Staff notification. A run of the pricing rules has failed.',
      ui_element: 'message',
    }),
  },
  'webhook.endpoint_failing': {
    title: defineMessage({
      key: 'notifications.webhook_failing.title',
      source: 'The connection "{name}" was switched off',
      description:
        'Staff notification. Deliveries to an external system were stopped; {name} is its address or name.',
      ui_element: 'message',
      placeholders: [{ name: 'name', type: 'string', example: 'ERP' }],
    }),
    body: defineMessage({
      key: 'notifications.webhook_failing.body',
      source: 'It stopped answering, so it no longer receives changes from the store.',
      description: 'Staff notification. Why the connection was switched off and what that means.',
      ui_element: 'message',
    }),
  },
  'integration.unhealthy': {
    title: defineMessage({
      key: 'notifications.integration_unhealthy.title',
      source: 'An integration stopped working: {name}',
      description: 'Staff notification. A connected service no longer works.',
      ui_element: 'message',
      placeholders: [{ name: 'name', type: 'string', example: 'Google Analytics' }],
    }),
    body: defineMessage({
      key: 'notifications.integration_unhealthy.body',
      source: '{message}',
      description: 'Staff notification. What the connected service reported.',
      ui_element: 'message',
      placeholders: [{ name: 'message', type: 'string', example: 'The access token has expired' }],
    }),
  },
  'automation.error': {
    title: defineMessage({
      key: 'notifications.automation_error.title',
      source:
        '{count, plural, one {A step of an automation failed} other {# steps of an automation failed}}',
      description: 'Staff notification. Steps of a marketing automation failed.',
      ui_element: 'message',
      placeholders: [{ name: 'count', type: 'integer', example: 3 }],
    }),
  },
  'messaging.deliverability': {
    title: defineMessage({
      key: 'notifications.sender_unverified.title',
      source: 'Emails from {name} may not arrive',
      description: 'Staff notification. The sender address {name} lost its verification.',
      ui_element: 'message',
      placeholders: [{ name: 'name', type: 'string', example: 'shop@example.com' }],
    }),
    body: defineMessage({
      key: 'notifications.sender_unverified.body',
      source: 'The domain records changed and need to be fixed.',
      description: 'Staff notification. Why emails may not arrive.',
      ui_element: 'message',
    }),
  },
  test: {
    title: defineMessage({
      key: 'notifications.test.title',
      source: 'Test notification',
      description: 'Staff notification. The test a member sends to themselves.',
      ui_element: 'message',
    }),
    body: defineMessage({
      key: 'notifications.test.body',
      source: 'This is how notifications will reach you.',
      description: 'Staff notification. The text of the test notification.',
      ui_element: 'message',
    }),
  },
} satisfies Record<string, AlertText>;
export type AlertTextKey = keyof typeof ALERT_TEXTS;

// The platform mailer renders `emails_staff.<template>.subject` and `.body` (F01 §12.13).
export const staffAlertEmail = {
  subject: defineMessage({
    key: 'emails_staff.staff_alert.subject',
    source: '{title}',
    description: 'Subject of a staff alert email: the title of the notification.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [{ name: 'title', type: 'string', example: 'New order #1042' }],
  }),
  body: defineMessage({
    key: 'emails_staff.staff_alert.body',
    source: '{title}. {body} Open in the dashboard: {open_url}',
    description:
      'Body of a staff alert email. {title} and {body} are the notification, {open_url} opens what it is about.',
    ui_element: 'email_body',
    placeholders: [
      { name: 'title', type: 'string', example: 'New order #1042' },
      { name: 'body', type: 'string', example: '129,90 KM · Web' },
      {
        name: 'open_url',
        type: 'string',
        example: 'https://dashboard.example.test/acme/shop/production/orders',
      },
    ],
  }),
};
export const staffAlertDigestEmail = {
  subject: defineMessage({
    key: 'emails_staff.staff_alert_digest.subject',
    source: '{store_name}: your notifications ({count})',
    description: 'Subject of the summary email with several staff alerts.',
    ui_element: 'email_subject',
    max_length: 78,
    placeholders: [
      { name: 'store_name', type: 'string', example: 'Acme Sport' },
      { name: 'count', type: 'string', example: '12' },
    ],
  }),
  body: defineMessage({
    key: 'emails_staff.staff_alert_digest.body',
    source: '{items} Open in the dashboard: {open_url}',
    description: 'Body of the summary email. {items} is one line per notification.',
    ui_element: 'email_body',
    placeholders: [
      { name: 'items', type: 'string', example: 'New order #1042, New order #1043' },
      {
        name: 'open_url',
        type: 'string',
        example: 'https://dashboard.example.test/acme/shop/production',
      },
    ],
  }),
};
