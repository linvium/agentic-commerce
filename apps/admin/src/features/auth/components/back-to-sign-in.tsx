import { Link } from '@tanstack/react-router';
import { useT } from '../../../shared/i18n';
import { authMessages } from '../messages';

export function BackToSignIn() {
  const t = useT();
  return (
    <Link to="/sign-in" className="text-accent-fg text-sm underline">
      {t(authMessages.recovery.backToSignIn)}
    </Link>
  );
}
