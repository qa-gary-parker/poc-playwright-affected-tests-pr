| Scenario | Changed file | Full suite | `--only-changed` | playwright-affected |
|---|---|---|---|---|
| test-edit | `tests/search.spec.ts` | 12 run, 1 failed, exit 1 | 3 run, 1 caught, exit 1 | 5 run, 1 caught, exit 1 (selected) |
| page-object | `tests/pages/checkout-page.ts` | 12 run, 2 failed, exit 1 | 4 run, 2 caught, exit 1 | 6 run, 2 caught, exit 1 (selected) |
| base-page | `tests/pages/base-page.ts` | 12 run, 10 failed, exit 1 | 10 run, 10 caught, exit 1 | 12 run, 10 caught, exit 1 (full: global_trigger) |
| app-checkout | `app/checkout.js` | 12 run, 1 failed, exit 1 | 0 run, 0 caught, exit 0 | 6 run, 1 caught, exit 1 (selected) |
| app-search | `app/search.js` | 12 run, 2 failed, exit 1 | 0 run, 0 caught, exit 0 | 12 run, 2 caught, exit 1 (selected) |
| app-css | `app/styles.css` | 12 run, 2 failed, exit 1 | 0 run, 0 caught, exit 0 | 12 run, 2 caught, exit 1 (full: unmapped_paths) |
| config | `playwright.config.ts` | 12 run, 9 failed, exit 1 | 0 run, 0 caught, exit 0 | 12 run, 9 caught, exit 1 (full: global_trigger) |
| docs | `README.md` | 12 run, 0 failed, exit 0 | 0 run, 0 caught, exit 0 | 2 run, 0 caught, exit 0 (selected) |
