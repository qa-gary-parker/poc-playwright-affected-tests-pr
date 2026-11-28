import { BasePage } from './base-page';

export class CartPage extends BasePage {
  readonly count = this.page.locator('#cart-count');
  readonly items = this.page.locator('#cart-items li');
}
