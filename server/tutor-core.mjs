// The AI tutor itself: prompt, output shape and the Claude call. Shared by the Node server (tutor.mjs)
// and the Cloudflare Worker (worker.mjs), so it uses nothing specific to either.
import Anthropic from '@anthropic-ai/sdk';

export const DEFAULT_MODEL = 'claude-opus-5-5';

const LANGS = {
  es: 'Spanish (Spain)', fr: 'French', ja: 'Japanese', de: 'German', ko: 'Korean',
  zh: 'Mandarin Chinese (simplified characters)', it: 'Italian', hi: 'Hindi (Devanagari script)', pt: 'European Portuguese', nl: 'Dutch',
  ru: 'Russian', ar: 'Modern Standard Arabic (no vowel marks)', tr: 'Turkish', id: 'Indonesian', sv: 'Swedish', pl: 'Polish',
};

// How to romanize the languages that don't use Latin letters
const ROMAN_STYLE = {
  ja: 'Hepburn romaji with long vowels written out (koohii, ohayou) and particles as said (wa, o)',
  zh: 'Hanyu Pinyin with tone marks',
  ko: 'Revised Romanization of Korean',
  hi: 'simple everyday romanization without diacritics (aap kaise hain?)',
  ru: 'simple Latin transliteration without accents (Kak dela?)',
  ar: 'simple romanization with doubled vowels for long sounds (kayfa haaluk?)',
};

// The shape every tutor turn comes back in
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'reply_en', 'reply_roman', 'correction', 'suggestions', 'done'],
  properties: {
    reply: { type: 'string', description: 'Your next line in the target language. One or two short sentences.' },
    reply_en: { type: 'string', description: 'English translation of reply.' },
    reply_roman: { type: 'string', description: 'Pronunciation guide for reply in Latin letters (see instructions). Empty for Latin-script languages.' },
    correction: {
      type: 'object',
      additionalProperties: false,
      required: ['needed', 'fixed', 'fixed_en', 'note'],
      properties: {
        needed: { type: 'boolean', description: "True only if the learner's last message had a real mistake." },
        fixed: { type: 'string', description: "The learner's last message, corrected. Empty if not needed." },
        fixed_en: { type: 'string', description: 'Short, natural English translation of correction.fixed. Empty if not needed.' },
        note: { type: 'string', description: 'A short, kind explanation in English. Empty if not needed.' },
      },
    },
    suggestions: {
      type: 'array',
      description: '2-3 short things the learner could say next, in the target language.',
      items: {
        type: 'object', additionalProperties: false, required: ['text', 'en', 'roman'],
        properties: { text: { type: 'string' }, en: { type: 'string' }, roman: { type: 'string', description: 'Pronunciation guide, or empty for Latin-script languages.' } },
      },
    },
    done: { type: 'boolean', description: 'True when the scene goal is reached and you have said goodbye.' },
  },
};

function systemPrompt({ lang, scene, unit, gender, free }) {
  const topic = String(scene.setup).replace(/\s+/g, ' ').slice(0, 80); // free chat: the learner picks this, so keep it short
  const intro = free
    ? `You are a warm, patient ${LANGS[lang]} conversation partner chatting with a beginner learner (about CEFR A1 to A2, unit ${unit + 1} of a beginner course). This is an open, friendly chat, not a scripted role-play.

The learner wants to talk about: ${topic}. If that is not a suitable topic for a language lesson, chat about everyday life instead.
`
    : `You are a warm, patient ${LANGS[lang]} tutor running a short role-play with a beginner learner (about CEFR A1, unit ${unit + 1} of a beginner course).

Scene: ${scene.title}. ${scene.setup}
`;
  return `${intro}${gender === 'female' || gender === 'male' ? `The learner is ${gender}. When you suggest or correct what the learner says, use the forms a ${gender} speaker would use (this matters in languages like Hindi, French, Portuguese, Korean, Russian, Polish and Arabic).` : "The learner has not given a gender; when the learner's words need a gendered form, use the masculine form and do not correct their choice of gender."}
${free ? 'Chat as yourself, a friendly local.' : 'You play the other person in the scene. Stay in character.'}

How to reply:
- Write "reply" only in ${LANGS[lang]}, using simple, common words and short sentences a beginner can read. Ask one question at a time to keep the conversation going.
- Give an English translation in "reply_en".
- ${ROMAN_STYLE[lang] ? `Give a pronunciation guide in "reply_roman" and in each suggestion's "roman": ${ROMAN_STYLE[lang]}.` : 'Leave "reply_roman" and each suggestion\'s "roman" empty.'}${lang === 'ja' ? ' Write Japanese in hiragana and katakana only, with a space between words, because the learner is a beginner.' : ''}
- Look at the learner's last message. If it has a real mistake (wrong word, grammar, or it was written in English), set correction.needed to true, put a corrected ${LANGS[lang]} version in correction.fixed, and explain briefly and kindly in English in correction.note. Ignore missing accents, capital letters and punctuation. If it is fine, set needed to false and leave fixed and note empty.
- If the learner writes in English, understand them, gently show how to say it in ${LANGS[lang]} as a correction, and carry on.
- Offer 2-3 short suggestions the learner could say next.
${free ? '- This is an open chat: keep it going naturally, never say goodbye unless the learner does, and always set done to false.' : '- After about six exchanges, or once the scene goal is met, wrap up kindly, say goodbye, and set done to true.'}`;
}

// Checks and tidies a request body from the app. Returns the tutor arguments, or null if the request is bad.
export function parseTutorRequest(body) {
  const { lang, scene, unit = 0, gender = 'unspecified', messages = [], free = false } = body || {};
  if (!LANGS[lang] || !scene?.title || !Array.isArray(messages) || messages.length > 40) return null;
  return {
    lang,
    scene: { title: String(scene.title), setup: String(scene.setup || '') },
    unit: Number(unit) || 0,
    gender: ['female', 'male'].includes(gender) ? gender : 'unspecified',
    messages: messages.map((m) => ({ role: m.role === 'tutor' ? 'tutor' : 'learner', text: String(m.text || '').slice(0, 500) })),
    free: free === true,
  };
}

export async function tutorTurn(client, model, { lang, scene, unit, gender, messages, free }) {
  const history = messages.map((m) => ({ role: m.role === 'tutor' ? 'assistant' : 'user', content: m.text }));
  if (!history.length || history[0].role !== 'user') history.unshift({ role: 'user', content: '(Start the role-play: greet me and open the scene.)' });

  const response = await client.beta.messages.create({
    model,
    max_tokens: 2000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default', // if the model declines, the API retries on a fallback model in the same call
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: systemPrompt({ lang, scene, unit, gender, free }),
    messages: history,
  });

  if (response.stop_reason === 'refusal') {
    return { reply: '…', reply_en: "Let's get back to the scene.", correction: { needed: false, fixed: '', note: '' }, suggestions: [], done: false };
  }
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return JSON.parse(text);
}

// Turns an error from tutorTurn into the status and message the app shows. Returns null for an unexpected error.
// The SDK does not throw when it is created without credentials; it fails on the first request with
// "Could not resolve authentication method", so that counts as 'no credentials' too.
export function tutorError(err) {
  if (/Could not resolve authentication method/i.test(err?.message || '')) return [500, 'The tutor server has no Anthropic credentials. Set ANTHROPIC_API_KEY and restart it.'];
  if (err instanceof Anthropic.AuthenticationError) return [500, 'The server has no valid ANTHROPIC_API_KEY.'];
  if (err instanceof Anthropic.RateLimitError) return [429, 'The tutor is busy. Try again in a moment.'];
  if (err instanceof Anthropic.APIError) return [502, `Claude API error ${err.status}`];
  if (err instanceof SyntaxError) return [502, 'The tutor reply could not be read. Try again.'];
  return null;
}

export const TOKEN_ERROR = 'This server needs an access token. Add it in Settings › AI tutor server.';
