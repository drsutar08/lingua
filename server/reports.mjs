// Content error reports sent from the lesson screen ("Report a problem").
// Each report is one line of JSON appended to server/data/reports.jsonl (change with REPORTS_FILE).
// A report holds the language, unit, exercise type, a reason, an optional note and the exercise text.
// It holds no name, email or account id. Turn the file into a spreadsheet with: node scripts/export-reports.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

const FILE = process.env.REPORTS_FILE || path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'reports.jsonl');
const LIMIT = Number(process.env.REPORTS_RATE_LIMIT || 30); // reports per client address per 10 minutes
const WINDOW_MS = 10 * 60 * 1000;
const hits = new Map();
function limited(ip) {
  const t = Date.now();
  const recent = (hits.get(ip) || []).filter((x) => t - x < WINDOW_MS);
  recent.push(t);
  hits.set(ip, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((x) => t - x < WINDOW_MS)) hits.delete(k);
  return recent.length > LIMIT;
}

export function handleReport(req, res, send) {
  if (limited(req.socket.remoteAddress || 'unknown')) return send(res, 429, { error: 'Too many reports. Try again in a few minutes.' });
  let raw = '';
  req.on('data', (c) => {
    raw += c;
    if (raw.length > 5_000) req.destroy();
  });
  req.on('end', () => {
    let b;
    try { b = JSON.parse(raw); } catch { return send(res, 400, { error: 'Invalid JSON' }); }
    const r = cleanReport(b);
    if (!r) return send(res, 400, { error: 'Bad report' });
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.appendFileSync(FILE, `${JSON.stringify(r)}\n`);
    } catch (err) {
      console.error(err);
      return send(res, 500, { error: 'Could not save the report' });
    }
    send(res, 200, { ok: true });
  });
}
