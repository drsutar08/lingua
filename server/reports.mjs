// Content error reports sent from the lesson screen ("Report a problem").
// The Node server (tutor.mjs) appends each one as a line of JSON to server/data/reports.jsonl (change with
// REPORTS_FILE); the Cloudflare Worker (worker.mjs) saves it in D1.
// A report holds the language, unit, exercise type, a reason, an optional note and the exercise text.
// It holds no name, email or account id. Turn the file into a spreadsheet with: node scripts/export-reports.mjs
export const REASONS = ['wrong-translation', 'wrong-audio', 'typo', 'answer-wrong', 'other'];
const LANG_RE = /^[a-z]{2}$/;
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

// Returns a tidy report, or null if it is not usable
export function cleanReport(b, now = Date.now()) {
  if (!b || typeof b !== 'object') return null;
  if (!LANG_RE.test(String(b.lang))) return null;
  if (!REASONS.includes(b.reason)) return null;
  const context = clean(b.context, 600);
  if (!context) return null;
  return {
    at: new Date(now).toISOString(),
    lang: b.lang,
    unit: Number.isInteger(b.unit) && b.unit >= 0 && b.unit < 100 ? b.unit : null,
    mode: clean(b.mode, 20),
    type: clean(b.type, 20),
    reason: b.reason,
    note: clean(b.note, 300),
    context,
    platform: ['web', 'ios', 'android'].includes(b.platform) ? b.platform : 'unknown',
  };
}

