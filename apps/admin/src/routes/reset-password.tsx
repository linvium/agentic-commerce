import { createFileRoute } from '@tanstack/react-router';
import { emailLinkSearchSchema, ResetPasswordPage } from '../features/auth';

export const Route = createFileRoute('/reset-password')({
  validateSearch: emailLinkSearchSchema,
  component: ResetPasswordRoute,
});

function ResetPasswordRoute() {
  const { api } = Route.useRouteContext();
  const { token } = Route.useSearch();
  return <ResetPasswordPage api={api} token={token} />;
}
