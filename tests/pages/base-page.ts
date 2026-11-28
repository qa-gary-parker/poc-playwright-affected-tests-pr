import type { Page } from '@playwright/test';

export class BasePage {
  constructor(readonly page: Page) {}

  async open() {
    await this.page.goto('/');
  }
}
