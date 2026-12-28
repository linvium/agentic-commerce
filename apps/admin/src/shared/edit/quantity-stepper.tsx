import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../i18n';
import { Button, cn, Input } from '../ui';
import { editBlockMessages as m } from './messages';

/**
 * A whole number with minus and plus. Typed text is applied on Enter or when the field is left;
 * anything that is not a whole number within the limits is dropped.
 */
export function QuantityStepper({
  value,
  min = 0,
  max = 10_000,
  label,
  name,
  changed = false,
  disabled = false,
  onChange,
}: {
  value: number;
  min?: number;
  max?: number;
  /** The accessible name of the field. */
  label: string;
  /** What is counted, for the names of the two buttons. */
  name: string;
  changed?: boolean;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    const next = Number(draft);
    if (draft.trim() === '' || !Number.isInteger(next) || next < min || next > max) return;
    if (next !== value) onChange(next);
  };
  return (
    <div
      className={cn(
        'border-border-strong bg-bg inline-flex items-center rounded-md border',
        changed && 'border-accent glow-focus',
      )}
    >
      <Button
        size="icon"
        variant="ghost"
        aria-label={t(m.decrease, { name })}
        disabled={disabled || value <= min}
        onClick={() => {
          onChange(value - 1);
        }}
      >
        <Minus aria-hidden="true" className="size-3.5" />
      </Button>
      <Input
        className="num w-12! border-0 bg-transparent px-0! text-center font-semibold"
        inputMode="numeric"
        aria-label={label}
        disabled={disabled}
        value={draft ?? String(value)}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit();
        }}
      />
      <Button
        size="icon"
        variant="ghost"
        aria-label={t(m.increase, { name })}
        disabled={disabled || value >= max}
        onClick={() => {
          onChange(value + 1);
        }}
      >
        <Plus aria-hidden="true" className="size-3.5" />
      </Button>
    </div>
  );
}
