import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LinesSkeleton, TableSkeleton } from '../src/shared/detail';
import { renderDashboard } from './dashboard-fixture';
import { json, member } from './org-fixture';

const never = new Promise<Response>(() => undefined);
const shapes = (root: HTMLElement) => root.querySelectorAll('[data-slot="skeleton"]');

describe('setup and settings skeletons (FE-52)', () => {
  it('draws the table headers over placeholder rows and announces one loading status', () => {
    const { container } = render(<TableSkeleton headers={['Role', 'Scope']} rows={3} />);
    expect(screen.getAllByText('Loading…')).toHaveLength(1);
    expect(container.textContent).toContain('Scope');
    expect(container.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(shapes(container).length).toBeGreaterThanOrEqual(6);
  });

  it('draws the asked number of lines', () => {
    const { container } = render(<LinesSkeleton lines={5} />);
    expect(screen.getAllByText('Loading…')).toHaveLength(1);
    expect(shapes(container)).toHaveLength(5);
  });

  it('shows the member page as section cards while the member loads', async () => {
    renderDashboard('/o/demo/members/mem_2', {
      handle: (url) => {
        if (url === '/org/api/member/mem_2') return never;
        if (url.startsWith('/org/api/role'))
          return json(200, { items: [], has_more: false, next_cursor: null });
        return undefined;
      },
    });
    expect((await screen.findAllByText('Loading…')).length).toBeGreaterThan(0);
    expect(await screen.findByRole('heading', { name: 'Security' })).toBeTruthy();
    expect(screen.queryByText(member('mem_2', 'Marko Petrović').user.email)).toBeNull();
  });
});
