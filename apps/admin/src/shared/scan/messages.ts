import { defineMessage } from '../i18n';

export const scanMessages = {
  open: defineMessage({ key: 'ui.scan.open', source: 'Scan with the camera' }),
  title: defineMessage({ key: 'ui.scan.title', source: 'Scan a barcode' }),
  hint: defineMessage({
    key: 'ui.scan.hint',
    source: 'Hold the barcode inside the frame. It is read by itself.',
  }),
  read: defineMessage({
    key: 'ui.scan.read',
    source: 'Read: {code}',
    description: 'The barcode that was just read, while the camera stays open for the next one',
  }),
  done: defineMessage({ key: 'ui.scan.done', source: 'Done' }),
  denied: defineMessage({
    key: 'ui.scan.denied',
    source:
      'The browser has no permission to use the camera. Allow it in the browser and try again.',
  }),
  failed: defineMessage({
    key: 'ui.scan.failed',
    source: 'The camera could not be started. Type the code instead.',
  }),
} as const;
