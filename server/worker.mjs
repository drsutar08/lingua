// Bolchal server on Cloudflare Workers: the AI tutor, friends league and content reports.
// The same routes and answers as the Node server (tutor.mjs), so the app works with either one.
//
//   POST /tutor           one tutor turn (Claude)
//   POST /social/<route>  friends league, kept in the League Durable Object
//   POST /report          content error reports, saved in the D1 database
//   GET  /health
//
// Setup and deploy: see README.md. Bindings are in wrangler.jsonc. Secrets: ANTHROPIC_API_KEY (required),
// TUTOR_TOKEN (optional). Variables: TUTOR_MODEL, ANTHROPIC_BASE_URL (to route Claude calls through AI Gateway).
import { DurableObject } from 'cloudflare:workers';
import Anthropic from '@anthropic-ai/sdk';
import { DEFAULT_MODEL, TOKEN_ERROR, parseTutorRequest, tutorError, tutorTurn } from './tutor-core.mjs';
import { SocialError, createSocial, runSocial } from './social.mjs';
import { cleanReport } from './reports.mjs';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const json = (status, body) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

// Reads a JSON body of at most `max` characters. Returns undefined if it is too big or not valid JSON.
async function readJSON(request, max) {
  if (Number(request.headers.get('Content-Length') || 0) > max) return undefined;
  const raw = await request.text();
  if (raw.length > max) return undefined;
  try { return JSON.parse(raw || '{}'); } catch { return undefined; }
}

// The friends league. One instance holds every player, so a change that touches two players (adding a friend)
// or reads all of a player's friends (the weekly result) always sees the same data. Each player is stored under
// its own key ('p:<id>'); after a request, only the players that changed are written.
export class League extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const db = { players: {}, codes: {} };
      this.saved = new Map(); // id -> the JSON last written, to tell which players changed
      for (const p of (await ctx.storage.list({ prefix: 'p:' })).values()) {
        db.players[p.id] = p;
        db.codes[p.code] = p.id;
        this.saved.set(p.id, JSON.stringify(p));
      }
      this.social = createSocial(db);
    });
  }

  async run(route, body) {
    try {
      const out = runSocial(this.social, route, body);
      await this.persist();
      return { status: 200, body: out };
    } catch (err) {
      if (err instanceof SocialError) return { status: err.status, body: { error: err.message } };
      console.error(err);
      return { status: 500, body: { error: 'Social server error' } };
    }
  }

  async persist() {
    const { players } = this.social.db;
    const changed = [];
    for (const [id, p] of Object.entries(players)) {
      const s = JSON.stringify(p);
      if (this.saved.get(id) !== s) changed.push([id, p, s]);
    }
    const removed = [...this.saved.keys()].filter((id) => !players[id]);
    // Storage takes at most 128 keys per call
    for (let i = 0; i < changed.length; i += 128) {
      await this.ctx.storage.put(Object.fromEntries(changed.slice(i, i + 128).map(([id, p]) => [`p:${id}`, p])));
    }
    for (let i = 0; i < removed.length; i += 128) await this.ctx.storage.delete(removed.slice(i, i + 128).map((id) => `p:${id}`));
    for (const [id, , s] of changed) this.saved.set(id, s);
    for (const id of removed) this.saved.delete(id);
  }
}

const LIMIT_MESSAGE = { tutor: 'Too many tutor messages. Wait a few minutes and try again.' };

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const model = env.TUTOR_MODEL || DEFAULT_MODEL;
    if (request.method === 'OPTIONS') return json(204);
    if (request.method === 'GET' && pathname === '/health') return json(200, { ok: true, model });
    const route = request.method !== 'POST' ? null
      : pathname === '/tutor' ? 'tutor' : pathname === '/report' ? 'report' : pathname.startsWith('/social/') ? 'social' : null;
    if (!route) return json(404, { error: 'Not found' });
    if (env.TUTOR_TOKEN && request.headers.get('Authorization') !== `Bearer ${env.TUTOR_TOKEN}`) return json(401, { error: TOKEN_ERROR });

    // Per client address (rates are set in wrangler.jsonc)
    const limiter = { tutor: env.TUTOR_LIMITER, social: env.SOCIAL_LIMITER, report: env.REPORT_LIMITER }[route];
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (limiter && !(await limiter.limit({ key: `${route}:${ip}` })).success) {
      return json(429, { error: LIMIT_MESSAGE[route] || 'Too many requests. Wait a few minutes and try again.' });
    }
    const body = await readJSON(request, route === 'tutor' ? 100_000 : 10_000);
    if (body === undefined) return json(400, { error: 'Invalid JSON' });

    if (route === 'social') {
      const league = env.LEAGUE.get(env.LEAGUE.idFromName('league'));
      const r = await league.run(pathname.slice('/social/'.length), body);
      return json(r.status, r.body);
    }

    if (route === 'report') {
      const r = cleanReport(body);
      if (!r) return json(400, { error: 'Bad report' });
      try {
        await env.DB.prepare('INSERT INTO reports (at, lang, unit, mode, type, reason, note, context, platform) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(r.at, r.lang, r.unit, r.mode, r.type, r.reason, r.note, r.context, r.platform).run();
      } catch (err) {
        console.error(err);
        return json(500, { error: 'Could not save the report' });
      }
      return json(200, { ok: true });
    }

    const args = parseTutorRequest(body);
    if (!args) return json(400, { error: 'Bad request' });
    if (!env.ANTHROPIC_API_KEY) return json(500, { error: 'The tutor server has no Anthropic credentials. Set the ANTHROPIC_API_KEY secret.' });
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, ...(env.ANTHROPIC_BASE_URL ? { baseURL: env.ANTHROPIC_BASE_URL } : {}) });
    try {
      return json(200, await tutorTurn(client, model, args));
    } catch (err) {
      const known = tutorError(err);
      if (known) return json(known[0], { error: known[1] });
      console.error(err);
      return json(500, { error: `Tutor server error: ${err.message}` });
    }
  },
};
