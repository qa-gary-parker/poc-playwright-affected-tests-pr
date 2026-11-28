// Builds results/summary.json and results/summary.md from the raw runs.
// "Broken" = tests that failed on the full suite. "Caught" = broken tests the variant ran and saw fail.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { scenarios } from './scenarios.mjs';

function testsIn(reportPath) {
  if (!existsSync(reportPath)) return null;
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  const tests = [];
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests) {
        if (t.results.length) tests.push({ id: `${spec.file} › ${spec.title}`, failed: t.status === 'unexpected' });
      }
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of report.suites ?? []) walk(suite);
  return { tests, errors: (report.errors ?? []).map((e) => e.message?.split('\n')[0]) };
}

const rows = scenarios.map((s) => {
  const dir = join('results/runs', s.name);
  const read = (variant) => {
    const run = JSON.parse(readFileSync(join(dir, variant, 'run.json'), 'utf8'));
    const report = testsIn(join(dir, variant, 'report.json'));
    return { exitCode: run.exitCode, wallMs: run.wallMs, ran: report?.tests ?? [], errors: report?.errors ?? [] };
  };
  const full = read('full');
  const broken = full.ran.filter((t) => t.failed).map((t) => t.id);
  const variant = (name) => {
    const v = read(name);
    const failed = new Set(v.ran.filter((t) => t.failed).map((t) => t.id));
    const result = existsSync(join(dir, name, 'result.json')) ? JSON.parse(readFileSync(join(dir, name, 'result.json'), 'utf8')) : null;
    return {
      ran: v.ran.length,
      caught: broken.filter((id) => failed.has(id)).length,
      missed: broken.filter((id) => !failed.has(id)),
      exitCode: v.exitCode,
      wallMs: v.wallMs,
      errors: v.errors,
      ...(result && { mode: result.mode, fullReason: result.full_reason, grep: result.grep }),
    };
  };
  return {
    scenario: s.name,
    change: s.change,
    files: s.edits.map((e) => e.file),
    full: { ran: full.ran.length, broken: broken.length, brokenTests: broken, exitCode: full.exitCode, wallMs: full.wallMs },
    onlyChanged: variant('only-changed'),
    affected: variant('affected'),
  };
});

writeFileSync('results/summary.json', JSON.stringify(rows, null, 2) + '\n');

const cell = (v) => `${v.ran} run, ${v.caught} caught, exit ${v.exitCode}`;
const md = [
  '| Scenario | Changed file | Full suite | `--only-changed` | playwright-affected |',
  '|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.scenario} | \`${r.files.join('`, `')}\` | ${r.full.ran} run, ${r.full.broken} failed, exit ${r.full.exitCode} | ${cell(r.onlyChanged)} | ${cell(r.affected)} (${r.affected.mode}${r.affected.fullReason ? `: ${r.affected.fullReason}` : ''}) |`),
  '',
];
writeFileSync('results/summary.md', md.join('\n'));
console.log(md.join('\n'));
