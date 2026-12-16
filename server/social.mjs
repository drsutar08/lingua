// Bolchal friends and weekly leagues.
//
// A small social service that runs inside the tutor server (same port). Players join with a display name,
// share a friend code, and see a weekly XP ranking of themselves and their friends. Finishing a week in
// first place moves you up a league tier; finishing last in a group of three or more moves you down.
//
// What the server stores per player: a display name, a friend code, a hash of a secret the app keeps,
// friends' ids, and weekly XP totals. Nothing else leaves the device.
//
// This is a simple service: there is no real sign-in, so it is meant for friends and small groups, not for
// an open public leaderboard. The per-player secret stops one player from changing another's score.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TIERS = ['Bronze', 'Silver', 'Gold', 'Diamond'];
export const MIN_XP_TO_PROMOTE = 50;
export const MAX_FRIENDS = 30;
export const MAX_WEEK_XP = 10000;
const KEEP_WEEKS = 6;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I
const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;

export class SocialError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const randomCode = () => Array.from(crypto.randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');

export function cleanName(name) {
  const n = String(name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
  if (!n) throw new SocialError(400, 'Enter a display name.');
  return n;
}

// The state is a plain object so it can be saved as JSON. `now` is injectable for tests.
export function createSocial(db = { players: {}, codes: {} }, now = () => Date.now()) {
  const byCode = (code) => db.players[db.codes[String(code || '').trim().toUpperCase()]];

  function authed(id, secret) {
    const p = db.players[id];
    if (!p || !secret || p.secretHash !== sha(secret)) throw new SocialError(401, 'Your league login is not valid. Leave the league and join again.');
    return p;
  }

  function checkWeek(week) {
    if (!WEEK_RE.test(String(week))) throw new SocialError(400, 'Bad week.');
    const t = Date.parse(`${week}T00:00:00Z`);
    if (Number.isNaN(t) || t > now() + 3 * 86400000 || t < now() - 21 * 86400000) throw new SocialError(400, 'That week is out of range.');
  }

  // Close out the week a player last played: promote, demote or stay, based on how they finished among friends.
  function settle(p) {
    const w = p.lastWeek;
    const group = [p, ...p.friends.map((id) => db.players[id]).filter(Boolean)];
    const xp = (q) => q.weeks[w] || 0;
    const mine = xp(p);
    const rank = 1 + group.filter((q) => xp(q) > mine).length;
    let change = 'stay';
    if (group.length >= 2 && mine >= MIN_XP_TO_PROMOTE && rank === 1 && p.tier < TIERS.length - 1) { p.tier++; change = 'up'; }
    else if (group.length >= 3 && rank === group.length && p.tier > 0) { p.tier--; change = 'down'; }
    p.result = { week: w, rank, size: group.length, xp: mine, change };
  }

  function view(p, week) {
    const rows = [p, ...p.friends.map((id) => db.players[id]).filter(Boolean)]
      .map((q) => ({ id: q.id, name: q.name, xp: q.weeks[week] || 0, you: q.id === p.id }))
      .sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name));
    let rank = 0, prev = null;
    rows.forEach((r, i) => { if (r.xp !== prev) rank = i + 1; r.rank = rank; prev = r.xp; });
    return {
      me: { name: p.name, code: p.code, tier: p.tier, tierName: TIERS[p.tier] },
      week,
      rows,
      friends: p.friends.length,
      result: p.result ? { ...p.result, tierName: TIERS[p.tier] } : null,
    };
  }

  return {
    db,

    join(name) {
      const n = cleanName(name);
      const id = crypto.randomUUID();
      const secret = crypto.randomBytes(24).toString('hex');
      let code = randomCode();
      while (db.codes[code]) code = randomCode();
      db.players[id] = { id, secretHash: sha(secret), code, name: n, friends: [], weeks: {}, tier: 0, lastWeek: null, result: null, created: now() };
      db.codes[code] = id;
      return { id, secret, code, name: n };
    },

    // The app reports its weekly XP, and gets back the league table for that week.
    sync(id, secret, { week, xp, name }) {
      const p = authed(id, secret);
      checkWeek(week);
      const total = Math.floor(Number(xp));
      if (!Number.isFinite(total) || total < 0 || total > MAX_WEEK_XP) throw new SocialError(400, 'Bad XP.');
      if (name !== undefined) p.name = cleanName(name);
      if (p.lastWeek && week > p.lastWeek) settle(p);
      if (!p.lastWeek || week > p.lastWeek) p.lastWeek = week;
      if (week === p.lastWeek) p.weeks[week] = Math.max(p.weeks[week] || 0, total); // XP only goes up within a week
      const keep = Object.keys(p.weeks).sort().slice(-KEEP_WEEKS);
      for (const k of Object.keys(p.weeks)) if (!keep.includes(k)) delete p.weeks[k];
      return view(p, week);
    },

    addFriend(id, secret, code, week) {
      const p = authed(id, secret);
      checkWeek(week);
      const f = byCode(code);
      if (!f) throw new SocialError(404, 'No player has that friend code.');
      if (f.id === p.id) throw new SocialError(400, 'That is your own code.');
      if (p.friends.includes(f.id)) throw new SocialError(409, `You are already friends with ${f.name}.`);
      if (p.friends.length >= MAX_FRIENDS || f.friends.length >= MAX_FRIENDS) throw new SocialError(400, 'Friend list is full.');
      p.friends.push(f.id);
      f.friends.push(p.id);
      return { ...view(p, week), added: f.name };
    },

    removeFriend(id, secret, friendId, week) {
      const p = authed(id, secret);
      checkWeek(week);
      const f = db.players[friendId];
      p.friends = p.friends.filter((x) => x !== friendId);
      if (f) f.friends = f.friends.filter((x) => x !== id);
      return view(p, week);
    },

    leave(id, secret) {
      const p = authed(id, secret);
      for (const fid of p.friends) {
        const f = db.players[fid];
        if (f) f.friends = f.friends.filter((x) => x !== id);
      }
      delete db.codes[p.code];
      delete db.players[id];
      return { ok: true };
    },
  };
}

/* ---------- HTTP layer ---------- */

const FILE = process.env.SOCIAL_FILE || path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'social.json');
const LIMIT = Number(process.env.SOCIAL_RATE_LIMIT || 120); // requests per client address per 10 minutes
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

function load() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return { players: {}, codes: {} }; }
}
function save(db) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db));
  fs.renameSync(tmp, FILE);
}

let service = null;
const svc = () => (service ||= createSocial(load()));

export function handleSocial(req, res, send) {
  if (limited(req.socket.remoteAddress || 'unknown')) return send(res, 429, { error: 'Too many requests. Wait a few minutes and try again.' });
  let raw = '';
  req.on('data', (c) => {
    raw += c;
    if (raw.length > 10_000) req.destroy();
  });
  req.on('end', () => {
    let b;
    try { b = JSON.parse(raw || '{}'); } catch { return send(res, 400, { error: 'Invalid JSON' }); }
    const s = svc();
    try {
      let out;
      switch (req.url) {
        case '/social/join': out = s.join(b.name); break;
        case '/social/sync': out = s.sync(b.id, b.secret, b); break;
        case '/social/friend-add': out = s.addFriend(b.id, b.secret, b.code, b.week); break;
        case '/social/friend-remove': out = s.removeFriend(b.id, b.secret, b.friendId, b.week); break;
        case '/social/leave': out = s.leave(b.id, b.secret); break;
        default: return send(res, 404, { error: 'Not found' });
      }
      save(s.db);
      send(res, 200, out);
    } catch (err) {
      if (err instanceof SocialError) return send(res, err.status, { error: err.message });
      console.error(err);
      send(res, 500, { error: 'Social server error' });
    }
  });
}
