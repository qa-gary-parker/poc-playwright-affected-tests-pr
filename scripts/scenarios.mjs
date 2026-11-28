// Each scenario is one pull request: a few text edits on top of main.
// Every edit except the docs one also adds a bug, so some tests fail on the full suite.
export const scenarios = [
  {
    name: 'test-edit',
    change: 'A spec edit with a wrong expectation',
    edits: [{ file: 'tests/search.spec.ts', find: "toContainText('Baseball cap')", replace: "toContainText('Cap')" }],
  },
  {
    name: 'page-object',
    change: 'A page object with a wrong locator',
    edits: [{ file: 'tests/pages/checkout-page.ts', find: "this.page.getByRole('status')", replace: "this.page.locator('#confirm')" }],
  },
  {
    name: 'base-page',
    change: 'The base page every page object extends opens the wrong URL',
    edits: [{ file: 'tests/pages/base-page.ts', find: "goto('/')", replace: "goto('/index.htm')" }],
  },
  {
    name: 'app-checkout',
    change: 'Checkout code takes the coupon off as pounds, not percent',
    edits: [{ file: 'app/checkout.js', find: 'subtotal * (1 - (coupons[coupon] ?? 0))', replace: 'subtotal - (coupons[coupon] ?? 0)' }],
  },
  {
    name: 'app-search',
    change: 'Search code shows only the first 3 products',
    edits: [{ file: 'app/search.js', find: 'results.replaceChildren(...list.map(', replace: 'results.replaceChildren(...list.slice(0, 3).map(' }],
  },
  {
    name: 'app-css',
    change: 'A stylesheet rule hides the Place order button',
    edits: [{ file: 'app/styles.css', find: 'button { cursor: pointer; }', replace: 'button { cursor: pointer; }\n#place-order { display: none; }' }],
  },
  {
    name: 'config',
    change: 'The Playwright config turns off JavaScript for every test',
    edits: [{ file: 'playwright.config.ts', find: "browserName: 'chromium' }", replace: "browserName: 'chromium', javaScriptEnabled: false }" }],
  },
  {
    name: 'docs',
    change: 'A README edit only',
    edits: [{ file: 'README.md', find: '# poc-playwright-affected-tests-pr', replace: '# poc-playwright-affected-tests-pr\n\nDocs-only change.' }],
  },
];
