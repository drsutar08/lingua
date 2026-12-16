// Turns the lesson error reports into reports.csv for reviewers.
//   node scripts/export-reports.mjs                  reports from the Node server (server/data/reports.jsonl)
//   node scripts/export-reports.mjs path/to/file.jsonl
//   node scripts/export-reports.mjs --d1             reports from the Cloudflare Worker's D1 database
//                                                    (needs `npx wrangler login` in server/)
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let reports;
if (process.argv[2] === '--d1') {
  const out = execSync('npx wrangler d1 execute bolchal-reports --remote --json --command "SELECT * FROM reports ORDER BY id"',
    { cwd: path.join(root, 'server'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  reports = JSON.parse(out)[0].results;
} else {
  const src = process.argv[2] || path.join(root, 'server', 'data', 'reports.jsonl');
  if (!fs.existsSync(src)) { console.log(`No reports yet (${src} does not exist).`); process.exit(0); }
  reports = fs.readFileSync(src, 'utf8').split('\n').filter(Boolean).flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
}
const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const rows = [['date', 'language', 'unit', 'exercise', 'reason', 'note', 'exercise text', 'platform', 'suggested fix']];
for (const r of reports) rows.push([r.at.slice(0, 10), r.lang, r.unit == null ? '' : r.unit + 1, r.type, r.reason, r.note, r.context, r.platform, '']);
const out = path.join(root, 'reports.csv');
fs.writeFileSync(out, `\uFEFF${rows.map((r) => r.map(q).join(',')).join('\n')}\n`);
console.log(`${rows.length - 1} reports written to ${out}`);
