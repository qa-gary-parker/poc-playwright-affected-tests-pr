// For each scenario: a temporary worktree with one commit on top of HEAD, then three runs against HEAD as the base.
// Raw output per run goes to results/runs/<scenario>/<variant>/; then scripts/summarize.mjs writes the summary.
import { spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';
import { scenarios } from './scenarios.mjs';

const git = (args, cwd = '.') => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
if (git(['status', '--porcelain', '--untracked-files=no'])) throw new Error('commit your changes first: the scenarios start from HEAD');
const base = git(['rev-parse', 'HEAD']);
const repo = process.cwd();
const tmpRoot = realpathSync(mkdtempSync(join(os.tmpdir(), 'affected-')));

function run(cmd, args, cwd, env = {}) {
  const started = Date.now();
  const res = spawnSync(cmd, args, { cwd, env: { ...process.env, CI: '', FORCE_COLOR: '0', ...env }, encoding: 'utf8' });
  return { exitCode: res.status, wallMs: Date.now() - started, out: res.stdout + res.stderr };
}

rmSync('results', { recursive: true, force: true });
for (const s of scenarios) {
  const wt = join(tmpRoot, s.name);
  git(['worktree', 'add', '--detach', wt, base]);
  symlinkSync(join(repo, 'node_modules'), join(wt, 'node_modules'));
  for (const e of s.edits) {
    const path = join(wt, e.file);
    const text = readFileSync(path, 'utf8');
    if (text.split(e.find).length !== 2) throw new Error(`${s.name}: "${e.find}" must appear once in ${e.file}`);
    writeFileSync(path, text.replace(e.find, e.replace));
  }
  git(['commit', '-qam', s.change], wt);

  const variants = {
    full: () => [run('npx', ['playwright', 'test', '--reporter=list,json'], wt, { PLAYWRIGHT_JSON_OUTPUT_NAME: 'report.json' })],
    'only-changed': () => [run('npx', ['playwright', 'test', `--only-changed=${base}`, '--reporter=list,json'], wt, { PLAYWRIGHT_JSON_OUTPUT_NAME: 'report.json' })],
    affected: () => {
      const list = run('npx', ['playwright', 'test', '--list', '--reporter=json'], wt, { PLAYWRIGHT_JSON_OUTPUT_NAME: 'list.json' });
      const select = run('npx', ['playwright-affected', 'select', '--config', 'e2e-map.yml', '--base', base, '--list', 'list.json', '--out', 'result.json'], wt);
      const grep = JSON.parse(readFileSync(join(wt, 'result.json'), 'utf8')).grep;
      const test = run('npx', ['playwright', 'test', ...(grep ? ['--grep', grep] : []), '--reporter=list,json'], wt, { PLAYWRIGHT_JSON_OUTPUT_NAME: 'report.json' });
      return [list, select, test];
    },
  };

  for (const [variant, fn] of Object.entries(variants)) {
    const dir = join('results/runs', s.name, variant);
    mkdirSync(dir, { recursive: true });
    for (const f of ['report.json', 'result.json']) rmSync(join(wt, f), { force: true });
    const steps = fn();
    const last = steps.at(-1);
    writeFileSync(join(dir, 'stdout.txt'), steps.map((x) => x.out).join('\n'));
    for (const f of ['report.json', 'result.json']) {
      if (existsSync(join(wt, f))) writeFileSync(join(dir, f), readFileSync(join(wt, f)));
    }
    writeFileSync(join(dir, 'run.json'), JSON.stringify({
      scenario: s.name, variant, exitCode: last.exitCode, wallMs: steps.reduce((t, x) => t + x.wallMs, 0),
    }, null, 2) + '\n');
    console.log(`${s.name} ${variant}: exit ${last.exitCode}`);
  }
  git(['worktree', 'remove', '--force', wt]);
}
rmSync(tmpRoot, { recursive: true, force: true });

// Controls on HEAD: how each method ends when it selects no tests
const controls = {
  'grep-no-match': ['playwright', 'test', '--grep', 'no-test-has-this-title'],
  'only-changed-no-change': ['playwright', 'test', `--only-changed=${base}`],
};
for (const [name, args] of Object.entries(controls)) {
  const dir = join('results/runs/controls', name);
  mkdirSync(dir, { recursive: true });
  const res = run('npx', args, repo);
  writeFileSync(join(dir, 'stdout.txt'), res.out);
  writeFileSync(join(dir, 'run.json'), JSON.stringify({ control: name, command: `npx ${args.join(' ')}`, exitCode: res.exitCode }, null, 2) + '\n');
  console.log(`control ${name}: exit ${res.exitCode}`);
}

// The repo is public: replace the temp worktree and local checkout paths with ".", and the home folder with "~"
const tmpPath = new RegExp(`${tmpRoot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/[^/"\\s]+`, 'g');
const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
for (const path of walk('results/runs')) {
  writeFileSync(path, readFileSync(path, 'utf8').replace(tmpPath, '.').replaceAll(repo, '.').replaceAll(os.homedir(), '~'));
}

const pkg = (name) => JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8')).version;
writeFileSync('results/env.json', JSON.stringify({
  date: new Date().toISOString(),
  base,
  node: process.version,
  playwright: pkg('@playwright/test'),
  playwrightAffected: pkg('playwright-affected'),
  os: `${os.type()} ${os.release()} ${os.arch()}`,
  cpus: os.cpus().length,
}, null, 2) + '\n');

execFileSync('node', ['scripts/summarize.mjs'], { stdio: 'inherit' });
