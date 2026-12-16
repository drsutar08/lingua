// Builds the Google Play phone screenshots and the feature graphic from the app screens in store/screenshots/.
//   node scripts/make-play-art.mjs
// Writes store/play/: 01-home.png … 06-progress.png (1080 × 2160, Play's 2:1 limit) and
// feature-graphic.png (1024 × 500). Renders with headless Edge or Chrome; set BROWSER to its path if it is
// not found. Rerun whenever the screens in store/screenshots/ change.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'store', 'play');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'play-art-'));
const url = (p) => pathToFileURL(path.join(root, p)).href;

const browser = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((p) => p && fs.existsSync(p));
if (!browser) throw new Error('No Edge or Chrome found. Set BROWSER to the path of one.');

// Captions from store/LISTING.md
const SHOTS = [
  ['01-home', 'Learn a language in', '5 minutes a day'],
  ['02-path', 'Follow your own', 'learning path'],
  ['03-match', 'Fun, interactive', 'exercises'],
  ['04-speak', 'Get scored on your', 'pronunciation'],
  ['05-review', 'Remember words', 'for good'],
  ['06-progress', 'Earn badges', 'and level up'],
];

const font = (w, name) => `@font-face { font-family: J; font-weight: ${w}; src: url(${url(`node_modules/@expo-google-fonts/plus-jakarta-sans/${name}/PlusJakartaSans_${name}.ttf`)}); }`;
const base = `${font(500, '500Medium')}${font(700, '700Bold')}${font(800, '800ExtraBold')}
  * { margin: 0; box-sizing: border-box; }
  body { font-family: J, sans-serif; color: #fff; overflow: hidden; position: relative;
    background: linear-gradient(160deg, #8C74F6 0%, #7B61F0 45%, #5B43D6 100%); }
  .dot { position: absolute; border-radius: 50%; background: rgba(255,255,255,0.08); }
  .phone { position: absolute; border-radius: 70px; background: #17142E; padding: 16px;
    box-shadow: 0 40px 90px rgba(23,20,46,0.45); }
  .phone img { display: block; width: 100%; border-radius: 56px; }`;

const shot = ([file, a, b]) => `<!DOCTYPE html><html><head><style>${base}
  body { width: 1080px; height: 2160px; }
  h1 { position: absolute; top: 150px; left: 60px; right: 60px; text-align: center; font-weight: 800;
    font-size: 84px; line-height: 1.12; letter-spacing: -1.5px; }
  h1 span { color: #FFE27A; }
  .phone { width: 752px; left: 164px; top: 470px; }
</style></head><body>
  <div class="dot" style="width:520px;height:520px;right:-180px;top:-160px"></div>
  <div class="dot" style="width:420px;height:420px;left:-170px;bottom:240px"></div>
  <h1>${a}<br><span>${b}</span></h1>
  <div class="phone"><img src="${url(`store/screenshots/${file}.png`)}"></div>
</body></html>`;

const feature = `<!DOCTYPE html><html><head><style>${base}
  body { width: 1024px; height: 500px; }
  .brand { position: absolute; left: 70px; top: 112px; width: 520px; }
  .logo { display: flex; align-items: center; gap: 22px; }
  .logo img { width: 92px; height: 92px; border-radius: 24px; box-shadow: 0 10px 30px rgba(23,20,46,0.3); }
  .logo b { font-weight: 800; font-size: 82px; letter-spacing: -2px; }
  p { margin-top: 22px; font-weight: 700; font-size: 34px; line-height: 1.25; }
  p span { color: #FFE27A; }
  .chips { margin-top: 26px; display: flex; gap: 10px; }
  .chips div { font-weight: 700; font-size: 17px; padding: 9px 16px; border-radius: 99px; background: rgba(255,255,255,0.16); }
  .phone { width: 250px; padding: 9px; border-radius: 34px; }
  .phone img { border-radius: 26px; }
</style></head><body>
  <div class="dot" style="width:360px;height:360px;right:-90px;top:-150px"></div>
  <div class="dot" style="width:260px;height:260px;left:-110px;bottom:-130px"></div>
  <div class="brand">
    <div class="logo"><img src="${url('store/icons/play-store-512.png')}"><b>Bolchal</b></div>
    <p>Speak a new language<br><span>a few minutes a day</span></p>
    <div class="chips"><div>10 languages</div><div>AI tutor</div><div>Pronunciation scores</div></div>
  </div>
  <div class="phone" style="left:640px;top:70px;transform:rotate(-8deg)"><img src="${url('store/screenshots/01-home.png')}"></div>
  <div class="phone" style="left:800px;top:120px;transform:rotate(7deg)"><img src="${url('store/screenshots/04-speak.png')}"></div>
</body></html>`;

function render(html, name, w, h) {
  const page = path.join(tmp, `${name}.html`);
  fs.writeFileSync(page, html);
  const png = path.join(out, `${name}.png`);
  execFileSync(browser, ['--headless=new', `--user-data-dir=${path.join(tmp, `profile-${name}`)}`, '--no-first-run', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
    '--force-device-scale-factor=1', '--virtual-time-budget=3000', `--window-size=${w},${h}`, `--screenshot=${png}`,
    pathToFileURL(page).href], { stdio: 'ignore' });
  // On Windows the launcher can exit before the browser has written the file, so wait for it (up to 30 s)
  for (let i = 0; i < 60 && !fs.existsSync(png); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
  if (!fs.existsSync(png)) throw new Error(`${name}.png was not written. Is a headless ${path.basename(browser)} stuck?`);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300); // let the write finish
  const b = fs.readFileSync(png);
  const size = `${b.readUInt32BE(16)} × ${b.readUInt32BE(20)}`;
  if (size !== `${w} × ${h}`) throw new Error(`${name}.png came out ${size}, expected ${w} × ${h}`);
  console.log(`store/play/${name}.png  ${size}`);
}

fs.mkdirSync(out, { recursive: true });
for (const s of SHOTS) render(shot(s), s[0], 1080, 2160);
render(feature, 'feature-graphic', 1024, 500);
// The browser can hold its profile folder for a moment after exiting; a leftover temp folder is harmless
try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch {}
