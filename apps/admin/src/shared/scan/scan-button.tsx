import { ScanBarcode } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTouch } from '../hooks/use-viewport';
import { useT } from '../i18n';
import { Button, Dialog } from '../ui';
import { CameraReader } from './camera-reader';
import { scanMessages as m } from './messages';

type ScanButtonProps = {
  onScan: (code: string) => void;
  /** The camera stays open for the next code: counting or receiving many units. */
  continuous?: boolean;
  /** What the last code led to, shown under the camera while it stays open. */
  feedback?: ReactNode;
};

/**
 * Beside a field that takes a code: reads it with the camera of a phone or tablet. A computer has a
 * barcode reader that types into the field, so the button is not shown there.
 */
export function ScanButton({ onScan, continuous = false, feedback }: ScanButtonProps) {
  const t = useT();
  const touch = useTouch();
  const [open, setOpen] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  // Browsers offer the camera on https only.
  if (!touch || !('mediaDevices' in navigator)) return null;
  return (
    <>
      <Button
        size="icon"
        aria-label={t(m.open)}
        onClick={() => {
          setLast(null);
          setOpen(true);
        }}
      >
        <ScanBarcode aria-hidden="true" className="size-4" />
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t(m.title)}
        footer={
          continuous ? (
            <Button
              variant="primary"
              onClick={() => {
                setOpen(false);
              }}
            >
              {t(m.done)}
            </Button>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-2 text-sm">
          <CameraReader
            onRead={(code) => {
              setLast(code);
              if (!continuous) setOpen(false);
              onScan(code);
            }}
          />
          <p role="status" className={last === null ? 'text-muted-fg' : 'num'}>
            {last === null ? t(m.hint) : t(m.read, { code: last })}
          </p>
          {feedback}
        </div>
      </Dialog>
    </>
  );
}
