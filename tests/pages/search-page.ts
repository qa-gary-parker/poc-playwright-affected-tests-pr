import { BasePage } from './base-page';

export class SearchPage extends BasePage {
  readonly results = this.page.locator('#results li');

  async search(query: string) {
    await this.page.getByLabel('Search products').fill(query);
    await this.page.getByRole('button', { name: 'Search', exact: true }).click();
  }

  async add(name: string) {
    await this.page.getByRole('button', { name: `Add ${name}` }).click();
  }
}
