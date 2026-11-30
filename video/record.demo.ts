// Records the walkthrough from results/ on stage.html, timed to the narration.
import { test, type Page } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scenarios } from '../scripts/scenarios.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const outDir = path.join(here, 'out');
const SPEED = process.env.SPEED ?? '1.15';
const VOICE = process.env.VOICE ?? '';
// Narration clips: NARRATE renders one line (`NARRATE [-v VOICE] -s SPEED -o out.wav "line"`), NARRATE_CHECK checks them all.
// The hash of NARRATE_KEY_FILE joins the clip cache key, so a change to that file renders every line again.
const NARRATE = process.env.NARRATE ?? '';
const NARRATE_CHECK = process.env.NARRATE_CHECK ?? '';
const keyFile = process.env.NARRATE_KEY_FILE ?? '';
const VOICE_KEY = VOICE && keyFile && fs.existsSync(keyFile) ? `${VOICE}:${crypto.createHash('sha1').update(fs.readFileSync(keyFile)).digest('hex').slice(0, 8)}` : VOICE;
// HQ=1: 2x-DPR CDP screencast instead of recordVideo, voice chain, -14 LUFS, variable pauses, room tone
const HQ = !!process.env.HQ;
const GAP = 550;
const GAP_IN = 380; // HQ: pause within a chapter
const GAP_OUT = 1000; // HQ: pause before a new chapter
// A step whose actions outlast its narration still shows its final state this long before the next step
const HOLD = 1200;
// FAST=1: no narration, one screenshot per step in out/frames, no video
const FAST = !!process.env.FAST;
// PLAN=1: render the narration, write the predicted out/narration.tsv and out/chapters.txt, no recording
const PLAN = !!process.env.PLAN;

type Method = { ran: number; caught?: number; broken?: number; brokenTests?: string[]; missed?: string[]; exitCode: number; mode?: string; fullReason?: string | null };
type Row = { scenario: string; change: string; files: string[]; full: Method; onlyChanged: Method; affected: Method };
const read = (...p: string[]) => fs.readFileSync(path.join(root, ...p), 'utf8');
const rows: Row[] = JSON.parse(read('results', 'summary.json'));
const row = (name: string) => rows.find((r) => r.scenario === name)!;
const sum = (f: (r: Row) => number, rs = rows) => rs.reduce((a, r) => a + f(r), 0);
const BROKEN = sum((r) => r.full.broken!);
const OC_CAUGHT = sum((r) => r.onlyChanged.caught!);
const AF_CAUGHT = sum((r) => r.affected.caught!);
const ocEmpty = rows.filter((r) => r.onlyChanged.ran === 0);
const ocEmptyBugs = ocEmpty.filter((r) => r.full.broken! > 0);
const afAll = rows.filter((r) => r.affected.ran === r.full.ran);
const TEST_CODE = ['test-edit', 'page-object', 'base-page'];
const APP = ['app-checkout', 'app-search', 'app-css'];
const run = (name: string) => JSON.parse(read('results', 'runs', 'controls', name, 'run.json'));
const out = (...p: string[]) => read('results', 'runs', ...p, 'stdout.txt').trim();

// The real `--list` output from a run, without the "Listing tests:" header
const LIST = out('app-checkout', 'affected').split('\n').filter((l) => /^ {2}\w+\.spec\.ts:/.test(l)).map((l) => l.trim());
const SPECS = [...new Set(LIST.map((l) => l.split(':')[0]))];
const TAG: Record<string, string> = Object.fromEntries(SPECS.map((f) => [f, /tag: '(@\w+)'/.exec(read('tests', f))![1]]));
const inSpec = (f: string) => LIST.filter((l) => l.startsWith(f + ':')).length;
const PAGES = fs.readdirSync(path.join(root, 'tests', 'pages')).sort();
const extendsBase = PAGES.filter((f) => read('tests', 'pages', f).includes('extends BasePage'));
const CONFIG = read('playwright.config.ts');
const MAP = read('e2e-map.yml').trim();
const WORKFLOW = read('.github', 'workflows', 'playwright.yml');
const CI = read('results', 'ci', 'pr-1.txt').split('\n').filter((l) => !l.startsWith('#')).join('\n').trim();
const CHECKOUT_SPEC = read('tests', 'checkout.spec.ts');
const SEARCH_JS = read('app', 'search.js');
const PRODUCTS = [...SEARCH_JS.matchAll(/name: '([^']+)', price: ([\d.]+)/g)].map((m) => ({ name: m[1], price: Number(m[2]) }));
const COUPON = Number(/SAVE10: ([\d.]+)/.exec(read('app', 'checkout.js'))![1]);
const PW = JSON.parse(read('package.json')).devDependencies['@playwright/test'];
// One scenario as a diff: the changed line before and after its edit
const diff = (name: string) => {
  const { file, find, replace } = scenarios.find((s: { name: string }) => s.name === name).edits[0];
  const line = read(file).split('\n').find((l) => l.includes(find))!;
  return { file, text: [`- ${line}`, ...line.replace(find, replace).split('\n').map((l: string) => `+ ${l}`)].join('\n') };
};
const shot = (name: string) => 'data:image/png;base64,' + fs.readFileSync(path.join(here, 'assets', `${name}.png`)).toString('base64');
const BOX: Record<string, number[]> = JSON.parse(fs.readFileSync(path.join(here, 'assets', 'boxes.json'), 'utf8'));
const box = (key: string) => { if (!BOX[key]) throw new Error('no box ' + key); return BOX[key]; };
const pen = PRODUCTS.find((p) => p.name === 'Fountain pen')!;
const couponTest = CHECKOUT_SPEC.slice(CHECKOUT_SPEC.indexOf("test('applies a coupon'"), CHECKOUT_SPEC.indexOf("test('places an order'"));

// Every number the narration says, checked against the data before recording
const SPOKEN: [string, number, number][] = [
  ['pull requests', rows.length, 8],
  ['pull requests with a bug', rows.filter((r) => r.full.broken! > 0).length, 7],
  ['tests', LIST.length, 12],
  ['spec files', SPECS.length, 4],
  ['broken tests', BROKEN, 27],
  ['only-changed caught', OC_CAUGHT, 13],
  ['only-changed missed', BROKEN - OC_CAUGHT, 14],
  ['only-changed ran 0', ocEmpty.length, 5],
  ['only-changed ran 0, exit 0', ocEmpty.filter((r) => r.onlyChanged.exitCode === 0 && out(r.scenario, 'only-changed') === '').length, 5],
  ['ran 0 with a bug', ocEmptyBugs.length, 4],
  ['ran 0 with a bug: fewest broken', Math.min(...ocEmptyBugs.map((r) => r.full.broken!)), 1],
  ['ran 0 with a bug: most broken', Math.max(...ocEmptyBugs.map((r) => r.full.broken!)), 9],
  ['affected caught', AF_CAUGHT, 27],
  ['affected ran', sum((r) => r.affected.ran), 67],
  ['full ran', sum((r) => r.full.ran), 96],
  ['only-changed ran', sum((r) => r.onlyChanged.ran), 17],
  ['affected: bug PRs that exited 1', rows.filter((r) => r.full.broken! > 0 && r.affected.exitCode === 1).length, 7],
  ['search tests', inSpec('search.spec.ts'), 3],
  ['cart tests', inSpec('cart.spec.ts'), 3],
  ['checkout tests', inSpec('checkout.spec.ts'), 4],
  ['smoke tests', inSpec('smoke.spec.ts'), 2],
  ['page objects that extend the base page', extendsBase.length, PAGES.length - 1],
  ['smoke spec imports no page object', Number(!read('tests', 'smoke.spec.ts').includes('./pages/')), 1],
  ['workers', Number(/workers: (\d+)/.exec(CONFIG)![1]), 4],
  ['retries in the config', Number(/retries/.test(CONFIG)), 0],
  ['test-code changes', TEST_CODE.filter((n) => row(n).files[0].startsWith('tests/')).length, 3],
  ['app changes', APP.filter((n) => row(n).files[0].startsWith('app/')).length, 3],
  ['test-edit only-changed ran', row('test-edit').onlyChanged.ran, 3],
  ['page-object only-changed ran', row('page-object').onlyChanged.ran, 4],
  ['base-page only-changed ran', row('base-page').onlyChanged.ran, 10],
  ['test-code changes: all caught', TEST_CODE.filter((n) => row(n).onlyChanged.caught === row(n).full.broken).length, 3],
  ['app changes: only-changed ran', sum((r) => r.onlyChanged.ran, APP.map(row)), 0],
  ['app-checkout broken', row('app-checkout').full.broken!, 1],
  ['app-search broken', row('app-search').full.broken!, 2],
  ['app-css broken', row('app-css').full.broken!, 2],
  ['config broken', row('config').full.broken!, 9],
  ['config only-changed ran', row('config').onlyChanged.ran, 0],
  ['docs broken', row('docs').full.broken!, 0],
  ['app-checkout full exit', row('app-checkout').full.exitCode, 1],
  ['app-checkout only-changed exit', row('app-checkout').onlyChanged.exitCode, 0],
  ['grep control exit', run('grep-no-match').exitCode, 1],
  ['only-changed no-change control exit', run('only-changed-no-change').exitCode, 0],
  ['coupon percent', COUPON * 100, 10],
  ['test-edit affected ran', row('test-edit').affected.ran, 5],
  ['page-object affected ran', row('page-object').affected.ran, 6],
  ['app-checkout affected ran', row('app-checkout').affected.ran, 6],
  ['docs affected ran', row('docs').affected.ran, 2],
  ['PRs that ran all 12', afAll.length, 4],
  ['full runs for a trigger', rows.filter((r) => r.affected.fullReason === 'global_trigger').length, 2],
  ['full runs for an unmapped file', rows.filter((r) => r.affected.fullReason === 'unmapped_paths').length, 1],
  ['app-search affected ran all', Number(row('app-search').affected.ran === 12 && row('app-search').affected.mode === 'selected'), 1],
  ['app-search: products shown in the bug', Number(/slice\(0, (\d)\)/.exec(diff('app-search').text)![1]), 3],
  ['fountain pen position', PRODUCTS.indexOf(pen) + 1, 4],
  ['fountain pen price', pen.price, 24],
  ['app-css: checkout tests broken', row('app-css').full.brokenTests!.filter((t) => t.startsWith('checkout.spec.ts')).length, 2],
  ['app-css caught', row('app-css').affected.caught!, 2],
  ['PR 1 selected', Number(/"selected": (\d+)/.exec(CI)![1]), 6],
  ['PR 1 total', Number(/"total": (\d+)/.exec(CI)![1]), 12],
  ['PR 1 passed', Number(/(\d+) passed/.exec(CI)![1]), 5],
  ['PR 1 failed', Number(/(\d+) failed/.exec(CI)![1]), 1],
];
for (const [what, got, said] of SPOKEN) if (got !== said) throw new Error(`narration says ${said} for ${what}, data has ${got}`);
const checks: [string, boolean][] = [
  ['Playwright 1.65.1', PW === '1.65.1'],
  ['app-search breaks a search test and applies a coupon', row('app-search').full.brokenTests!.join() === 'checkout.spec.ts › applies a coupon,search.spec.ts › lists every product'],
  ['applies a coupon adds the fountain pen with SAVE10', couponTest.includes("add('Fountain pen')") && couponTest.includes("applyCoupon('SAVE10')")],
  ['expected £21.60 = 24 less 10%, received £23.90 = 24 less 0.10', (pen.price * (1 - COUPON)).toFixed(2) === '21.60' && (pen.price - COUPON).toFixed(2) === '23.90' && CI.includes('Expected: "£21.60"') && CI.includes('Received: "£23.90"')],
  ['coupon bug takes off pounds', diff('app-checkout').text.includes('+   return subtotal - (coupons[coupon] ?? 0);')],
  ['config bug turns off JavaScript', diff('config').text.includes('javaScriptEnabled: false')],
  ['grep control prints No tests found', out('controls', 'grep-no-match') === 'Error: No tests found'],
  ['no-change control prints nothing', out('controls', 'only-changed-no-change') === ''],
  ['PR 1 failed test is applies a coupon', /✘ .*applies a coupon/.test(CI)],
  ['the map: search code selects 3 tags', MAP.includes('paths: ["app/search.js", "tests/pages/search-page.ts"]\n    tags: ["@search", "@cart", "@checkout"]')],
  ['the map: styles.css is not mapped', !MAP.includes('styles.css')],
  ['the workflow: fetch-depth 0 and rm -f result.json', WORKFLOW.includes('fetch-depth: 0') && WORKFLOW.includes('rm -f result.json')],
  ['the tests reach the app over HTTP', /baseURL: `http:\/\/localhost/.test(CONFIG) && !fs.readdirSync(path.join(root, 'tests')).filter((f) => f.endsWith('.ts')).some((f) => read('tests', f).includes('/app/'))],
];
for (const [what, ok] of checks) if (!ok) throw new Error(`narration says: ${what}`);

function speech(text: string) {
  if (FAST) return { wav: '', seconds: 0.3 };
  const dir = path.join(outDir, 'audio');
  fs.mkdirSync(dir, { recursive: true });
  const wav = path.join(dir, crypto.createHash('sha1').update(VOICE_KEY + SPEED + text).digest('hex').slice(0, 12) + '.wav');
  if (!fs.existsSync(wav)) {
    if (!NARRATE) throw new Error(`no clip for "${text}" and no NARRATE command`);
    execFileSync(NARRATE, [...(VOICE ? ['-v', VOICE] : []), '-s', SPEED, '-o', wav, text]);
  }
  const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav], { encoding: 'utf8' }));
  return { wav, seconds };
}

type Stage = (fn: string, ...args: unknown[]) => Promise<void>;
type Step = { ch?: string; cap: string; say: string; act?: (S: Stage, page: Page) => Promise<unknown> };

const scenarioTable = rows.map((r) => `${r.scenario.padEnd(13)}${r.files[0].padEnd(29)}${r.full.broken} broken`).join('\n');
const showScenarios = async (S: Stage) => {
  await S('clear');
  await S('term', 's', '8 pull requests · one commit each on top of main', 'blue');
  await S('code', 's', `${'scenario'.padEnd(13)}${'changed file'.padEnd(29)}full suite\n\n${scenarioTable}`);
};
const caughtBar = (S: Stage, r: Row, m: 'onlyChanged' | 'affected') =>
  S('bar', `${r.scenario} · ${r[m].ran} run`, r[m].caught, 10, r[m].caught === r.full.broken ? 'pass' : 'fail', `of ${r.full.broken}`);
const showMap = async (S: Stage) => {
  await S('clear');
  await S('term', 'm', 'e2e-map.yml', 'blue', 'dense fit');
  await S('code', 'm', MAP);
};
const showCi = async (S: Stage) => {
  await S('clear');
  await S('term', 'l', 'results/ci/pr-1.txt · job log, pull request #1', 'fail', 'dense');
  await S('code', 'l', CI);
};
const showWorkflow = async (S: Stage) => {
  await S('clear');
  await S('term', 'w', '.github/workflows/playwright.yml', 'blue', 'dense');
  await S('code', 'w', WORKFLOW.slice(WORKFLOW.indexOf('    steps:')).replace(/^ {4}/gm, ''));
};

const steps: Step[] = [
  {
    ch: 'The problem',
    cap: 'npx playwright test --only-changed',
    say: 'Playwright can run only the tests a pull request changed, with one flag. Only changed. On a big suite, that sounds like free time back.',
    act: (S) => S('card', '<h1>--only-changed</h1><h2>run only the tests a pull request touched</h2><h2 id="h2"></h2>'),
  },
  {
    cap: '8 pull requests · 7 bugs · 27 broken tests',
    say: 'So I tested it. Eight pull requests against a twelve test suite. Seven of them add a bug, and together, the bugs break twenty-seven tests on the full suite.',
    act: (S) => S('append', '#h2', '<span class="m">8 pull requests · 7 bugs ·</span> <span class="r">27 broken tests</span>'),
  },
  {
    cap: '--only-changed caught 13 of 27',
    say: 'Only changed caught thirteen of the twenty-seven.',
    act: async (S) => {
      await S('clear');
      await S('card', '<h1>Caught, of 27 broken tests</h1><div class="cols" id="cols"><div class="col"><b class="r">13 of 27</b><span>--only-changed</span></div></div>');
    },
  },
  {
    cap: '5 of 8 pull requests: 0 tests run, exit 0',
    say: 'In five of the eight pull requests, it ran no tests at all, printed nothing, and exited zero. Four of those five had a real bug.',
    act: (S) => S('append', '#cols .col span', '<br>5 pull requests: 0 run, exit 0<br>4 of them had a bug'),
  },
  {
    cap: 'playwright-affected: 27 of 27 caught, 67 tests run of 96',
    say: 'Then I wrote a map for playwright affected, a tool I maintain. It caught all twenty-seven, and ran sixty-seven tests, where the full suite ran ninety-six.',
    act: (S) => S('append', '#cols', '<div class="col"><b class="g">27 of 27</b><span>playwright-affected, with a map<br>67 tests run · full suite: 96</span></div>'),
  },
  {
    cap: 'In this video',
    say: 'In this video: the setup, the built in flag, and why it ran nothing. Then a map that sends app files to tags, the same bug in GitHub Actions, and what I would do.',
    act: async (S) => {
      await S('clear');
      await S('card', '<h1>In this video</h1><ul><li><b>1</b>the setup: a shop, 12 tests, 8 pull requests</li><li><b>2</b>--only-changed, and why it ran nothing</li><li><b>3</b>a map: app files to tags</li><li><b>4</b>the same bug in GitHub Actions</li><li><b>5</b>what I would do</li></ul>');
    },
  },

  {
    ch: 'The setup',
    cap: 'A small shop · 12 tests in 4 spec files',
    say: 'Here is the setup. A small shop with search, a cart, and a checkout. Twelve tests, in four spec files.',
    act: async (S) => {
      await S('clear');
      await S('term', 't', 'npx playwright test --list', 'pass');
      await S('code', 't', LIST.join('\n') + `\n\nTotal: ${LIST.length} tests in ${SPECS.length} files`);
    },
  },
  {
    cap: 'One tag per spec file: @search 3 · @cart 3 · @checkout 4 · @smoke 2',
    say: 'Each spec file has one tag. Search, cart, and checkout have three, three, and four tests. Smoke has two.',
    act: async (S) => {
      await S('clear');
      await S('term', 'g', 'tests/ · one tag per file', 'blue', 'big');
      await S('code', 'g', SPECS.map((f) => `${f.padEnd(18)}${TAG[f].padEnd(11)}${inSpec(f)} tests`).join('\n'));
    },
  },
  {
    cap: 'Page objects in tests/pages/ · all extend base-page.ts',
    say: 'The search, cart, and checkout specs use page objects. Every page object extends one base page. The smoke spec uses no page object.',
    act: async (S) => {
      await S('term', 'p', 'tests/pages/', 'blue', 'big');
      await S('code', 'p', PAGES.map((f) => (extendsBase.includes(f) ? `${f.padEnd(18)}extends BasePage` : f)).join('\n'));
      await S('mark', 'p', 'base-page.ts');
    },
  },
  {
    cap: 'The tests reach the shop over HTTP',
    say: 'Playwright starts the shop with web server, and the tests reach it over H T T P. Remember that. It matters in a minute.',
    act: async (S) => {
      await S('clear');
      await S('term', 'c', 'playwright.config.ts', 'blue');
      await S('code', 'c', CONFIG.slice(CONFIG.indexOf('export default')));
      await S('mark', 'c', 'baseURL');
      await S('mark', 'c', 'webServer');
    },
  },
  {
    cap: `@playwright/test ${PW} · Chromium · 4 workers · no retries`,
    say: 'Playwright one sixty-five point one, Chromium only, four workers, and no retries.',
    act: (S) => S('mark', 'c', 'workers'),
  },
  {
    cap: '8 pull requests, one commit each on top of main',
    say: 'Each scenario is one commit on top of main, like a small pull request. Here are the eight.',
    act: showScenarios,
  },
  {
    cap: '3 change the test code',
    say: 'Three change the test code. A spec, a page object, and the base page.',
    act: async (S) => { for (const n of TEST_CODE) await S('mark', 's', n); },
  },
  {
    cap: '3 change the app · 1 the config · 1 only the README',
    say: 'Three change the app. One changes the Playwright config. And one changes only the readme, with no bug.',
    act: async (S) => { for (const n of [...APP, 'config', 'docs']) await S('mark', 's', n); },
  },
  {
    cap: 'Each pull request ran 3 ways',
    say: 'Each pull request ran three ways. The full suite, only changed, and playwright affected. A broken test is one that failed on the full suite. Caught means the method ran it, and saw it fail.',
    act: async (S) => {
      await S('clear');
      await S('card', '<h1>Each pull request, 3 ways</h1><ul><li><b>1</b>the full suite</li><li><b>2</b>--only-changed</li><li><b>3</b>playwright-affected</li></ul><p>broken = failed on the full suite · caught = the method ran it and saw it fail</p>');
    },
  },

  {
    ch: 'Option 1: --only-changed',
    cap: 'npx playwright test --only-changed=origin/main',
    say: 'Option one is built in. Pass only changed, with a git ref, and Playwright runs the test files that changed since that ref.',
    act: async (S) => {
      await S('clear');
      await S('term', 'a', 'your terminal', 'pass', 'big');
      await S('type', 'a', 'npx playwright test --only-changed=origin/main');
    },
  },
  {
    cap: '... plus the test files that import a changed file',
    say: 'Plus any test file that imports a changed file. It follows the imports, so a page object change selects the specs that use it.',
  },
  {
    cap: 'In GitHub Actions: fetch-depth: 0, so the base branch is there',
    say: 'In GitHub Actions, check out the full history, so the base branch is there to compare against.',
    act: async (S) => {
      await S('clear');
      await S('term', 'y', 'a pull request workflow', 'blue', 'big');
      await S('code', 'y', '- uses: actions/checkout@v7\n  with:\n    fetch-depth: 0\n- run: npx playwright test --only-changed=origin/$GITHUB_BASE_REF');
      await S('mark', 'y', 'fetch-depth: 0');
    },
  },
  {
    cap: 'Test code changes: 3, 4 and 10 tests run, every broken test caught',
    say: 'Here are the results. The three test code changes worked. The spec edit ran three tests, the page object ran four, and the base page ran ten. Every broken test was caught.',
    act: async (S) => {
      await S('clear');
      await S('chart', '--only-changed: broken tests caught', 'per pull request · tests run · caught of broken · from results/summary.json');
      for (const n of TEST_CODE) await caughtBar(S, row(n), 'onlyChanged');
    },
  },
  {
    cap: 'The 3 app changes: 0 tests run',
    say: 'The three app changes ran nothing. Zero tests, against one, two, and two broken.',
    act: async (S) => { for (const n of APP) await caughtBar(S, row(n), 'onlyChanged'); },
  },
  {
    cap: 'The config change: 0 tests run · 9 broken',
    say: 'The config change ran nothing too, and it broke nine of the twelve tests.',
    act: (S) => caughtBar(S, row('config'), 'onlyChanged'),
  },
  {
    cap: '13 of 27 caught · 14 missed',
    say: 'In total, thirteen of twenty-seven. It missed fourteen.',
  },

  {
    ch: 'Why it ran nothing',
    cap: 'It follows imports. The specs import nothing from app/',
    say: 'Why? Only changed follows imports. The checkout spec imports the test library, and two page objects. Nothing from the app folder.',
    act: async (S) => {
      await S('clear');
      await S('term', 'i', 'tests/checkout.spec.ts', 'blue', 'big');
      await S('code', 'i', CHECKOUT_SPEC.split('\n').slice(0, 3).join('\n'));
      await S('mark', 'i', "from '@playwright/test'");
      await S('mark', 'i', './pages/search-page');
      await S('mark', 'i', './pages/checkout-page');
    },
  },
  {
    cap: 'The browser loads the app over HTTP. No import links them.',
    say: 'The browser loads the app code over H T T P. No import links a test to it, so a change in the app selects no test file. That is the normal shape of an end to end suite.',
  },
  {
    cap: 'The config change: JavaScript off for every test · 9 broken · 0 run',
    say: 'The config is the same. The config change turns off JavaScript for every test, and broke nine of them. No test imports the config, so it selected nothing.',
    act: async (S) => {
      const d = diff('config');
      await S('clear');
      await S('term', 'd', `config · ${d.file}`, 'fail', 'big');
      await S('code', 'd', d.text);
      await S('mark', 'd', 'javaScriptEnabled: false');
    },
  },
  {
    cap: 'app/checkout.js: the coupon comes off as pounds, not percent',
    say: 'Here is one pull request with a bug in the checkout code. The coupon should take ten percent off. Now it takes off ten pence.',
    act: async (S) => {
      const d = diff('app-checkout');
      await S('clear');
      await S('term', 'd', `app-checkout · ${d.file}`, 'fail', 'big');
      await S('code', 'd', d.text);
      await S('mark', 'd', '+ ');
    },
  },
  {
    cap: 'Full suite: applies a coupon failed · exit 1',
    say: 'On the full suite, the coupon test failed, and the run exited one.',
    act: async (S) => {
      await S('clear');
      await S('term', 'f', 'full suite · app-checkout', 'fail');
      await S('type', 'f', 'npx playwright test');
      await S('code', 'f', out('app-checkout', 'full').split('\n').slice(-3).join('\n') + `\n\nexit ${row('app-checkout').full.exitCode}`);
      await S('mark', 'f', 'exit 1');
    },
  },
  {
    cap: '--only-changed: no output · exit 0',
    say: 'With only changed, the run printed nothing at all, and exited zero. A green check, on a pull request with a bug.',
    act: async (S) => {
      await S('term', 'o', '--only-changed · app-checkout', 'fail');
      await S('type', 'o', 'npx playwright test --only-changed=main');
      await S('code', 'o', `\n(no output)\n\nexit ${row('app-checkout').onlyChanged.exitCode}`);
      await S('mark', 'o', 'exit 0');
    },
  },
  {
    cap: '4 of 8 pull requests: a bug that broke 1 to 9 tests, and exit 0',
    say: 'That happened in four of the eight pull requests. Each one had a bug that broke between one and nine tests, and each one passed.',
    act: async (S) => {
      await S('clear');
      await S('chart', '--only-changed: pull requests with a bug and 0 tests run', 'tests broken on the full suite · every one exited 0');
      for (const r of ocEmptyBugs) await S('bar', `${r.scenario} · ${r.onlyChanged.ran} run`, r.full.broken, 10, 'fail', `exit ${r.onlyChanged.exitCode}`);
    },
  },
  {
    cap: '--grep with no match: Error: No tests found · exit 1',
    say: 'Compare that with grep. A grep that matches no test prints, no tests found, and exits one. So an empty run can fail.',
    act: async (S) => {
      await S('clear');
      await S('term', 'g', 'control on main · --grep', 'pass');
      await S('type', 'g', 'npx playwright test --grep no-test-has-this-title');
      await S('code', 'g', `${out('controls', 'grep-no-match')}\n\nexit ${run('grep-no-match').exitCode}`);
      await S('mark', 'g', 'exit 1');
    },
  },
  {
    cap: '--only-changed with no change: no output · exit 0',
    say: 'Only changed with no change at all printed nothing, and exited zero. An empty selection is a pass.',
    act: async (S) => {
      await S('term', 'n', 'control on main · --only-changed', 'fail');
      await S('type', 'n', 'npx playwright test --only-changed=HEAD');
      await S('code', 'n', `\n(no output)\n\nexit ${run('only-changed-no-change').exitCode}`);
      await S('mark', 'n', 'exit 0');
    },
  },
  {
    cap: 'The Playwright docs: a heuristic. Run it first, then the full suite.',
    say: 'The Playwright docs call only changed a heuristic that might miss tests. Their example runs it first, for fast feedback, and then runs the full suite. Used that way, the full suite still runs what it skips. Used alone, it missed fourteen of twenty-seven here.',
    act: async (S) => {
      await S('clear');
      await S('card', '<blockquote>--only-changed is a heuristic that might miss tests.<br>Run it first for fast feedback, then the full suite.</blockquote><div class="src">playwright.dev/docs/ci · paraphrased</div><h2 class="r">Used alone here: 14 of 27 broken tests missed</h2>');
    },
  },

  {
    ch: 'Option 2: a map',
    cap: 'playwright-affected: changed files → tags → one --grep',
    say: 'Option two is a map. Playwright affected maps each file a pull request touches to tags, and gives Playwright one grep. When it cannot decide, it runs the full suite.',
    act: showMap,
  },
  {
    cap: 'Each changed file: the first match decides',
    say: 'Each changed file goes through five checks in order, and the first match decides.',
  },
  {
    cap: '1. full_run_triggers → the full suite',
    say: 'One. Full run triggers. The config, the lockfile, the map itself, the base page, the server, and the workflows. Any of these runs everything.',
    act: async (S) => { await S('mark', 'm', 'full_run_triggers:'); await S('mark', 'm', 'playwright.config.ts'); await S('mark', 'm', 'tests/pages/base-page.ts'); },
  },
  {
    cap: '2. A changed spec file selects itself',
    say: 'Two. A changed spec file selects itself. That one is built in.',
    act: (S) => S('mark', 'm', 'test_dir: tests'),
  },
  {
    cap: '3. ignore_paths → skipped',
    say: 'Three. Ignore paths. Markdown, scripts, and results are skipped.',
    act: (S) => S('mark', 'm', 'ignore_paths:'),
  },
  {
    cap: '4. mappings: app/checkout.js → @checkout',
    say: 'Four. Mappings. Each app file and its page object map to the tags of the tests that use them. Checkout code goes to the checkout tests.',
    act: async (S) => { await S('mark', 'm', 'paths: ["app/checkout.js"'); await S('mark', 'm', 'tags: ["@checkout"]'); },
  },
  {
    cap: 'app/search.js → @search, @cart, @checkout',
    say: 'Search code goes to search, cart, and checkout. The cart and checkout tests add items through the search page, so they depend on it too.',
    act: async (S) => { await S('mark', 'm', '# cart and checkout'); await S('mark', 'm', 'paths: ["app/search.js"'); await S('mark', 'm', 'tags: ["@search", "@cart", "@checkout"]'); },
  },
  {
    cap: '5. unmapped_behavior: full',
    say: 'Five. Anything the map does not know runs the full suite. That is the safety net.',
    act: (S) => S('mark', 'm', 'unmapped_behavior: full'),
  },
  {
    cap: 'always_run_tags: @smoke in every selection',
    say: 'And always run tags adds the two smoke tests to every selection.',
    act: (S) => S('mark', 'm', 'always_run_tags'),
  },
  {
    cap: 'List the tests, select, then pass the grep to Playwright',
    say: 'To run it, list the tests as JSON, run the select command, and hand its pattern to Playwright.',
    act: async (S) => {
      await S('clear');
      await S('term', 'r', 'your terminal', 'pass', 'dense');
      await S('type', 'r', 'PLAYWRIGHT_JSON_OUTPUT_NAME=list.json npx playwright test --list --reporter=json > /dev/null');
      await S('type', 'r', 'npx playwright-affected select --config e2e-map.yml --base origin/main --list list.json --out result.json');
      await S('type', 'r', "GREP=$(jq -r '.grep // empty' result.json)");
      await S('type', 'r', 'npx playwright test ${GREP:+--grep "$GREP"}');
    },
  },
  {
    cap: 'mode: full → grep: null → the full suite',
    say: 'When the result says mode full, there is no grep, and the same command runs every test.',
    act: (S) => S('mark', 'r', 'GREP=$('),
  },

  {
    ch: 'The map results',
    cap: '27 of 27 caught · every pull request with a bug exited 1',
    say: 'Here are the same eight pull requests with the map. Every bug was caught. Twenty-seven of twenty-seven, and every pull request with a bug exited one.',
    act: async (S) => {
      await S('clear');
      await S('chart', 'playwright-affected: broken tests caught', 'per pull request · tests run · caught of broken · from results/summary.json');
      for (const r of rows.filter((x) => x.full.broken)) await caughtBar(S, r, 'affected');
    },
  },
  {
    cap: 'Spec edit: 5 tests · page object: 6 · checkout code: 6',
    say: 'The spec edit ran five tests. The page object and the checkout code ran six each. That is the affected tests, plus the two smoke tests.',
    act: async (S) => {
      await S('clear');
      await S('chart', 'Tests run per pull request', 'playwright-affected · of 12');
      for (const n of ['test-edit', 'page-object', 'app-checkout']) await S('bar', n, row(n).affected.ran, 12, 'pass', 'of 12');
    },
  },
  {
    cap: 'README only: the 2 smoke tests',
    say: 'The readme change ran just the two smoke tests.',
    act: (S) => S('bar', 'docs', row('docs').affected.ran, 12, 'pass', 'of 12'),
  },
  {
    cap: '4 pull requests ran all 12',
    say: 'Four pull requests ran all twelve. Two hit a full run trigger, the base page and the config. One edited the style sheet, which nobody mapped. And search code selects all four tags.',
    act: async (S) => {
      const why: Record<string, string> = { global_trigger: 'trigger', unmapped_paths: 'unmapped' };
      for (const r of afAll) await S('bar', `${r.scenario} · ${r.affected.fullReason ? why[r.affected.fullReason] : 'every tag'}`, r.affected.ran, 12, 'warn', 'of 12');
    },
  },
  {
    cap: 'Tests run across 8 pull requests: 67 · full suite: 96',
    say: 'Across the eight pull requests, the map ran sixty-seven tests. The full suite ran ninety-six. Only changed ran seventeen, and missed fourteen broken tests.',
    act: async (S) => {
      await S('clear');
      await S('chart', 'Tests run across 8 pull requests', `beside each name: broken tests caught, of ${BROKEN}`);
      await S('bar', `full suite · ${BROKEN}/${BROKEN}`, sum((r) => r.full.ran), 100, 'muted', 'run');
      await S('bar', `the map · ${AF_CAUGHT}/${BROKEN}`, sum((r) => r.affected.ran), 100, 'pass', 'run');
      await S('bar', `--only-changed · ${OC_CAUGHT}/${BROKEN}`, sum((r) => r.onlyChanged.ran), 100, 'fail', 'run');
    },
  },
  {
    cap: 'app/search.js: show only the first 3 products',
    say: 'Two rows are worth a closer look. The search change shows only the first three products.',
    act: async (S) => {
      const d = diff('app-search');
      await S('clear');
      await S('term', 'd', `app-search · ${d.file}`, 'fail');
      await S('code', 'd', d.text.replace(/^([-+]) +/gm, '$1 '));
      await S('mark', 'd', 'slice(0, 3)');
      await S('term', 'b', 'app-search · broken on the full suite', 'fail');
      await S('code', 'b', row('app-search').full.brokenTests!.join('\n'));
    },
  },
  {
    cap: 'applies a coupon adds the Fountain pen: the 4th product',
    say: 'It broke a search test, and a checkout test. Applies a coupon adds the fountain pen, the fourth product. With three on the page, it is not there to add.',
    act: (S) => S('mark', 'b', 'applies a coupon'),
  },
  {
    cap: 'Map search code to @search alone, and you miss it',
    say: 'A map that sent search code to the search tests alone would have missed it. The map is only as good as what you know about the tests.',
  },
  {
    cap: 'app/styles.css: not mapped → full suite → 2 of 2 caught',
    say: 'The stylesheet change hid the place order button. Nobody mapped the stylesheet, so it ran the full suite, and caught both broken checkout tests.',
    act: async (S) => {
      const d = diff('app-css');
      await S('clear');
      await S('term', 'd', `app-css · ${d.file}`, 'fail', 'big');
      await S('code', 'd', d.text);
      await S('mark', 'd', '#place-order');
      await S('term', 'b', 'app-css · playwright-affected', 'pass', 'big');
      await S('code', 'b', `mode: ${row('app-css').affected.mode}\nreason: ${row('app-css').affected.fullReason}\n\n${row('app-css').affected.ran} run · ${row('app-css').affected.caught} of ${row('app-css').full.broken} caught`);
    },
  },

  {
    ch: 'In GitHub Actions',
    cap: 'On a pull request: select, then run · on main: the full suite',
    say: 'Here is the workflow in the repository. On a pull request, it selects the affected tests and runs them. On main, there is no selection, so it runs the full suite.',
    act: async (S) => { await showWorkflow(S); await S('mark', 'w', "if: github.event_name == 'pull_request'"); },
  },
  {
    cap: 'fetch-depth: 0 · rm -f result.json',
    say: 'It fetches the full history, so select can compare against the base branch. And it deletes any old result file first, so a later step never reads a stale selection.',
    act: async (S) => { await S('mark', 'w', 'fetch-depth: 0'); await S('mark', 'w', 'rm -f result.json'); },
  },
  {
    cap: 'jq prints the mode, the reason and the counts in the job log',
    say: 'This line prints the mode, the reason for a full run, and the counts, in the job log. A reviewer can see what ran, and why.',
    act: (S) => S('mark', 'w', "jq '{mode"),
  },
  {
    cap: 'Pull request #1: the coupon bug, in GitHub Actions',
    say: 'The repository has the coupon bug open as pull request one, and it ran for real in GitHub Actions.',
    act: async (S) => { await S('clear'); await S('shot', shot('gh-run'), 'github.com · workflow run #2 (ID 46187146156) · pull request #1', 'wide'); await S('ring', box('gh-run.trigger'), 'warn'); },
  },
  {
    cap: 'Status: Failure',
    say: 'The run failed, as it should.',
    act: (S) => S('ring', box('gh-run.status'), 'fail'),
  },
  {
    cap: 'select chose 6 of 12 tests',
    say: 'In the job log, select chose six of twelve tests. The checkout tests, and the two smoke tests.',
    act: async (S) => { await showCi(S); await S('mark', 'l', 'playwright-affected: selected'); },
  },
  {
    cap: 'applies a coupon · expected £21.60 · received £23.90',
    say: 'And applies a coupon failed. The fountain pen costs twenty-four pounds. Ten percent off should give twenty-one pounds sixty. The page showed twenty-three pounds ninety.',
    act: async (S) => { await S('mark', 'l', 'Expected: "£21.60"'); await S('mark', 'l', 'Received: "£23.90"'); },
  },
  {
    cap: '1 failed · 5 passed · the check is red',
    say: 'One failed, five passed, and the job failed. The pull request check is red.',
    act: async (S) => { await S('mark', 'l', '1 failed'); await S('mark', 'l', '5 passed'); },
  },

  {
    ch: 'Limits',
    cap: 'One 12-test suite, and a map written with the whole app in view',
    say: 'Now the limits. This is one twelve test suite, with one tag per spec file. I wrote the map knowing the whole app. A real map starts smaller, so more pull requests run the full suite.',
    act: async (S) => {
      await S('clear');
      await S('card', '<h1>Limits</h1><ul id="lim"><li><b>-</b>one 12-test suite, one tag per spec file<span>a map written with the whole app in view</span></li></ul>');
    },
  },
  {
    cap: 'Each scenario changes one file',
    say: 'Each scenario changes one file. Larger pull requests touch more mappings, and any file the map does not know runs the full suite.',
    act: (S) => S('append', '#lim', '<li><b>-</b>each scenario changes one file<span>larger pull requests touch more of the map</span></li>'),
  },
  {
    cap: 'Wall times not compared',
    say: 'And I did not compare wall times. The matrix ran once, and each run is mostly browser and server start up.',
    act: (S) => S('append', '#lim', '<li><b>-</b>wall times not compared<span>one run each, mostly browser and server start-up</span></li>'),
  },

  {
    ch: 'Try it',
    cap: 'Clone it and run all 8 scenarios',
    say: 'To try it, clone the repository, install, and run measure. It runs all eight scenarios three ways, and writes the results folder again.',
    act: async (S) => {
      await S('clear');
      await S('term', 'a', 'your terminal', 'pass', 'big');
      await S('type', 'a', 'git clone https://github.com/qa-gary-parker/poc-playwright-affected-tests-pr');
      await S('type', 'a', 'npm ci && npx playwright install chromium');
      await S('type', 'a', 'npm run measure');
    },
  },
  {
    cap: 'Every number here: results/summary.json and results/runs/',
    say: 'Every number in this video comes from those runs. Here is the checkout bug with only changed. Zero run, one missed, exit zero.',
    act: async (S) => {
      const r = row('app-checkout');
      await S('clear');
      await S('term', 'j', 'results/summary.json · app-checkout', 'blue');
      await S('code', 'j', JSON.stringify({ scenario: r.scenario, change: r.change, full: { ran: r.full.ran, broken: r.full.broken, exitCode: r.full.exitCode }, onlyChanged: { ran: r.onlyChanged.ran, caught: r.onlyChanged.caught, missed: r.onlyChanged.missed, exitCode: r.onlyChanged.exitCode } }, null, 2));
      await S('mark', 'j', '"missed"');
    },
  },

  {
    ch: 'What to do',
    cap: '1. Never use --only-changed as the only run on a pull request',
    say: 'What would I do with this? One. Never use only changed as the only test run on a pull request. Run it first, for fast feedback, and then the full suite, as the docs show.',
    act: async (S) => {
      await S('clear');
      await S('card', '<h1>What I would do</h1><ul id="todo"><li><b>1</b>never --only-changed alone on a pull request<span>run it first, then the full suite</span></li></ul>');
    },
  },
  {
    cap: '2. Map the app to tags, keep unmapped_behavior: full',
    say: 'Two. For a selection you can trust on its own, map the app to tags, and keep unmapped files on the full suite.',
    act: (S) => S('append', '#todo', '<li><b>2</b>map the app to tags<span>unmapped_behavior: full</span></li>'),
  },
  {
    cap: '3. Config, lockfile, shared page objects, the map: full_run_triggers',
    say: 'Three. Put the config, the lockfile, shared page objects, and the map itself in the full run triggers.',
    act: (S) => S('append', '#todo', '<li><b>3</b>full_run_triggers for shared files<span>config · lockfile · base page · the map</span></li>'),
  },
  {
    cap: '4. Keep the full suite on main · shadow mode before blocking',
    say: 'Four. Keep the full suite on main, and on a schedule. And before you make selection blocking, run it in shadow mode, next to the full suite. The playwright affected readme has the steps, and it is linked in the description.',
    act: (S) => S('append', '#todo', '<li><b>4</b>full suite on main and on a schedule<span>shadow mode before selection blocks a merge</span></li>'),
  },
];

const END_SECONDS = 10;
const END_SAY = 'The shop, the tests, the map, every run, and the write-up are linked in the description.';

test('record the walkthrough', async ({ browser }, testInfo) => {
  const says = [...steps.map((s) => s.say), END_SAY];
  let lines = says.map(speech);
  if (NARRATE_CHECK && !FAST) {
    const tsv = path.join(outDir, 'narration-pre.tsv');
    fs.writeFileSync(tsv, says.map((s) => `0\t${s}`).join('\n') + '\n');
    execFileSync(NARRATE_CHECK, [tsv, path.join(outDir, 'audio'), VOICE, SPEED, '4'], { stdio: 'inherit' });
    lines = says.map(speech);
  }
  if (PLAN) {
    // The same timing as an HQ recording whose actions fit inside the narration
    let t = 0.4;
    const tsv: string[] = [];
    const chapters: string[] = [];
    for (const [i, step] of steps.entries()) {
      if (step.ch) chapters.push(`${chapters.length ? `${Math.floor(t / 60)}:${String(Math.floor(t) % 60).padStart(2, '0')}` : '0:00'} ${step.ch}`);
      tsv.push(`${t.toFixed(2)}\t${step.say}`);
      t += lines[i].seconds + (steps[i + 1]?.ch || i === steps.length - 1 ? GAP_OUT : GAP_IN) / 1000;
    }
    tsv.push(`${t.toFixed(2)}\t${END_SAY}`);
    fs.writeFileSync(path.join(outDir, 'narration.tsv'), tsv.join('\n') + '\n');
    fs.writeFileSync(path.join(outDir, 'chapters.txt'), chapters.join('\n') + '\n');
    console.log(`predicted ${(t + END_SECONDS).toFixed(1)} s\n${chapters.join('\n')}`);
    return;
  }
  const viewport = testInfo.project.use.viewport!;
  const context = await browser.newContext(HQ
    ? { viewport, deviceScaleFactor: 2 }
    : { viewport, recordVideo: { dir: testInfo.outputDir, size: viewport } });
  const page: Page = await context.newPage();
  const frames: { t: number; file: string }[] = [];
  const frameDir = path.join(outDir, 'hq-frames');
  let cdp: Awaited<ReturnType<typeof context.newCDPSession>> | undefined;
  if (HQ && !FAST) {
    fs.rmSync(frameDir, { recursive: true, force: true });
    fs.mkdirSync(frameDir, { recursive: true });
    cdp = await context.newCDPSession(page);
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      const file = path.join(frameDir, `${String(frames.length).padStart(6, '0')}.jpg`);
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
      frames.push({ t: metadata.timestamp! * 1000, file });
      cdp!.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
  }
  await page.goto('file://' + path.join(here, 'stage.html'));
  await page.evaluate(() => document.fonts.ready);
  const S: Stage = (fn, ...args) => page.evaluate(([f, a]) => (window as any).S[f as string](...(a as unknown[])), [fn, args] as const);

  if (cdp) await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: viewport.width, maxHeight: viewport.height, everyNthFrame: 1 });
  const start = Date.now();
  const at = () => (Date.now() - start) / 1000;
  const cues: { at: number; wav: string; say: string }[] = [];
  const chapters: string[] = [];
  let chapter = 0;
  if (FAST) {
    fs.rmSync(path.join(outDir, 'frames'), { recursive: true, force: true });
    fs.mkdirSync(path.join(outDir, 'frames'), { recursive: true });
  }
  await page.waitForTimeout(400);
  for (const [i, step] of steps.entries()) {
    if (step.ch) {
      await S('chapter', ++chapter, step.ch);
      const t = Math.floor(at());
      chapters.push(`${chapter === 1 ? '0:00' : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`} ${step.ch}`);
    }
    const began = Date.now();
    cues.push({ at: at(), wav: lines[i].wav, say: step.say });
    await S('caption', step.cap);
    await S('fresh');
    await step.act?.(S, page);
    const gap = HQ ? (steps[i + 1]?.ch || i === steps.length - 1 ? GAP_OUT : GAP_IN) : GAP;
    await page.waitForTimeout(Math.max(HOLD, lines[i].seconds * 1000 + gap - (Date.now() - began)));
    if (FAST) {
      await page.waitForTimeout(1000);
      await page.screenshot({ path: path.join(outDir, 'frames', `${String(i + 1).padStart(2, '0')}.png`) });
    }
  }
  await S('end', [
    ['write-up', 'garyparker.dev/blog/\nrun-only-affected-playwright-tests-pull-request'],
    ['source', 'github.com/qa-gary-parker/\npoc-playwright-affected-tests-pr'],
  ], `--only-changed: ${OC_CAUGHT} of ${BROKEN} broken tests caught · map: ${AF_CAUGHT} of ${BROKEN}, ${sum((r) => r.affected.ran)} of ${sum((r) => r.full.ran)} tests run`);
  cues.push({ at: at(), wav: lines[steps.length].wav, say: END_SAY });
  if (FAST) {
    await page.screenshot({ path: path.join(outDir, 'frames', 'end.png') });
    await context.close();
    return;
  }
  await page.waitForTimeout(END_SECONDS * 1000);
  const length = at();

  const webm = path.join(outDir, 'walkthrough.webm');
  let videoIn: string[];
  if (HQ) {
    await cdp!.send('Page.stopScreencast');
    await context.close();
    // Frames arrive only when the page changes: hold each until the next one.
    const list = frames.map((f, i) => {
      const end = i + 1 < frames.length ? frames[i + 1].t : start + length * 1000;
      return `file '${f.file}'\nduration ${(Math.max(1, end - Math.max(f.t, start)) / 1000).toFixed(4)}`;
    });
    const concat = path.join(frameDir, 'list.txt');
    fs.writeFileSync(concat, list.join('\n') + `\nfile '${frames[frames.length - 1].file}'\n`);
    const firstAt = Math.max(0, (frames[0].t - start) / 1000);
    videoIn = ['-f', 'concat', '-safe', '0', '-i', concat];
    if (firstAt > 0.01) videoIn = ['-itsoffset', firstAt.toFixed(3), ...videoIn];
  } else {
    const video = page.video()!;
    await context.close();
    await video.saveAs(webm);
    videoIn = ['-i', webm];
  }
  fs.writeFileSync(path.join(outDir, 'chapters.txt'), chapters.join('\n') + '\n');
  fs.writeFileSync(path.join(outDir, 'narration.tsv'), cues.map((c) => `${c.at.toFixed(2)}\t${c.say}`).join('\n') + '\n');

  const inputs = cues.flatMap((c) => ['-i', c.wav]);
  const delays = cues.map((c, i) => `[${i + 1}:a]adelay=${Math.round(c.at * 1000)}:all=1[a${i}]`).join(';');
  const mix = cues.map((_, i) => `[a${i}]`).join('');
  // HQ voice chain: rumble cut, less boxiness, presence, de-ess, gentle compression, faint room tone, -14 LUFS (YouTube)
  const voice = HQ
    ? 'highpass=f=80,equalizer=f=300:t=q:w=1:g=-2,equalizer=f=3500:t=q:w=1.2:g=2.5,deesser=i=0.4,acompressor=threshold=-20dB:ratio=3:attack=5:release=120:makeup=2'
    : 'anull';
  const room = HQ ? `;anoisesrc=colour=brown:amplitude=0.0035:sample_rate=48000:duration=${length.toFixed(3)},lowpass=f=3000[room]` : '';
  const voiceMix = `${mix}amix=inputs=${cues.length}:normalize=0:duration=longest,apad,${voice}`;
  const audio = HQ
    ? `${delays}${room};${voiceMix}[v];[v][room]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-14:TP=-1:LRA=11[aout]`
    : `${delays};${voiceMix},loudnorm=I=-16:TP=-1.5:LRA=11[aout]`;
  const video = HQ ? ['-vf', 'fps=30', '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', '-tune', 'stillimage'] : ['-c:v', 'libx264', '-crf', '20', '-preset', 'medium'];
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...videoIn, ...inputs,
    '-filter_complex', audio,
    '-map', '0:v', '-map', '[aout]', ...video, '-pix_fmt', 'yuv420p', '-r', '30',
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-t', length.toFixed(3), '-movflags', '+faststart', path.join(outDir, 'walkthrough.mp4')]);
  if (HQ) {
    const LIMIT = 'alimiter=limit=0.5:attack=3:release=60:level=false';
    // Second loudness pass: measure the mix, then apply linear gain to exactly -14 LUFS / -1 dBTP.
    const mp4 = path.join(outDir, 'walkthrough.mp4');
    const tmp = path.join(outDir, 'walkthrough.pre-loudnorm.mp4');
    fs.renameSync(mp4, tmp);
    const err = spawnSync('ffmpeg', ['-hide_banner', '-i', tmp, '-af', `${LIMIT},loudnorm=I=-14:TP=-1:LRA=11:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
    const m = JSON.parse(err.slice(err.lastIndexOf('{'), err.lastIndexOf('}') + 1));
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', tmp, '-c:v', 'copy', '-af',
      `${LIMIT},loudnorm=I=-14:TP=-1:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`,
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', mp4]);
    fs.rmSync(tmp);
  }
  console.log(`walkthrough.mp4 ${length.toFixed(1)} s, ${cues.length} lines, ${lines.reduce((a, l) => a + l.seconds, 0).toFixed(1)} s of speech`);
  console.log(chapters.join('\n'));
});
