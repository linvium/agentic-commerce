import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { SignUpPage } from '../features/auth';

export const Route = createFileRoute('/sign-up')({
  validateSearch: z.object({ invitation: z.string().max(256).optional().catch(undefined) }),
  component: SignUpRoute,
});

function SignUpRoute() {
  const { api } = Route.useRouteContext();
  const { invitation } = Route.useSearch();
  return <SignUpPage api={api} invitation={invitation} />;
}
