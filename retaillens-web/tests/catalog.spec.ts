import { test, expect } from '@playwright/test';
const API = process.env.API_URL || 'http://localhost:8080/api/v1';
test('real catalog: exact count, retailer isolation, scrolling and theme', async ({
  page,
  request,
}) => {
  const expected = await (await request.get(API + '/search?q=cilantro&retailer=walmart')).json();
  await page.goto('/');
  await page.getByRole('combobox', { name: 'SEARCH THE CATALOG' }).fill('cilantro');
  await expect(page.locator('.result-count strong')).toHaveText(expected.total.toLocaleString());
  await expect(page.getByTestId('product').first()).toContainText(/cilantro/i);
  await expect(page.getByTestId('product').first().locator('img')).toBeVisible();
  await expect
    .poll(() =>
      page
        .getByTestId('product')
        .first()
        .locator('img')
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.locator('.end').scrollIntoViewIfNeeded();
  await expect.poll(() => page.getByTestId('product').count()).toBeGreaterThan(24);
  const ids = await page
    .getByTestId('product')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-id')));
  expect(new Set(ids).size).toBe(ids.length);
  expect(
    await page
      .getByTestId('product')
      .evaluateAll((nodes) => nodes.every((n) => n.getAttribute('data-retailer') === 'walmart')),
  ).toBe(true);
  await page.getByRole('button', { name: /02 Amazon/ }).click();
  await expect(page.locator('.app')).toHaveAttribute('data-theme', 'amazon');
  await expect(page.getByTestId('product').first()).toHaveAttribute('data-retailer', 'amazon');
});
test('cursor expiry keeps products and offers explicit restart', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/v1/search?**', async (route) => {
    calls++;
    if (calls === 1)
      await route.fulfill({
        json: {
          items: Array.from({ length: 24 }, (_, i) => ({
            id: 'x' + i,
            name: 'cilantro',
            retailer: 'walmart',
            brand: 'Demo',
            priceCents: 100,
            currency: 'USD',
            imageUrl: '/images/grocery.svg',
            sourceType: 'synthetic',
            inStock: true,
          })),
          total: 48,
          nextCursor: 'expired',
          tookMs: 1,
        },
      });
    else if (calls === 2)
      await route.fulfill({
        status: 410,
        json: { error: { code: 'CURSOR_EXPIRED', message: 'Search session expired' } },
      });
    else await route.fulfill({ json: { items: [], total: 0, nextCursor: null, tookMs: 1 } });
  });
  await page.goto('/');
  await expect(page.getByTestId('product')).toHaveCount(24);
  await page.locator('.end').scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Restart search' })).toBeVisible();
  await expect(page.getByTestId('product')).toHaveCount(24);
  await page.getByRole('button', { name: 'Restart search' }).click();
  await expect(page.getByTestId('product')).toHaveCount(0);
});
test('mobile layout and preference dialog keyboard access', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: /Preferences/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('saved preferences restore, anonymous results match and autocomplete supports keyboard', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('combobox', { name: 'SEARCH THE CATALOG' }).fill('shoes');
  await expect(page.getByTestId('product').first()).toContainText('shoes');
  const baseline = await page
    .getByTestId('product')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-id')));
  await page.getByRole('button', { name: /Preferences/ }).click();
  await page.getByRole('textbox', { name: 'departments', exact: true }).fill('men');
  await page.getByRole('textbox', { name: 'interests', exact: true }).fill('running, hiking');
  await page.getByRole('button', { name: 'Save demo preferences' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(
    page.getByRole('status').filter({ hasText: 'Demo preferences saved.' }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page
        .getByTestId('product')
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-id'))),
    )
    .not.toEqual(baseline);
  await page.reload();
  await page.getByRole('button', { name: /Preferences/ }).click();
  await expect(page.getByRole('textbox', { name: 'interests', exact: true })).toHaveValue(
    'running, hiking',
  );
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: 'SEARCH THE CATALOG' }).fill('shoes');
  await page.getByRole('checkbox', { name: /Personalization/ }).uncheck();
  await expect
    .poll(() =>
      page
        .getByTestId('product')
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-id'))),
    )
    .toEqual(baseline);
  const input = page.getByRole('combobox', { name: 'SEARCH THE CATALOG' });
  await input.fill('shoe');
  await input.focus();
  await expect(page.getByRole('listbox', { name: 'Search suggestions' })).toBeVisible();
  await input.press('ArrowDown');
  await input.press('Enter');
  await expect(input).not.toHaveValue('shoe');
  await page.getByRole('button', { name: /Preferences/ }).click();
  await page.getByRole('button', { name: 'Reset & delete demo profile' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('retaillens-profile-id'))).toBeNull();
});
