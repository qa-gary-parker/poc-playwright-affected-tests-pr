import { test, expect } from '@playwright/test';

test.describe('smoke', { tag: '@smoke' }, () => {
  test('shows the shop heading', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Demo shop' })).toBeVisible();
  });

  test('loads without page errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await expect(page.locator('#results li').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
});
