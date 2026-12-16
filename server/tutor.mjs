// Bolchal server for running on your own computer: the AI tutor, friends league and content reports.
// The app sends the role-play conversation here; this server calls Claude with your API key,
// so the key never ships inside the app. For production, deploy worker.mjs to Cloudflare instead (see README.md).
//
//   cd server && npm install
//   ANTHROPIC_API_KEY=sk-ant-... npm start        (PowerShell: $env:ANTHROPIC_API_KEY="sk-ant-..."; npm start)
//
// Then in the app: Settings -> AI tutor server -> http://<this computer's IP>:8787
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { DEFAULT_MODEL, TOKEN_ERROR, parseTutorRequest, tutorError, tutorTurn } from './tutor-core.mjs';
import { SocialError, createSocial, runSocial } from './social.mjs';
import { cleanReport } from './reports.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const MODEL = process.env.TUTOR_MODEL || DEFAULT_MODEL;
// Optional protection once the server is reachable by others:
// TUTOR_TOKEN: require 'Authorization: Bearer <token>' (set the same token in the app's Settings)
const TOKEN = process.env.TUTOR_TOKEN || '';
const SOCIAL_FILE = process.env.SOCIAL_FILE || path.join(here, 'data', 'social.json');
const REPORTS_FILE = process.env.REPORTS_FILE || path.join(here, 'data', 'reports.jsonl');

// Requests per client address per 10 minutes
function limiter(max) {
  const WINDOW_MS = 10 * 60 * 1000;
  const hits = new Map();
  return (ip) => {
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
    return recent.length > max;
  };
}
const limited = {
  tutor: limiter(Number(process.env.TUTOR_RATE_LIMIT || 40)),
  social: limiter(Number(process.env.SOCIAL_RATE_LIMIT || 120)),
  report: limiter(Number(process.env.REPORTS_RATE_LIMIT || 30)),
};

// Created on first use: reads ANTHROPIC_API_KEY (or an `ant auth login` profile)
let client = null;
const getClient = () => (client ||= new Anthropic());

// The league lives in memory and is saved to a JSON file after every change
let social = null;
function getSocial() {
  if (!social) {
    let db = { players: {}, codes: {} };
    try { db = JSON.parse(fs.readFileSync(SOCIAL_FILE, 'utf8')); } catch {}
    social = createSocial(db);
  }
  return social;
}
function saveSocial() {
  fs.mkdirSync(path.dirname(SOCIAL_FILE), { recursive: true });
  fs.writeFileSync(`${SOCIAL_FILE}.tmp`, JSON.stringify(social.db));
  fs.renameSync(`${SOCIAL_FILE}.tmp`, SOCIAL_FILE);
}

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(body));
}

// Reads a JSON body of at most `max` characters. Resolves to undefined if it is not valid JSON.
function readJSON(req, max) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > max) req.destroy();
    });
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')); } catch { resolve(undefined); }
    });
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method === 'GET' && req.url === '/health') return send(res, 200, { ok: true, model: MODEL });
  const route = req.method !== 'POST' ? null
    : req.url === '/tutor' ? 'tutor' : req.url === '/report' ? 'report' : req.url.startsWith('/social/') ? 'social' : null;
  if (!route) return send(res, 404, { error: 'Not found' });
  if (TOKEN && req.headers.authorization !== `Bearer ${TOKEN}`) return send(res, 401, { error: TOKEN_ERROR });
  if (limited[route](req.socket.remoteAddress || 'unknown')) {
    return send(res, 429, { error: route === 'tutor' ? 'Too many tutor messages. Wait a few minutes and try again.' : 'Too many requests. Wait a few minutes and try again.' });
  }
  const body = await readJSON(req, route === 'tutor' ? 100_000 : 10_000);
  if (body === undefined) return send(res, 400, { error: 'Invalid JSON' });

  // Friends and weekly leagues (see social.mjs)
  if (route === 'social') {
    try {
      const out = runSocial(getSocial(), req.url.slice('/social/'.length), body);
      saveSocial();
      return send(res, 200, out);
    } catch (err) {
      if (err instanceof SocialError) return send(res, err.status, { error: err.message });
      console.error(err);
      return send(res, 500, { error: 'Social server error' });
    }
  }

  // Content error reports from the lesson screen (see reports.mjs)
  if (route === 'report') {
    const r = cleanReport(body);
    if (!r) return send(res, 400, { error: 'Bad report' });
    try {
      fs.mkdirSync(path.dirname(REPORTS_FILE), { recursive: true });
      fs.appendFileSync(REPORTS_FILE, `${JSON.stringify(r)}\n`);
    } catch (err) {
      console.error(err);
      return send(res, 500, { error: 'Could not save the report' });
    }
    return send(res, 200, { ok: true });
  }

  const args = parseTutorRequest(body);
  if (!args) return send(res, 400, { error: 'Bad request' });
  try {
    send(res, 200, await tutorTurn(getClient(), MODEL, args));
  } catch (err) {
    const known = tutorError(err);
    if (known) return send(res, known[0], { error: known[1] });
    console.error(err);
    send(res, 500, { error: `Tutor server error: ${err.message}` });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Bolchal tutor listening on http://0.0.0.0:${PORT} (model ${MODEL})`);
  console.log(TOKEN ? 'Access token required (TUTOR_TOKEN is set).' : 'No access token set. Set TUTOR_TOKEN before exposing this server beyond your network.');
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) console.log('Note: ANTHROPIC_API_KEY is not set. Set it (or run "ant auth login") or tutor requests will fail.');
});
