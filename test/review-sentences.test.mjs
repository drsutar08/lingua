// Sentences saved from tutor corrections: how they are stored and how they come back in review.
// Run with: npm test
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { addCustomWord, cardKey, sentenceReviewItem, MAX_SENTENCE_WORDS } from '../src/game.js';

const POOL = ['Hello', 'Cheese', 'Pasta', 'Train', 'Like', 'Water'];
const noShuffle = (a) => [...a];

const state = () => ({ srs: {}, vocab: [] });

describe('saving a corrected sentence', () => {
  test('is stored as a custom sentence card, due now', () => {
    const s = state();
    assert.equal(addCustomWord(s, 'es', 'Me gusta la pasta.', 'I like pasta.', { sentence: true }), 'added');
    const c = s.srs[cardKey('es', 'Me gusta la pasta.')];
    assert.equal(c.custom, true);
    assert.equal(c.sentence, true);
    assert.ok(c.due <= Date.now());
  });
  test('allows a sentence where a single word would be too long', () => {
    const s = state();
    const long = 'Quiero comprar un billete para el tren de la mañana';
    assert.equal(addCustomWord(s, 'es', long, 'I want a ticket', {}), 'invalid');
    assert.equal(addCustomWord(s, 'es', long, 'I want to buy a ticket for the morning train', { sentence: true }), 'added');
  });
  test('rejects a translation too long for the word tiles', () => {
    const s = state();
    const en = Array.from({ length: MAX_SENTENCE_WORDS + 1 }, (_, i) => `w${i}`).join(' ');
    assert.equal(addCustomWord(s, 'es', 'Hola', en, { sentence: true }), 'invalid');
  });
});

describe('reviewing saved sentences', () => {
  const card = (w, m) => ({ key: cardKey('es', w), lang: 'es', w, m, sentence: true });

  test('becomes a build-the-sentence exercise with two extra tiles', () => {
    const it = sentenceReviewItem(card('Me gusta la pasta.', 'I like pasta.'), POOL, noShuffle);
    assert.equal(it.t, 'build');
    assert.equal(it.prompt, 'Me gusta la pasta.');
    assert.deepEqual(it.answer, ['I', 'like', 'pasta.']);
    assert.equal(it.card, cardKey('es', 'Me gusta la pasta.'));
    assert.equal(it.extra.length, 2);
  });
  test('extra tiles never repeat a word from the answer, ignoring case and punctuation', () => {
    const it = sentenceReviewItem(card('x', 'I like pasta.'), POOL, noShuffle);
    assert.deepEqual(it.extra, ['hello', 'cheese']); // 'Pasta' and 'Like' are skipped
  });
});
