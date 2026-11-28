import { BasePage } from './base-page';

export class CheckoutPage extends BasePage {
  readonly total = this.page.locator('#total');
  readonly confirmation = this.page.getByRole('status');

  async applyCoupon(code: string) {
    await this.page.getByLabel('Coupon').fill(code);
  }

  async placeOrder() {
    await this.page.getByRole('button', { name: 'Place order' }).click();
  }
}
