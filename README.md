# poc-playwright-affected-tests-pr

Run only the Playwright tests a pull request affects. Eight seeded pull requests on a 12-test suite, each run three ways: the full suite, Playwright's `--only-changed`, and `playwright-affected`.

## Results

Suite: a small static shop served by `webServer`, 12 tests in 4 spec files, one tag per file (`@search`, `@cart`, `@checkout`, `@smoke`). The `@search`, `@cart` and `@checkout` specs use page objects in `tests/pages/`; all page objects extend `base-page.ts`. Each scenario is one commit on top of `main`; the base for both selection methods is `main`. 7 of the 8 commits add a bug. "Broken" = tests that failed on the full suite. "Caught" = broken tests that the method ran and saw fail.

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

- `--only-changed` caught 13 of the 27 broken tests. It selects a spec file when the spec, or a file the spec imports, changed. The tests reach the app over HTTP and import nothing from `app/`, so the 3 app changes selected 0 tests. A change to `playwright.config.ts` also selected 0 tests.
- With 0 tests selected, `--only-changed` printed nothing and exited 0. In 4 of the 8 pull requests a bug that failed between 1 and 9 tests passed with exit 0.
- Controls on `HEAD` (`results/runs/controls/`): `--grep` with a pattern that matches no test printed `Error: No tests found` and exited 1. `--only-changed` with no change printed nothing and exited 0.
- `playwright-affected` caught 27 of 27. It ran 67 tests across the 8 pull requests; the full suite ran 96. It ran all 12 tests in 4 pull requests: twice for a full-run trigger, once for an unmapped file (`app/styles.css`), and once because the mapping for `app/search.js` selects every tag.
- The docs-only pull request ran the 2 `@smoke` tests, which `always_run_tags` adds to every selection.

Limits: one 12-test suite with one tag per spec file, and a map written for this app. A real map covers fewer files at first, and every unmapped change runs the full suite. Wall times are in the raw files (`run.json`) but not compared here: the matrix ran once, and each run is mostly browser and server start-up and 5 s timeouts.

## How the map decides

[`e2e-map.yml`](e2e-map.yml) is read top to bottom for each changed file; the first match decides:

1. `full_run_triggers`: the config, the lockfile, the map itself, `base-page.ts`, the server, `index.html` and the workflows run the full suite.
2. A changed spec file selects itself.
3. `ignore_paths`: Markdown and the scripts are skipped.
4. `mappings`: app files and page objects map to tags.
5. Anything else runs the full suite (`unmapped_behavior: full`).

## Files

- `app/`: the shop (`index.html`, `search.js`, `cart.js`, `checkout.js`, `styles.css`) and `server.mjs`, a static file server.
- `tests/`: 4 spec files and the page objects in `tests/pages/`.
- `e2e-map.yml`: the `playwright-affected` map.
- `.github/workflows/playwright.yml`: on a pull request, selects the affected tests and runs them; on `main`, runs the full suite.
- `scripts/scenarios.mjs`: the 8 seeded changes.
- `scripts/measure.mjs`: for each scenario, makes a temporary worktree with one commit on top of `HEAD` and runs the 3 methods with `HEAD` as the base. Raw output per run in `results/runs/<scenario>/<method>/`: `stdout.txt`, `report.json` (Playwright JSON reporter), `run.json` (exit code, wall time), and `result.json` for `playwright-affected`. Local paths in the raw files are replaced with `.` and `~`.
- `scripts/summarize.mjs`: builds `results/summary.json` and `results/summary.md` from the raw files.
- `results/ci/pr-1.txt`: the job log of the workflow on [pull request #1](https://github.com/qa-gary-parker/poc-playwright-affected-tests-pr/pull/1), the app-checkout bug in GitHub Actions: `select` chose 6 of 12 tests, and `applies a coupon` failed with `£23.90` where it expects `£21.60`.
- `results/env.json`: Node, Playwright and playwright-affected versions, OS and CPU count of the measured run.

## Method

- Tools: Playwright 1.65.1 (Chromium), playwright-affected 0.1.2, Node v24.14.1, macOS (Darwin 24.6.0, arm64), as recorded in `results/env.json`.
- Full suite: `npx playwright test`.
- `--only-changed`: `npx playwright test --only-changed=<base>`.
- playwright-affected: `npx playwright test --list --reporter=json` to `list.json`, then `npx playwright-affected select --config e2e-map.yml --base <base> --list list.json --out result.json`, then `npx playwright test --grep "<grep>"`, or with no `--grep` when `result.json` has `mode: full`.
- All runs: `workers: 4`, no retries, 5 s action and `expect` timeouts.

## Run it again

```bash
npm ci
npx playwright install chromium
npm test            # the full suite
npm run measure     # all scenarios; needs a clean working tree; rewrites results/
```

`npm run measure` exits 0. The runs inside it exit 1 when a scenario's bug fails a test.

<!-- links:start -->
## Links

- Write-up: [Running Only the Affected Playwright Tests on a Pull Request: 4 Bugs That Exited 0](https://garyparker.dev/blog/run-only-affected-playwright-tests-pull-request)
- Video: [youtu.be/1r8t4yONbUk](https://youtu.be/1r8t4yONbUk)
- More experiments: [garyparker.dev/measured](https://garyparker.dev/measured)
- Newsletter: [garyparker.dev/newsletter](https://garyparker.dev/newsletter)
<!-- links:end -->
