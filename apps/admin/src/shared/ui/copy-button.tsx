import { useState } from 'react';
import { useT } from '../i18n';
import { Button } from './button';
import { uiMessages } from './messages';

type CopyButtonProps = {
  text: string;
  /** Names what is copied, for screen readers; the button itself says "Copy". */
  label?: string;
  size?: 'sm' | 'md';
};

/** Copies `text` and says so on the button. */
export function CopyButton({ text, label, size = 'sm' }: CopyButtonProps) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size={size}
      {...(label === undefined || copied ? {} : { 'aria-label': label })}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
        });
      }}
    >
      {t(copied ? uiMessages.copied : uiMessages.copy)}
    </Button>
  );
}
