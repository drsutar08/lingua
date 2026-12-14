// "Report a problem" in lessons: sends a content error report to the server (server/reports.mjs).
// Reports that can't be sent (offline, or no server address) are kept on the device and sent with the next one.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { tutorUrl } from './TutorScreen';

const QUEUE_KEY = 'lingua-report-queue';
const MAX_QUEUE = 50;

export const REASONS = [
  ['wrong-translation', 'Wrong translation'],
  ['wrong-audio', 'Audio sounds wrong'],
  ['typo', 'Typo or odd wording'],
  ['answer-wrong', 'My answer was right'],
  ['other', 'Something else'],
];

// A short text description of an exercise, so a reviewer can find it without seeing the screen
export function describeItem(item) {
  if (!item) return '';
  const parts = [];
  for (const k of ['q', 'prompt', 'text', 'before', 'answer', 'ans', 'after', 'meaning']) {
    if (typeof item[k] === 'string' && item[k].trim()) parts.push(`${k}: ${item[k].trim()}`);
  }
  if (Array.isArray(item.pairs)) parts.push(`pairs: ${item.pairs.map((p) => p.join(' = ')).join(', ')}`);
  if (Array.isArray(item.options)) parts.push(`options: ${item.options.join(', ')}`);
  return parts.join(' | ').slice(0, 600);
}

async function post(prefs, report) {
  const url = tutorUrl(prefs);
  if (!url) return 'queued'; // no server address yet
  const token = (prefs.tutorToken || '').trim();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const r = await fetch(`${url}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(report),
      signal: ctrl.signal,
    });
    if (r.ok) return 'sent';
    return r.status >= 500 || r.status === 429 ? 'queued' : 'rejected'; // 4xx: the server will never accept it
  } catch {
    return 'queued';
  } finally {
    clearTimeout(t);
  }
}

const readQueue = async () => { try { return JSON.parse(await AsyncStorage.getItem(QUEUE_KEY)) || []; } catch { return []; } };
const writeQueue = (q) => AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-MAX_QUEUE))).catch(() => {});

// Returns 'sent' or 'queued'
export async function sendReport(prefs, report) {
  const full = { ...report, platform: Platform.OS === 'web' ? 'web' : Platform.OS };
  const status = await post(prefs, full);
  if (status === 'rejected') return 'sent'; // nothing more we can do with it; do not keep retrying
  const queue = await readQueue();
  if (status === 'queued') { await writeQueue([...queue, full]); return 'queued'; }
  // The server is reachable: also send anything that was waiting
  const left = [];
  for (const r of queue) if ((await post(prefs, r)) === 'queued') left.push(r);
  if (left.length !== queue.length) await writeQueue(left);
  return 'sent';
}
