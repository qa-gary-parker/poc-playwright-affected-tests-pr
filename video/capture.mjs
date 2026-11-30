// Screenshot for the walkthrough: the GitHub Actions run of pull request #1.
// Usage: node video/capture.mjs
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RUN = 'https://github.com/qa-gary-parker/poc-playwright-affected-tests-pr/actions/runs/46187146156';
const assets = join(dirname(fileURLToPath(import.meta.url)), 'assets');
mkdirSync(assets, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: 2, colorScheme: 'dark' });
// Highlight boxes for the video: the union of the locators' boxes, in % of the shot
const boxes = {};
const box = async (key, clip, ...locators) => {
  const bs = await Promise.all(locators.map((l) => l.boundingBox()));
  if (bs.includes(null)) throw new Error(`no box for ${key}`);
  const x = Math.min(...bs.map((b) => b.x)) - 6, y = Math.min(...bs.map((b) => b.y)) - 6;
  const r = Math.max(...bs.map((b) => b.x + b.width)) + 6, btm = Math.max(...bs.map((b) => b.y + b.height)) + 6;
  boxes[key] = [(x - clip.x) / clip.width, (y - clip.y) / clip.height, (r - x) / clip.width, (btm - y) / clip.height].map((v) => +(v * 100).toFixed(2));
};

await page.goto(RUN);
await page.getByText('Total duration').waitFor();
// A relative time goes stale in a video: show the run date instead
await page.evaluate(() => document.querySelectorAll('relative-time').forEach((e) => e.replaceWith('on 28 Nov 2026')));
await page.waitForTimeout(1000);
const clip = { x: 0, y: 170, width: 1400, height: 600 };
await page.screenshot({ path: join(assets, 'gh-run.png'), clip });
await box('gh-run.status', clip, page.getByText('Status', { exact: true }), page.getByText(/^Failure$/));
await box('gh-run.trigger', clip, page.getByText('Triggered via pull request').first(), page.getByRole('link', { name: 'demo/coupon-bug' }));
await box('gh-run.exit', clip, page.getByText('Process completed with exit code 1.'));
await box('gh-run.job', clip, page.locator('streaming-graph-job', { hasText: 'playwright-tests' }));
writeFileSync(join(assets, 'boxes.json'), JSON.stringify(boxes, null, 2) + '\n');
await browser.close();
