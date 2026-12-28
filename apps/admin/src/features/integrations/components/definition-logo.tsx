import { Mail, MessageSquare, Plug, type LucideIcon } from 'lucide-react';
import amazonSes from '../assets/amazon-ses.svg';
import monri from '../assets/monri.svg';
import pantheon from '../assets/pantheon.png';

const LOGOS: Record<string, string> = { amazon_ses: amazonSes, monri, pantheon };

/** For definitions with no logo of their own: SMTP has no brand, Twilio needs written permission. */
const ICONS: Record<string, LucideIcon> = { smtp: Mail, twilio_sms: MessageSquare };

/** Decorative: the card names the integration next to it. */
export function DefinitionLogo({ definitionKey }: { definitionKey: string }) {
  const logo = LOGOS[definitionKey];
  if (logo) {
    // White in both themes: the vendors' dark lettering is drawn for a light background.
    return (
      <span className="border-border flex h-10 w-24 shrink-0 items-center justify-center rounded-md border bg-white p-1.5">
        <img src={logo} alt="" className="size-full object-contain" />
      </span>
    );
  }
  const Icon = ICONS[definitionKey] ?? Plug;
  return (
    <span className="border-border text-muted-fg flex h-10 w-24 shrink-0 items-center justify-center rounded-md border">
      <Icon aria-hidden className="size-5" />
    </span>
  );
}
