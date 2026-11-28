import { test, expect } from '@playwright/test';
import { SearchPage } from './pages/search-page';
import { CartPage } from './pages/cart-page';

test.describe('cart', { tag: '@cart' }, () => {
  test('starts empty', async ({ page }) => {
    const cart = new CartPage(page);
    await cart.open();
    await expect(cart.count).toHaveText('0');
  });

  test('adds one item', async ({ page }) => {
    const shop = new SearchPage(page);
    const cart = new CartPage(page);
    await shop.open();
    await shop.add('Coffee mug');
    await expect(cart.count).toHaveText('1');
    await expect(cart.items).toHaveText(['Coffee mug']);
  });

  test('adds two items', async ({ page }) => {
    const shop = new SearchPage(page);
    const cart = new CartPage(page);
    await shop.open();
    await shop.add('Coffee mug');
    await shop.add('T-shirt');
    await expect(cart.count).toHaveText('2');
    await expect(cart.items).toHaveText(['Coffee mug', 'T-shirt']);
  });
});
