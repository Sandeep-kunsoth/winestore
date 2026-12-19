import type { Page } from '../../frontend/node_modules/@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { adminEmail, customerEmail, expect, observeBrowser, signIn, test } from './fixtures';

async function diagnoseOverflow(page: Page, path: string) {
  const report = await page.evaluate(() => {
    const inner = window.innerWidth;
    const overflowing: Array<{ tag: string; class: string; width: number; right: number; parentWidth: number; minWidth: string; maxWidth: string; overflowX: string }> = [];
    for (const el of Array.from(document.querySelectorAll('*'))) {
      const rect = el.getBoundingClientRect();
      if (rect.right > inner + 1) {
        const cs = window.getComputedStyle(el);
        const parent = el.parentElement;
        overflowing.push({
          tag: el.tagName,
          class: el.className ?? '',
          width: Math.round(rect.width),
          right: Math.round(rect.right),
          parentWidth: parent ? Math.round(parent.getBoundingClientRect().width) : 0,
          minWidth: cs.minWidth,
          maxWidth: cs.maxWidth,
          overflowX: cs.overflowX,
        });
      }
    }
    return overflowing;
  });
  for (const entry of report) {
    console.log(
      `OVERFLOW ${path}: ${entry.tag}.${entry.class} width=${entry.width} right=${entry.right} parentWidth=${entry.parentWidth} minWidth=${entry.minWidth} maxWidth=${entry.maxWidth} overflowX=${entry.overflowX}`,
    );
  }
}

async function verifyRoute(page: Page, origin: string, path: string) {
  const response = await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
  expect(response?.ok(), path).toBe(true);
  await expect(page.locator('#main').getByRole('heading').first(), path).toBeVisible();
  expect(new URL(page.url()).pathname, path).toBe(path.split('?')[0]);
  // Wait for the routed layout to settle before measuring page bounds.
  try {
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), {message: path})
      .toBeLessThanOrEqual(1);
  } catch (error) {
    await diagnoseOverflow(page, path);
    throw error;
  }
}

test('release storefront routes reload directly with today’s catalog and the AI flag disabled', async ({page, fixtures}) => {
  test.setTimeout(90_000);
  const verifyBrowser = observeBrowser(page);
  await page.setViewportSize({width: 375, height: 800});
  const [status] = await Promise.all([
    page.waitForResponse(response => response.url() === fixtures.url + '/api/ai/status', {timeout: 35_000}),
    verifyRoute(page, fixtures.url, '/'),
  ]);
  expect((await status.json()).data.enabled).toBe(false);
  await expect(page.getByRole('button', {name: 'Website help'})).toHaveCount(0);
  const built = resolve(__dirname, '../../frontend/dist/winestore/browser');
  const widget = readdirSync(built).find(file => file.endsWith('.js') &&
    readFileSync(join(built, file), 'utf8').includes('Ask a website question'));
  expect(widget).toBeTruthy();
  expect(await page.evaluate(name => performance.getEntriesByType('resource')
    .some(entry => new URL(entry.name).pathname.endsWith('/' + name)), widget)).toBe(false);
  for (const path of ['/catalog', '/search?q=wine', '/products/' + fixtures.productId, '/collections/indian', '/collections/international', '/brands']) {
    fixtures.resetRateLimits();
    await verifyRoute(page, fixtures.url, path);
  }
  await page.setViewportSize({width: 768, height: 930});
  for (const path of ['/about', '/contact', '/faq', '/privacy', '/terms', '/cancellation', '/responsible-consumption']) {
    fixtures.resetRateLimits();
    await verifyRoute(page, fixtures.url, path);
  }
  verifyBrowser();
});

test('release customer routes reload with a first-party session on a tablet', async ({page, fixtures}) => {
  test.setTimeout(90_000);
  const verifyBrowser = observeBrowser(page);
  await page.setViewportSize({width: 768, height: 930});
  await signIn(page, fixtures.url, customerEmail, fixtures.customerPassword);
  for (const path of ['/account', '/account/profile', '/account/profile/edit', '/account/settings', '/account/addresses',
    '/account/reviews', '/account/notifications', '/account/recently-viewed', '/account/support', '/account/change-password',
    '/cart', '/wishlist', '/orders']) {
    fixtures.resetRateLimits();
    await verifyRoute(page, fixtures.url, path);
  }
  verifyBrowser();
});

const adminRoutes = {
  catalog: ['dashboard', 'products', 'products/new', 'products/:productId', 'products/:productId/edit',
    'categories', 'subcategories', 'brands', 'inventory', 'inventory/low-stock', 'inventory/out-of-stock',
    'inventory/history', 'inventory/import', 'inventory/:productId', 'pricing', 'pricing/bulk', 'pricing/:productId'],
  operations: ['customers', 'orders', 'payments', 'reviews', 'support', 'audit-logs', 'banners', 'analytics/overview',
    'analytics/products', 'analytics/inventory', 'analytics/customers', 'analytics/orders', 'analytics/revenue',
    'analytics/ai', 'reports', 'regulations', 'notifications', 'settings', 'profile', 'change-password'],
};

for (const [section, routes] of Object.entries(adminRoutes)) {
  test('release administrator ' + section + ' routes render with AI disabled', async ({page, fixtures}) => {
    test.setTimeout(90_000);
    const verifyBrowser = observeBrowser(page);
    await page.setViewportSize({width: 1024, height: 930});
    await signIn(page, fixtures.url, adminEmail, fixtures.adminPassword);
    for (const route of routes) {
      fixtures.resetRateLimits();
      await verifyRoute(page, fixtures.url, '/admin/' + route.replace(':productId', fixtures.productId));
      if (route === 'analytics/ai') await expect(page.getByText('Disabled', {exact: true})).toBeVisible();
    }
    verifyBrowser();
  });
}
