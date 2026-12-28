// FE-52: a pending region shows a skeleton, never a loading message. This fails when a feature
// renders one. The list below is the files that did before the rule; it only shrinks.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const FEATURES = join(import.meta.dirname, '../src/features');

/** `t(…loading)`, `t(…loadingValues)`, `t(…quoting)`, also as one arm of a condition. */
const RENDERS_LOADING_TEXT = /\bt\(\s*[^()]*?\.(?:loading\w*|quoting)\b/;
/** A spoken label of a skeleton is not text on screen. */
const SPOKEN_LABEL = /aria-label=\{t\([^()]*\)\}/g;

// Each roll-out session removes the entries of its area as it converts them. Never add one.
const NOT_CONVERTED: readonly string[] = [
  'attributes/components/edit-attribute-dialog.tsx',
  'attributes/components/renderer/editors.tsx',
  'attributes/components/usage-card.tsx',
  'audit-log/components/audit-log-page.tsx',
  'audit-log/components/resource-history.tsx',
  'broadcasts/components/broadcast-list.tsx',
  'broadcasts/components/one-time-tab.tsx',
  'categories/components/category-detail.tsx',
  'categories/components/category-products.tsx',
  'content/components/order-pages-dialog.tsx',
  'content/pages/page-editor-page.tsx',
  'integrations/components/catalog-view.tsx',
  'integrations/components/connections-view.tsx',
  'integrations/components/logs-panel.tsx',
  'layouts/pages/layout-page.tsx',
  'members/components/invitations-panel.tsx',
  'members/components/member-detail-page.tsx',
  'members/components/members-panel.tsx',
  'members/pages/accept-invitation-page.tsx',
  'message-log/pages/message-log-page.tsx',
  'notifications/components/inbox-sheet.tsx',
  'products/components/editor/attributes-card.tsx',
  'products/components/variants/generator-dialog.tsx',
  'results/pages/automation-results-page.tsx',
  'search-settings/components/preview-panel.tsx',
  'security/components/step-up-host.tsx',
  'shipping/components/fulfillment-labels.tsx',
  'shipping/pages/coverage-page.tsx',
];

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return filesUnder(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const sources = filesUnder(FEATURES).map((path) => ({
  file: relative(FEATURES, path).replaceAll('\\', '/'),
  source: readFileSync(path, 'utf8'),
}));

describe('loading states (FE-52)', () => {
  it('renders no loading message outside the files still to convert', () => {
    const found = sources
      .filter(({ source }) => RENDERS_LOADING_TEXT.test(source.replace(SPOKEN_LABEL, '')))
      .map(({ file }) => file);
    // Equal, not a subset: a converted file has to leave the list too.
    expect(found.toSorted()).toEqual(NOT_CONVERTED.toSorted());
  });

  it('names a loading message so that the check above sees it', () => {
    const misnamed = sources.flatMap(({ file, source }) =>
      [...source.matchAll(/(\w+):\s*(?:defineMessage\(\{|msg\()[^)}]*?['"]Loading\b/g)]
        .filter(([, name]) => !/^(?:loading\w*|quoting)$/.test(name ?? ''))
        .map(([, name]) => `${file}: ${name ?? ''}`),
    );
    expect(misnamed).toEqual([]);
  });
});
