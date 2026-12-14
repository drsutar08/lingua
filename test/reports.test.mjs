// Unit tests for server/reports.mjs: what a lesson error report may contain.
// Run with: npm test
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { cleanReport } from '../server/reports.mjs';

const NOW = Date.parse('2026-12-14T09:00:00Z');
const ok = { lang: 'es', unit: 5, mode: 'lesson', type: 'choice', reason: 'wrong-translation', note: 'should be "cheap"', context: 'prompt: barato | ans: Expensive', platform: 'web' };

describe('cleanReport', () => {
  test('keeps a good report and stamps the time', () => {
    const r = cleanReport(ok, NOW);
    assert.equal(r.at, '2026-12-14T09:00:00.000Z');
    assert.equal(r.lang, 'es');
    assert.equal(r.unit, 5);
    assert.equal(r.reason, 'wrong-translation');
    assert.equal(r.platform, 'web');
  });
  test('rejects a bad language, an unknown reason, or no exercise text', () => {
    assert.equal(cleanReport({ ...ok, lang: 'spanish' }, NOW), null);
    assert.equal(cleanReport({ ...ok, reason: 'rude' }, NOW), null);
    assert.equal(cleanReport({ ...ok, context: '   ' }, NOW), null);
    assert.equal(cleanReport(null, NOW), null);
    assert.equal(cleanReport('x', NOW), null);
  });
  test('trims long text, strips control characters and collapses spaces', () => {
    const r = cleanReport({ ...ok, note: `a\u0000b\n\n  c${'x'.repeat(500)}`, context: 'y'.repeat(2000) }, NOW);
    assert.ok(r.note.startsWith('a b c'));
    assert.equal(r.note.length, 300);
    assert.equal(r.context.length, 600);
  });
  test('an invalid unit or platform is blanked, not trusted', () => {
    const r = cleanReport({ ...ok, unit: 'x', platform: 'toaster' }, NOW);
    assert.equal(r.unit, null);
    assert.equal(r.platform, 'unknown');
  });
  test('only known fields are kept, so no account details can sneak in', () => {
    const r = cleanReport({ ...ok, email: 'a@b.c', name: 'Alex', secret: 's' }, NOW);
    assert.deepEqual(Object.keys(r).sort(), ['at', 'context', 'lang', 'mode', 'note', 'platform', 'reason', 'type', 'unit']);
  });
});
