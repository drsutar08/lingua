// Unit tests for server/social.mjs: friend codes, friends, weekly rankings, league tiers.
// Run with: npm test
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createSocial, SocialError, MIN_XP_TO_PROMOTE } from '../server/social.mjs';

const NOW = Date.parse('2026-12-16T10:00:00Z');
const W1 = '2026-12-14'; // this week (Monday)
const W0 = '2026-12-07'; // last week

let s;
beforeEach(() => { s = createSocial({ players: {}, codes: {} }, () => NOW); });

const join = (name) => s.join(name);
const befriend = (a, b, week = W1) => s.addFriend(a.id, a.secret, b.code, week);
const throwsStatus = (fn, status) => assert.throws(fn, (e) => e instanceof SocialError && e.status === status);

describe('joining', () => {
  test('gives a secret and a 6-character friend code, and tidies the name', () => {
    const a = join('  Alex   J  ');
    assert.equal(a.name, 'Alex J');
    assert.match(a.code, /^[A-HJ-NP-Z2-9]{6}$/);
    assert.ok(a.secret.length >= 32);
  });
  test('codes are unique', () => {
    const codes = new Set(Array.from({ length: 200 }, () => join('p').code));
    assert.equal(codes.size, 200);
  });
  test('rejects an empty name and trims a long one to 20 characters', () => {
    throwsStatus(() => join('   '), 400);
    assert.equal(join('x'.repeat(50)).name.length, 20);
  });
  test('the stored data never contains the secret', () => {
    const a = join('Alex');
    assert.ok(!JSON.stringify(s.db).includes(a.secret));
  });
});

describe('syncing weekly XP', () => {
  test('rejects a wrong secret or unknown player', () => {
    const a = join('Alex');
    throwsStatus(() => s.sync(a.id, 'nope', { week: W1, xp: 5 }), 401);
    throwsStatus(() => s.sync('missing', a.secret, { week: W1, xp: 5 }), 401);
  });
  test('rejects bad weeks and impossible XP', () => {
    const a = join('Alex');
    throwsStatus(() => s.sync(a.id, a.secret, { week: 'today', xp: 5 }), 400);
    throwsStatus(() => s.sync(a.id, a.secret, { week: '2020-01-06', xp: 5 }), 400);
    throwsStatus(() => s.sync(a.id, a.secret, { week: W1, xp: -1 }), 400);
    throwsStatus(() => s.sync(a.id, a.secret, { week: W1, xp: 1e9 }), 400);
  });
  test('XP only goes up within a week', () => {
    const a = join('Alex');
    s.sync(a.id, a.secret, { week: W1, xp: 120 });
    const v = s.sync(a.id, a.secret, { week: W1, xp: 40 });
    assert.equal(v.rows[0].xp, 120);
  });
  test('can change the display name', () => {
    const a = join('Alex');
    assert.equal(s.sync(a.id, a.secret, { week: W1, xp: 0, name: 'Alexa' }).me.name, 'Alexa');
  });
});

describe('friends', () => {
  test('adding a code makes you friends both ways', () => {
    const a = join('Alex'), b = join('Bo');
    assert.equal(befriend(a, b).added, 'Bo');
    assert.equal(s.sync(b.id, b.secret, { week: W1, xp: 0 }).rows.length, 2);
  });
  test('friend codes are not case sensitive', () => {
    const a = join('Alex'), b = join('Bo');
    assert.equal(s.addFriend(a.id, a.secret, ` ${b.code.toLowerCase()} `, W1).added, 'Bo');
  });
  test('rejects unknown codes, your own code and duplicates', () => {
    const a = join('Alex'), b = join('Bo');
    throwsStatus(() => s.addFriend(a.id, a.secret, 'ZZZZZZ', W1), 404);
    throwsStatus(() => s.addFriend(a.id, a.secret, a.code, W1), 400);
    befriend(a, b);
    throwsStatus(() => befriend(a, b), 409);
  });
  test('removing a friend removes you from their list too', () => {
    const a = join('Alex'), b = join('Bo');
    befriend(a, b);
    s.removeFriend(a.id, a.secret, b.id, W1);
    assert.equal(s.sync(b.id, b.secret, { week: W1, xp: 0 }).rows.length, 1);
  });
  test('leaving deletes you, your code, and your place in friends\' lists', () => {
    const a = join('Alex'), b = join('Bo');
    befriend(a, b);
    s.leave(a.id, a.secret);
    assert.equal(s.sync(b.id, b.secret, { week: W1, xp: 0 }).rows.length, 1);
    throwsStatus(() => s.addFriend(b.id, b.secret, a.code, W1), 404);
    throwsStatus(() => s.sync(a.id, a.secret, { week: W1, xp: 0 }), 401);
  });
});

describe('the weekly table', () => {
  test('ranks you and your friends by XP, ties share a rank', () => {
    const a = join('Alex'), b = join('Bo'), c = join('Cy');
    befriend(a, b); befriend(a, c);
    s.sync(b.id, b.secret, { week: W1, xp: 200 });
    s.sync(c.id, c.secret, { week: W1, xp: 200 });
    const v = s.sync(a.id, a.secret, { week: W1, xp: 50 });
    assert.deepEqual(v.rows.map((r) => [r.name, r.rank]), [['Bo', 1], ['Cy', 1], ['Alex', 3]]);
    assert.equal(v.rows.find((r) => r.you).name, 'Alex');
  });
  test('never exposes friend codes or secrets of other players', () => {
    const a = join('Alex'), b = join('Bo');
    befriend(a, b);
    const out = JSON.stringify(s.sync(a.id, a.secret, { week: W1, xp: 1 }));
    assert.ok(!out.includes(b.code) && !out.includes(b.secret));
  });
});

describe('league tiers', () => {
  // Play last week, then sync this week so last week is settled.
  const finishWeek = (players, xps) => {
    players.forEach((p, i) => s.sync(p.id, p.secret, { week: W0, xp: xps[i] }));
    return players.map((p) => s.sync(p.id, p.secret, { week: W1, xp: 0 }));
  };

  test('first place with enough XP moves up', () => {
    const a = join('Alex'), b = join('Bo');
    befriend(a, b, W0);
    const [va] = finishWeek([a, b], [MIN_XP_TO_PROMOTE + 10, 20]);
    assert.equal(va.me.tierName, 'Silver');
    assert.equal(va.result.change, 'up');
    assert.equal(va.result.rank, 1);
  });
  test('winning with too little XP does not promote', () => {
    const a = join('Alex'), b = join('Bo');
    befriend(a, b, W0);
    const [va] = finishWeek([a, b], [MIN_XP_TO_PROMOTE - 1, 0]);
    assert.equal(va.me.tierName, 'Bronze');
    assert.equal(va.result.change, 'stay');
  });
  test('last place in a group of three drops a tier, but not below Bronze', () => {
    const a = join('Alex'), b = join('Bo'), c = join('Cy');
    befriend(a, b, W0); befriend(a, c, W0); befriend(b, c, W0);
    // Week 1: Alex wins and goes up to Silver.
    let [va] = finishWeek([a, b, c], [100, 60, 10]);
    assert.equal(va.me.tierName, 'Silver');
    // Cy was last but already at Bronze: stays.
    const vc = s.sync(c.id, c.secret, { week: W1, xp: 0 });
    assert.equal(vc.me.tierName, 'Bronze');
    assert.equal(vc.result.change, 'stay');
  });
  test('a lone player never moves tiers', () => {
    const a = join('Alex');
    s.sync(a.id, a.secret, { week: W0, xp: 500 });
    const v = s.sync(a.id, a.secret, { week: W1, xp: 0 });
    assert.equal(v.me.tierName, 'Bronze');
  });
  test('syncing again in the same week does not settle twice', () => {
    const a = join('Alex'), b = join('Bo');
    befriend(a, b, W0);
    finishWeek([a, b], [100, 0]);
    const v = s.sync(a.id, a.secret, { week: W1, xp: 10 });
    assert.equal(v.me.tierName, 'Silver');
  });
});
