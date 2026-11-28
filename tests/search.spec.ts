import { test, expect } from '@playwright/test';
import { SearchPage } from './pages/search-page';

test.describe('search', { tag: '@search' }, () => {
  test('lists every product', async ({ page }) => {
    const shop = new SearchPage(page);
    await shop.open();
    await expect(shop.results).toHaveCount(4);
  });

  test('filters by name', async ({ page }) => {
    const shop = new SearchPage(page);
    await shop.open();
    await shop.search('cap');
    await expect(shop.results).toHaveCount(1);
    await expect(shop.results).toContainText('Baseball cap');
  });

  test('shows no results for an unknown name', async ({ page }) => {
    const shop = new SearchPage(page);
    await shop.open();
    await shop.search('umbrella');
    await expect(shop.results).toHaveCount(0);
  });
});
