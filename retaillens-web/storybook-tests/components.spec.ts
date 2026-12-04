import { expect, test } from '@playwright/test';

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test(`isolated components and interactions at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/iframe.html?id=catalog-productcard--synthetic&viewMode=story');
    await expect(page.getByRole('heading', { name: 'Everyday running shoes' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Everyday running shoes' })).toBeVisible();
    await page.goto('/iframe.html?id=catalog-productcard--image-unavailable&viewMode=story');
    await expect(page.getByRole('img', { name: 'Image unavailable' })).toBeVisible();
    await page.goto('/iframe.html?id=controls-retailerswitch--keyboard-selection&viewMode=story');
    await expect(page.getByRole('radio', { name: 'Amazon' })).toBeChecked();
    await page.goto('/iframe.html?id=search-searchhelper--conversation&viewMode=story');
    await expect(page.getByRole('region', { name: 'RetailLens chat' })).toBeVisible();
    await expect(
      page.getByText(
        'Searching Walmart for “running shoes”. You’ll find the matching products above.',
      ),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.goto('/iframe.html?id=conversation-chat--listening&viewMode=story');
    await expect(page.getByRole('button', { name: 'Stop voice input' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('textbox', { name: 'Message RetailLens' })).toHaveValue(
      'running shoes',
    );
    await expect(page.getByRole('status')).toContainText('Listening');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    expect(errors).toEqual([]);
  });
}
