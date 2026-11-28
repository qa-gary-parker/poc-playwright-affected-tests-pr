import { test, expect } from '@playwright/test';
import { SearchPage } from './pages/search-page';
import { CheckoutPage } from './pages/checkout-page';

test.describe('checkout', { tag: '@checkout' }, () => {
  test('totals two items', async ({ page }) => {
    const shop = new SearchPage(page);
    const checkout = new CheckoutPage(page);
    await shop.open();
    await shop.add('Coffee mug');
    await shop.add('T-shirt');
    await expect(checkout.total).toHaveText('£23.50');
  });

  test('applies a coupon', async ({ page }) => {
    const shop = new SearchPage(page);
    const checkout = new CheckoutPage(page);
    await shop.open();
    await shop.add('Fountain pen');
    await checkout.applyCoupon('SAVE10');
    await expect(checkout.total).toHaveText('£21.60');
  });

  test('places an order', async ({ page }) => {
    const shop = new SearchPage(page);
    const checkout = new CheckoutPage(page);
    await shop.open();
    await shop.add('Baseball cap');
    await checkout.placeOrder();
    await expect(checkout.confirmation).toHaveText('Order placed: 1 items');
  });

  test('refuses an empty cart', async ({ page }) => {
    const checkout = new CheckoutPage(page);
    await checkout.open();
    await checkout.placeOrder();
    await expect(checkout.confirmation).toHaveText('Your cart is empty');
  });
});
