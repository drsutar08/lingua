// Client for friends and weekly leagues (server/social.mjs, served by the same server as the AI tutor).
import { dayKey } from './game';
import { tutorUrl } from './TutorScreen';

// The Monday of this week, as YYYY-MM-DD in the player's own time zone
export function weekKey() {
  const dow = (new Date().getDay() + 6) % 7;
  return dayKey(-dow);
}

// XP earned so far this week (Monday to today)
export function weeklyXp(S) {
  const dow = (new Date().getDay() + 6) % 7;
  let total = 0;
  for (let i = 0; i <= dow; i++) total += S.xp[dayKey(-i)] || 0;
  return total;
}

// Whole days left in this league week, counting today
export function daysLeft() {
  return 7 - ((new Date().getDay() + 6) % 7);
}

export async function social(prefs, path, body) {
  const url = tutorUrl(prefs);
  if (!url) throw new Error('Set the server address in Settings → AI tutor server to use leagues.');
  const token = (prefs.tutorToken || '').trim();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12000);
  let r;
  try {
    r = await fetch(`${url}/social/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch {
    throw Object.assign(new Error('Can’t reach the league server. Check your connection and the server address in Settings.'), { offline: true });
  } finally {
    clearTimeout(t);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `League server error ${r.status}`), { status: r.status });
  return j;
}
