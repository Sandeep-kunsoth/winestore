import { expect, signIn, test, adminEmail } from './fixtures';

const envelope = (data: unknown) => ({success: true, message: 'OK', data});
const status = envelope({enabled: true, available: true, models: {search: true, chat: true, forecast: true, sentiment: true}});
const model = {
  version: 'test-model', algorithm: 'Linear Regression', datasetVersion: 'test-data',
  dataset: {rows: 400, synthetic: true}, limitations: [], trainedAt: '2026-12-10',
  test: {mae: 2, rmse: 3, r2: .45, accuracy: .75, precisionMacro: .74, recallMacro: .75, f1Macro: .74},
};

test('semantic search preserves URL state and keyword fallback, and help clears its session history', async ({page, fixtures}) => {
  await page.route('**/api/ai/status', route => route.fulfill({json: status}));
  let offline = false;
  await page.route('**/api/products/semantic-search?*', async route => {
    if (offline) return route.fulfill({status: 503, json: {message: 'Temporarily unavailable.'}});
    const url = new URL(route.request().url());
    expect(url.searchParams.get('q')).toBe('wine');
    const response = await route.fetch({url: route.request().url().replace('/semantic-search', '/search')});
    const body = await response.json();
    return route.fulfill({json: {...body, data: {...body.data, mode: 'semantic'}}});
  });
  await page.route('**/api/ai/chat', route => route.fulfill({json: envelope({
    answer: 'Open Forgot password to start recovery.', matched: true,
    source: {title: 'Password recovery', path: '/auth/forgot-password'},
  })}));
  await page.goto(fixtures.url + '/search?q=wine');
  await page.getByRole('button', {name: 'Semantic search'}).click();
  await expect(page).toHaveURL(/mode=semantic/);
  await expect(page.getByRole('button', {name: 'Semantic search'})).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Catalog results').getByRole('link').first()).toBeVisible();
  offline = true;
  await page.reload();
  await expect(page.getByText('Semantic search is unavailable. Showing keyword results.')).toBeVisible();
  await page.setViewportSize({width: 375, height: 760});
  await page.getByRole('button', {name: 'Website help'}).click();
  await page.getByRole('button', {name: 'How do I reset my password?'}).click();
  await expect(page.getByRole('log')).toContainText('Open Forgot password');
  await expect(page.getByRole('link', {name: 'Password recovery'})).toHaveAttribute('href', '/auth/forgot-password');
  await page.getByRole('button', {name: 'Clear conversation'}).click();
  await expect(page.getByRole('log')).not.toContainText('Open Forgot password');
  await page.getByRole('button', {name: 'Close', exact: true}).click();
  await expect(page.getByRole('button', {name: 'Website help'})).toBeFocused();
});

test('administrator AI dashboard shows synthetic charts and review labels independently of moderation', async ({page, fixtures}) => {
  await page.route('**/api/ai/status', route => route.fulfill({json: status}));
  await page.route('**/api/admin/ai/status', route => {
    expect(route.request().headers()['authorization']).toMatch(/^Bearer /);
    return route.fulfill({json: status});
  });
  await page.route('**/api/admin/ai/forecast/summary', route => route.fulfill({json: envelope({
    predictionDate: '2026-12-10', productsRepresented: 93, horizons: {'7': 90, '14': 190, '30': 400},
    daily: [], uncertainty: {scope: 'single product-day', units: [-4, 4]}, model,
  })}));
  await page.route('**/api/admin/ai/sentiment/summary', route => route.fulfill({json: envelope({
    counts: {positive: 8, neutral: 3, negative: 1}, analyzed: 12, scopeLimit: 200, model,
  })}));
  await page.route('**/api/admin/ai/sentiment/reviews?*', route => route.fulfill({json: envelope({
    items: [{_id: '000000000000000000000001', title: 'Published fictional review', sentiment: 'positive'}],
    pagination: {page: 1, limit: 12, total: 1, totalPages: 1}, model,
  })}));
  await signIn(page, fixtures.url, adminEmail, fixtures.adminPassword);
  await expect(page.getByRole('heading', {name: 'Experimental demand forecast'})).toBeVisible();
  await expect(page.getByRole('img', {name: 'Catalog forecast bar chart'})).toBeVisible();
  await page.getByRole('link', {name: 'Open AI analytics'}).click();
  await expect(page.getByRole('heading', {name: 'AI analytics'})).toBeVisible();
  await expect(page.getByRole('img', {name: 'Sentiment distribution bar chart'})).toBeVisible();
  await page.goto(fixtures.url + '/admin/reviews');
  await expect(page.getByRole('heading', {name: 'Review moderation'})).toBeVisible();
  await expect(page.getByRole('link', {name: 'Published fictional review'})).toBeVisible();
});
