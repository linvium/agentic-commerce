import { defineMessage, type MessageDescriptor } from '@commerce/messages';
import { ApiError } from './errors.js';

// F24 addendum §7.2 error codes as F26 messages (`errors.<CODE>`), plus the HTTP status of each code.

export const ERP_SYNC_ERRORS = {
  ERP_SYNC_NOT_BOUND: {
    status: 403,
    message: defineMessage({
      key: 'errors.ERP_SYNC_NOT_BOUND',
      source: 'This credential is not bound to an ERP connection.',
      description:
        'Message of the ERP sync error code ERP_SYNC_NOT_BOUND, shown to the developer of an ERP integration.',
      ui_element: 'message',
    }),
  },
  ERP_SYNC_CONNECTION_INACTIVE: {
    status: 409,
    message: defineMessage({
      key: 'errors.ERP_SYNC_CONNECTION_INACTIVE',
      source: 'The ERP connection is not active.',
      description:
        'Message of the ERP sync error code ERP_SYNC_CONNECTION_INACTIVE, shown to the developer of an ERP integration.',
      ui_element: 'message',
    }),
  },
  ERP_SYNC_PROFILE_UNKNOWN: {
    status: 500,
    message: defineMessage({
      key: 'errors.ERP_SYNC_PROFILE_UNKNOWN',
      source: 'No ERP profile exists for this connection.',
      description:
        'Message of the ERP sync error code ERP_SYNC_PROFILE_UNKNOWN, shown to the developer of an ERP integration.',
      ui_element: 'message',
    }),
  },
  ERP_SYNC_SETTINGS_INCOMPLETE: {
    status: 422,
    message: defineMessage({
      key: 'errors.ERP_SYNC_SETTINGS_INCOMPLETE',
      source: 'A setting of the ERP connection is missing or does not exist.',
      description:
        'Message of the ERP sync error code ERP_SYNC_SETTINGS_INCOMPLETE, shown to the developer of an ERP integration.',
      ui_element: 'message',
    }),
  },
  ERP_SYNC_DATASET_UNKNOWN: {
    status: 422,
    message: defineMessage({
      key: 'errors.ERP_SYNC_DATASET_UNKNOWN',
      source: 'The ERP profile does not have this dataset.',
      description:
        'Message of the ERP sync error code ERP_SYNC_DATASET_UNKNOWN, shown to the developer of an ERP integration.',
      ui_element: 'message',
    }),
  },
  ERP_SYNC_TOO_MANY_RECORDS: {
    status: 422,
    message: defineMessage({
      key: 'errors.ERP_SYNC_TOO_MANY_RECORDS',
      source: 'The push has too many records.',
      description:
        'Message of the ERP sync error code ERP_SYNC_TOO_MANY_RECORDS, shown to the developer of an ERP integration.',
      ui_element: 'message',
    }),
  },
  UNKNOWN_ORDER: {
    status: 422,
    message: defineMessage({
      key: 'errors.UNKNOWN_ORDER',
      source: 'No order matches this number.',
      description:
        'Message of the ERP sync error code UNKNOWN_ORDER, shown to the developer of an ERP integration.',
      ui_element: 'message',
    }),
  },
  ORDER_ALREADY_ACKNOWLEDGED: {
    status: 409,
    message: defineMessage({
      key: 'errors.ORDER_ALREADY_ACKNOWLEDGED',
      source: 'The order already has another ERP number.',
      description:
        'Message of the ERP sync error code ORDER_ALREADY_ACKNOWLEDGED, shown to the developer of an ERP integration.',
      ui_element: 'message',
    }),
  },
  ORDER_STATE: {
    status: 409,
    message: defineMessage({
      key: 'errors.ORDER_STATE',
      source: 'The order is not in a state that allows this.',
      description:
        'Message of the ERP sync error code ORDER_STATE, shown to the developer of an ERP integration.',
      ui_element: 'message',
    }),
  },
  ORDER_LINE_WITHOUT_SKU: {
    status: 422,
    message: defineMessage({
      key: 'errors.ORDER_LINE_WITHOUT_SKU',
      source: 'A line of the order has no article code.',
      description:
        'Message of the ERP sync error code ORDER_LINE_WITHOUT_SKU, shown to the developer of an ERP integration.',
      ui_element: 'message',
    }),
  },
} as const satisfies Record<string, { status: number; message: MessageDescriptor }>;

export type ErpSyncErrorCode = keyof typeof ERP_SYNC_ERRORS;

/** A domain error of the ERP push sync: its own status and message key. */
export function erpSyncError(
  code: ErpSyncErrorCode,
  field?: string,
  details?: Record<string, unknown>,
): ApiError {
  const entry = ERP_SYNC_ERRORS[code];
  return new ApiError(
    {
      code,
      message: entry.message.source,
      messageKey: entry.message.key,
      ...(field === undefined ? {} : { field }),
      ...(details === undefined ? {} : { details }),
    },
    { status: entry.status },
  );
}
