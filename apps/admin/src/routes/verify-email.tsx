import { createFileRoute } from '@tanstack/react-router';
import { emailLinkSearchSchema, VerifyEmailPage } from '../features/auth';

export const Route = createFileRoute('/verify-email')({
  validateSearch: emailLinkSearchSchema,
  component: VerifyEmailRoute,
});

function VerifyEmailRoute() {
  const { api } = Route.useRouteContext();
  const { token } = Route.useSearch();
  return <VerifyEmailPage api={api} token={token} />;
}
