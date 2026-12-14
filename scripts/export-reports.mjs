// Turns the lesson error reports (server/data/reports.jsonl) into reports.csv for reviewers.
// Run: node scripts/export-reports.mjs [path-to-reports.jsonl]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = process.argv[2] || path.join(root, 'server', 'data', 'reports.jsonl');
if (!fs.existsSync(src)) { console.log(`No reports yet (${src} does not exist).`); process.exit(0); }
const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const rows = [['date', 'language', 'unit', 'exercise', 'reason', 'note', 'exercise text', 'platform', 'suggested fix']];
for (const line of fs.readFileSync(src, 'utf8').split('\n').filter(Boolean)) {
  let r; try { r = JSON.parse(line); } catch { continue; }
  rows.push([r.at.slice(0, 10), r.lang, r.unit == null ? '' : r.unit + 1, r.type, r.reason, r.note, r.context, r.platform, '']);
}
const out = path.join(root, 'reports.csv');
fs.writeFileSync(out, `﻿${rows.map((r) => r.map(q).join(',')).join('\n')}\n`);
console.log(`${rows.length - 1} reports written to ${out}`);
