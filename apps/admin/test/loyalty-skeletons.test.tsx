// FE-52: the loyalty screens show skeletons while their requests are held.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { BASE, MEMBER, PROGRAM, renderLoyalty } from './loyalty-fixture';

const ACTIVE = { ...PROGRAM, status: 'active' };
const never = new Promise<Response>(() => undefined);
const memberPath = `${BASE}/loyalty/members/lmb_1`;
const spoken = (element: HTMLElement) => within(element).queryAllByRole('status');

describe('loyalty skeletons (FE-52)', () => {
  // Opened from the list, so the shell is already there and the route's own pending view shows.
  it('draws the member page skeleton while the member is pending', async () => {
    renderLoyalty(ACTIVE, ['loyalty:read'], [], {
      path: `${BASE}/loyalty?tab=members`,
      handle: (url) => (url.startsWith('/env/api/loyalty/member?') ? never : undefined),
    });
    await userEvent.click(await screen.findByRole('link', { name: /Ana Kovač/ }));
    expect(await screen.findByText('Balance')).toBeTruthy();
    expect(screen.queryByTestId('loyalty-member')).toBeNull();
  });

  it('keeps the card headers while their own requests are pending', async () => {
    renderLoyalty(ACTIVE, ['loyalty:read'], [], {
      path: memberPath,
      handle: (url) => {
        if (url.startsWith('/env/api/loyalty/member?')) {
          return new Response(JSON.stringify(MEMBER), { status: 200 });
        }
        if (url.startsWith('/env/api/loyalty/ledger')) return never;
        if (url.startsWith('/env/api/loyalty/redemptions')) return never;
        return undefined;
      },
    });
    const ledger = await screen.findByTestId('loyalty-member-ledger');
    expect(spoken(ledger)).toHaveLength(1);
    expect(spoken(screen.getByTestId('loyalty-member-redemptions'))).toHaveLength(1);
  });

  it('shows the members table as a skeleton, not as empty', async () => {
    renderLoyalty(ACTIVE, ['loyalty:read'], [], {
      path: `${BASE}/loyalty?tab=members`,
      handle: (url) => (url.startsWith('/env/api/loyalty/members?') ? never : undefined),
    });
    expect((await screen.findAllByRole('status')).length).toBeGreaterThan(0);
  });

  it('shows the rewards tab as a skeleton, not as empty', async () => {
    renderLoyalty(ACTIVE, ['loyalty:read'], [], {
      path: `${BASE}/loyalty?tab=rewards`,
      handle: (url) =>
        url.startsWith('/env/api/loyalty/rewards') || url.startsWith('/env/api/loyalty/redemptions')
          ? never
          : undefined,
    });
    const rewards = await screen.findByTestId('loyalty-rewards');
    expect(spoken(rewards).length).toBeGreaterThan(0);
    expect(rewards.textContent).not.toContain('No rewards');
  });
});
