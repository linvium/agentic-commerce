import { SheetSkeleton } from '../detail';
import { useT } from '../i18n';
import { Dialog } from '../ui';
import { formMessages } from './messages';

/**
 * The dialog of an edit form whose record is still pending: a skeleton until it arrives (FE-52),
 * so the click that asked for the form is answered at once.
 */
export function PendingDialog({
  title,
  variant = 'modal',
  open = true,
  failed = false,
  rows = 4,
  onClose,
}: {
  title: string;
  variant?: 'modal' | 'large';
  open?: boolean;
  failed?: boolean;
  rows?: number;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Dialog
      open={open}
      variant={variant}
      title={title}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      {failed ? (
        <p role="alert" className="text-muted-fg text-sm">
          {t(formMessages.loadFailed)}
        </p>
      ) : (
        <SheetSkeleton rows={rows} />
      )}
    </Dialog>
  );
}
