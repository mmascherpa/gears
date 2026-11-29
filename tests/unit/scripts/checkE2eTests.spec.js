import { describe, it, expect } from 'vitest'
import { checkSource } from '../../../scripts/check-e2e-tests.js'

const rules = (source) => checkSource(source, 'x.spec.js').map((p) => p.rule)

describe('check-e2e-tests guard', () => {
  it.each([
    ['if (await el.isVisible()) {}', 'no-state-snapshot'],
    ['const ok = await btn.isDisabled();', 'no-state-snapshot'],
    ['await el.waitFor().catch(() => false);', 'no-swallowed-failure'],
    ['await p.catch(() => null);', 'no-swallowed-failure'],
    ['try { a() } catch {\n  // ignore\n}', 'no-empty-catch'],
    ['expect(true).toBeTruthy();', 'no-tautology'],
    ["expect(typeof x).toBe('boolean');", 'no-tautology'],
    ['await page.waitForTimeout(500);', 'no-wait-for-timeout'],
    ["test.skip('later', async () => {});", 'no-unconditional-skip'],
    ["test.describe.skip('later', () => {});", 'no-unconditional-skip'],
    ["test.only('focus', async () => {});", 'no-focused-test'],
  ])('flags %s', (source, rule) => {
    expect(rules(source)).toContain(rule)
  })

  it.each([
    'await expect(el).toBeVisible();',
    'await expect(btn).toBeDisabled();',
    "test.skip(!hasTool, 'tool not installed');",
    'try { a() } catch (error) { throw new Error(String(error)) }',
  ])('allows %s', (source) => {
    expect(rules(source)).toEqual([])
  })

  it('honours an allow comment with a reason, on the same or previous line', () => {
    expect(rules('await page.waitForTimeout(1); // e2e-guard-allow: negative check')).toEqual([])
    expect(rules('// e2e-guard-allow: negative check\nawait page.waitForTimeout(1);')).toEqual([])
  })

  it('does not accept an allow comment without a reason', () => {
    expect(rules('await page.waitForTimeout(1); // e2e-guard-allow:')).toEqual(['no-wait-for-timeout'])
  })

  it('reports the line number', () => {
    const [problem] = checkSource('const a = 1;\nawait page.waitForTimeout(5);', 'x.spec.js')
    expect(problem.line).toBe(2)
  })
})
