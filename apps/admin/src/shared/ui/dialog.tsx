import * as RadixDialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { useT } from '../i18n';
import { buttonVariants } from './button';
import { cn } from './cn';
import { uiMessages } from './messages';

type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Always centred. Side panels are a `Sheet`. */
  variant?: 'modal' | 'large' | 'wide';
  /** Focus lands here instead of the first focusable element (destructive confirms focus the safe button). */
  children: ReactNode;
  footer?: ReactNode;
  /** At the bottom left of the footer: the destructive action of an edit form (F25 §12.8.1). */
  footerStart?: ReactNode;
};

/** Forms and tables take the whole screen of a phone (F25 §12.20); a question stays a small box. */
const FULL_ON_PHONE =
  'max-md:inset-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-0 max-md:rounded-none max-md:border-0';

const VARIANT_CLASS = {
  modal:
    'left-1/2 top-1/2 w-[28rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-lg',
  large: `left-1/2 top-1/2 w-[48rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-lg ${FULL_ON_PHONE}`,
  /** Tables with controls in their rows (F25 §12.8.2). */
  wide: `left-1/2 top-1/2 w-[65rem] max-w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-lg ${FULL_ON_PHONE}`,
} as const;

type FrameProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  described: boolean;
  className: string;
  children: ReactNode;
};

/**
 * A modal on the Radix primitive: focus trap, Escape, `aria-modal` and labelling come with it (FE-48).
 * It may open over a form (F25 §12.8.2): a submit inside it never reaches that form, focus returns to
 * where it was, and Escape in an element marked `data-keeps-escape` is left to that element.
 */
function DialogFrame({ open, onOpenChange, described, className, children }: FrameProps) {
  const opener = useRef<Element | null>(null);
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="ui-overlay fixed inset-0 z-40 bg-black/40" />
        <RadixDialog.Content
          className={cn(
            'ui-dialog bg-bg border-border fixed z-50 flex flex-col border shadow-xl',
            className,
          )}
          {...(described ? {} : { 'aria-describedby': undefined })}
          onSubmit={(event) => {
            // React events bubble through the portal to a form around the dialog (FE-48b).
            event.stopPropagation();
          }}
          onEscapeKeyDown={(event) => {
            if (event.target instanceof Element && event.target.closest('[data-keeps-escape]')) {
              event.preventDefault();
            }
          }}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => {
            // Without a Radix trigger, focus would be lost to the page body.
            const target = opener.current;
            if (!(target instanceof HTMLElement) || !target.isConnected) return;
            event.preventDefault();
            target.focus({ preventScroll: true });
          }}
        >
          {children}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  variant = 'modal',
  children,
  footer,
  footerStart,
}: DialogProps) {
  const t = useT();
  return (
    <DialogFrame
      open={open}
      onOpenChange={onOpenChange}
      described={description !== undefined}
      className={`max-h-[85vh] gap-3 p-5 ${VARIANT_CLASS[variant]}`}
    >
      <div className="flex items-start justify-between gap-3">
        <RadixDialog.Title className="text-base font-semibold">{title}</RadixDialog.Title>
        <RadixDialog.Close className="text-muted-fg hover:bg-subtle rounded px-1.5 text-sm">
          {t(uiMessages.close)}
        </RadixDialog.Close>
      </div>
      {description === undefined ? null : (
        <RadixDialog.Description className="text-muted-fg text-sm">
          {description}
        </RadixDialog.Description>
      )}
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
      {footer === undefined && footerStart === undefined ? null : (
        <div className="border-border -mx-5 -mb-5 flex items-center gap-2 border-t px-5 py-3">
          {footerStart}
          <span className="ml-auto flex items-center gap-2">{footer}</span>
        </div>
      )}
    </DialogFrame>
  );
}

type PageDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Starts with `PageDialogHeader`; then the toolbar, the content and the footer, edge to edge. */
  children: ReactNode;
};

/**
 * A page over the page (design README §4b), for browsing and choosing: most of the window, always
 * the same size, laid out like any page. Its children mount when it opens and stay until it is gone.
 */
export function PageDialog({ open, onOpenChange, children }: PageDialogProps) {
  return (
    <DialogFrame
      open={open}
      onOpenChange={onOpenChange}
      described={false}
      className={`left-1/2 top-1/2 h-[90dvh] w-[90vw] max-w-[100rem] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl ${FULL_ON_PHONE}`}
    >
      {children}
    </DialogFrame>
  );
}

/** Row 1, as in `PageHeader`: the title, then the tabs after a vertical line; close at the far end. */
export function PageDialogHeader({ title, children }: { title: string; children?: ReactNode }) {
  const t = useT();
  return (
    <header className="border-border flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-1">
      <RadixDialog.Title className="text-base font-semibold">{title}</RadixDialog.Title>
      {children === undefined ? null : (
        <div className="border-border max-w-full max-md:order-last max-md:w-full md:border-l md:pl-3">
          {children}
        </div>
      )}
      <RadixDialog.Close
        aria-label={t(uiMessages.close)}
        className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'ml-auto')}
      >
        <X className="size-4" aria-hidden />
      </RadixDialog.Close>
    </header>
  );
}
