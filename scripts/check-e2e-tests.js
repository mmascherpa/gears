#!/usr/bin/env node
/**
 * Guards the E2E suite against tests that cannot fail.
 *
 * Dependency-free stand-in for the relevant eslint-plugin-playwright rules
 * (no-conditional-in-test / prefer-web-first-assertions, no-skipped-test,
 * no-wait-for-timeout, no-focused-test). Runs in CI before the build.
 *
 * A line can opt out with a trailing or preceding comment:
 *   // e2e-guard-allow: <reason>
 * Use it sparingly; the reason is the review record.
 *
 * Usage: node scripts/check-e2e-tests.js [dir]   (default: tests/e2e)
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const RULES = [
  {
    id: 'no-state-snapshot',
    pattern: /\.(isVisible|isHidden|isEnabled|isDisabled|isChecked|isEditable)\(/,
    message: 'Snapshot state checks do not wait and invite `if (visible)` branches; use `await expect(locator).toBeVisible()` / `.toBeEnabled()` / `.toBeChecked()`',
  },
  {
    id: 'no-swallowed-failure',
    pattern: /\.catch\(\s*\(\s*\w*\s*\)\s*=>\s*(false|true|null|undefined|\{\s*\})\s*\)/,
    message: 'Swallowing a failure turns a broken UI into a passing test; let it throw',
  },
  {
    id: 'no-empty-catch',
    pattern: /catch\s*(\(\s*\w*\s*\))?\s*\{\s*(\/\/[^\n]*\s*)*\}/,
    multiline: true,
    message: 'Empty catch blocks hide failures; remove the try/catch',
  },
  {
    id: 'no-tautology',
    pattern: /expect\(\s*(true|1|!0)\s*\)\.(toBeTruthy|toBe\(\s*true\s*\))|typeof [^)]*\)\.toBe\(\s*['"]boolean['"]/,
    message: 'This assertion can never fail; assert the actual behaviour',
  },
  {
    id: 'no-wait-for-timeout',
    pattern: /\bwaitForTimeout\(/,
    message: 'Fixed sleeps are slow and flaky; wait for a condition with expect(...) instead',
  },
  {
    id: 'no-unconditional-skip',
    pattern: /\b(test|describe)(\.describe)?\.(skip|fixme)\(\s*['"`]/,
    message: 'Unconditional skips hide missing coverage; fix the test, or skip on a condition with a reason (test.skip(cond, reason))',
  },
  {
    id: 'no-focused-test',
    pattern: /\b(test|describe)(\.describe)?\.only\(/,
    message: 'Focused tests silently drop the rest of the suite',
  },
];

const ALLOW = /e2e-guard-allow:\s*\S/;

function lineOf(source, index) {
  return source.slice(0, index).split('\n').length;
}

export function checkSource(source, file) {
  const lines = source.split('\n');
  const allowed = (lineNo) => ALLOW.test(lines[lineNo - 1] || '') || ALLOW.test(lines[lineNo - 2] || '');
  const problems = [];

  for (const rule of RULES) {
    const flags = rule.multiline ? 'g' : 'gm';
    const regex = new RegExp(rule.pattern.source, flags);
    for (const match of source.matchAll(regex)) {
      const lineNo = lineOf(source, match.index);
      if (!allowed(lineNo)) {
        problems.push({ file, line: lineNo, rule: rule.id, message: rule.message, text: lines[lineNo - 1].trim() });
      }
    }
  }
  return problems.sort((a, b) => a.line - b.line);
}

function main() {
  const dir = process.argv[2] || 'tests/e2e';
  const files = readdirSync(dir, { recursive: true })
    .filter((f) => /\.(spec|test)\.[cm]?js$/.test(f))
    .map((f) => path.join(dir, f))
    .sort();

  const problems = files.flatMap((file) => checkSource(readFileSync(file, 'utf8'), file));

  for (const p of problems) {
    console.error(`${p.file}:${p.line}  ${p.rule}  ${p.message}\n    ${p.text}`);
  }
  if (problems.length) {
    console.error(`\n✗ ${problems.length} problem(s) in ${new Set(problems.map((p) => p.file)).size} file(s)`);
    process.exit(1);
  }
  console.log(`✓ ${files.length} E2E spec files pass the guard`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
