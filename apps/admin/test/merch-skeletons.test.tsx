import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderDashboard } from './dashboard-fixture';

const BASE = '/demo/webshop/production';
const never = new Promise<Response>(() => undefined);

const open = (path: string, held: string) =>
  renderDashboard(`${BASE}/merchandising${path}`, {
    permissions: ['merchandising:read', 'merchandising:write'],
    handle: (url) => (url.startsWith(held) ? never : undefined),
  });

describe('merchandising loading states (FE-52)', () => {
  it('draws the overview sections while the figures are pending', async () => {
    open('', '/env/api/relation');
    // The section titles are part of the drawing.
    expect(await screen.findByText('Latest job runs')).toBeTruthy();
    expect(screen.getByText('Coverage')).toBeTruthy();
    expect(screen.getAllByText('Loading…').length).toBeGreaterThan(0);
  });

  it('shows a skeleton table while the placements are pending', async () => {
    open('/placements', '/env/api/placement');
    expect((await screen.findAllByText('Loading…')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('table')).toBeNull();
  });
});
