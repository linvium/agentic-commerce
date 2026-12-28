import { Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useFormat, useT } from '../i18n';
import { Button } from './button';
import { cn } from './cn';
import { uiMessages as m } from './messages';

type DropZoneProps = {
  onFiles: (files: File[]) => void;
  /** Names the file input. Left out when a `<label htmlFor>` points at `id`. */
  label?: string;
  id?: string;
  /** As on a file input: `.csv,text/csv`, `image/*`. Dropped files are held to it too. */
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  /** Under the button: what fits here, or what happens to the files. */
  hint?: string;
  /** The chosen file, for a field that keeps one. */
  fileName?: string | undefined;
  /** `min-h-…` or `flex-1` where the zone should be larger than its default. */
  className?: string;
};

function accepts(file: File, accept: string | undefined): boolean {
  if (accept === undefined || accept === '') return true;
  return accept.split(',').some((part) => {
    const pattern = part.trim().toLowerCase();
    if (pattern.startsWith('.')) return file.name.toLowerCase().endsWith(pattern);
    if (pattern.endsWith('/*')) return file.type.startsWith(pattern.slice(0, -1));
    return file.type === pattern;
  });
}

/**
 * The only way to take files (design README §4b): a panel to drop them on, with a button that opens
 * the file chooser. The bare file input is never shown.
 */
export function DropZone({
  onFiles,
  label,
  id,
  accept,
  multiple = false,
  disabled = false,
  hint,
  fileName,
  className,
}: DropZoneProps) {
  const t = useT();
  const format = useFormat();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [refused, setRefused] = useState<readonly string[]>([]);

  function take(list: FileList | null) {
    const files = multiple ? [...(list ?? [])] : [...(list ?? [])].slice(0, 1);
    const good = files.filter((file) => accepts(file, accept));
    setRefused(files.filter((file) => !good.includes(file)).map((file) => file.name));
    if (good.length > 0) onFiles(good);
  }

  return (
    <div
      data-testid="drop-zone"
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-8 text-center text-sm transition-colors',
        over ? 'border-accent glow-focus bg-bg' : 'border-border-strong bg-panel',
        disabled && 'opacity-50',
        className,
      )}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        // Always, or the browser leaves the page to open the file.
        event.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={(event) => {
        if (
          event.relatedTarget instanceof Node &&
          event.currentTarget.contains(event.relatedTarget)
        )
          return;
        setOver(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.stopPropagation();
        setOver(false);
        if (!disabled) take(event.dataTransfer.files);
      }}
    >
      <span className="border-border bg-bg flex size-10 items-center justify-center rounded-lg border">
        <Upload className="text-muted-fg size-5" strokeWidth={1.75} aria-hidden />
      </span>
      <p className="font-medium break-all">{fileName ?? t(multiple ? m.dropFiles : m.dropFile)}</p>
      <Button
        disabled={disabled}
        onClick={() => {
          input.current?.click();
        }}
      >
        {t(multiple ? m.selectFiles : fileName === undefined ? m.selectFile : m.selectOtherFile)}
      </Button>
      <input
        ref={input}
        id={id}
        type="file"
        aria-label={label}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => {
          take(event.target.files);
          // The same file can be chosen again.
          event.target.value = '';
        }}
      />
      {hint === undefined ? null : <p className="text-muted-fg max-w-prose text-xs">{hint}</p>}
      {refused.length === 0 ? null : (
        <p role="alert" className="text-bad-fg text-xs break-all">
          {t(m.filesRefused, { names: format.list(refused) })}
        </p>
      )}
    </div>
  );
}
