import { Platform, Share, Linking } from 'react-native';
import { get, save } from './storage';
import { normalizeAnswer, toText } from '../utils/localizedText';

const VOCAB_KEY = (lang) => `offline_vocab_${String(lang || 'IZON').toUpperCase()}`;
const CULTURE_KEY = (lang) => `offline_culture_${String(lang || 'IZON').toUpperCase()}`;
const RULES_KEY = 'offline_pronunciation_rules';
const CACHE_TTL = 7 * 24 * 60 * 60 * 1000; // 7 days

export const DEFAULT_PRONUNCIATION_RULES = [
  {
    symbol: 'ẹ',
    name: 'Open "eh"',
    soundsLike: 'Like the "e" in "bed" or "pet"',
    mouthTip: 'Relax your tongue slightly lower than a tight "ey".',
    exampleWord: 'Ẹniẹrẹbe',
    exampleSoundsLike: 'Eh-nee-eh-reh-beh',
    exampleMeaning: 'My name is...',
    appliesTo: 'Izon & Ogbia',
  },
  {
    symbol: 'ị',
    name: 'Soft "ih"',
    soundsLike: 'Like the "i" in "sit" or "bit"',
    mouthTip: 'Shorter and softer than "ee" in "see".',
    exampleWord: 'Ịrẹ',
    exampleSoundsLike: 'Ee-reh',
    exampleMeaning: 'Name',
    appliesTo: 'Izon & Ogbia',
  },
  {
    symbol: 'ọ',
    name: 'Open "aw"',
    soundsLike: 'Like the "aw" in "law" or "caught"',
    mouthTip: 'Round your lips gently as if saying "awe".',
    exampleWord: 'Ọnu',
    exampleSoundsLike: 'Aw-noo',
    exampleMeaning: 'Mouth (Ogbia)',
    appliesTo: 'Izon & Ogbia',
  },
  {
    symbol: 'ụ / u`',
    name: 'Soft "oo"',
    soundsLike: 'Like the "oo" in "book" or "good"',
    mouthTip: 'Less tight than "boot".',
    exampleWord: 'Fụrụ',
    exampleSoundsLike: 'Foo-roo',
    exampleMeaning: 'Wind (Izon)',
    appliesTo: 'Izon & Ogbia',
  },
  {
    symbol: 'gb',
    name: 'Single "gb" beat',
    soundsLike: 'Say "g" and "b" at the exact same moment',
    mouthTip: 'Do not say "guh-buh" — release lips and tongue together, like in "Igbo".',
    exampleWord: 'Igbogi',
    exampleSoundsLike: 'Ee-gboh-gee',
    exampleMeaning: 'Money (Ogbia)',
    appliesTo: 'Izon & Ogbia',
  },
  {
    symbol: 'kp',
    name: 'Crisp "kp" pop',
    soundsLike: 'Say "k" and "p" in one unified tap',
    mouthTip: 'Close lips and throat lightly, then pop open together.',
    exampleWord: 'Ekpom',
    exampleSoundsLike: 'Eh-kpom',
    exampleMeaning: 'Basket (Ogbia)',
    appliesTo: 'Izon & Ogbia',
  },
  {
    symbol: 'gh / bh',
    name: 'Gentle throat or lip stop',
    soundsLike: 'Soft voiced breath — never harsh',
    mouthTip: 'For "gh", vibrate lightly in the throat; for Ogbia "bh", close lips gently.',
    exampleWord: 'Aghain',
    exampleSoundsLike: 'Ah-ghine',
    exampleMeaning: 'No (Izon)',
    appliesTo: 'Izon & Ogbia',
  },
];

// Compact bundled seed so dictionary, translator, and conversation work even on first launch offline
const CORE_SEED = {
  IZON: [
    { id: 'iz-seed-1', word: 'Do', english: 'Hello / Greetings', howItSounds: 'Doh', category: 'greetings', dialect: 'Kolokuma' },
    { id: 'iz-seed-2', word: 'Aua', english: 'Thank you', howItSounds: 'Ah-oo-ah', category: 'greetings', dialect: 'Kolokuma' },
    { id: 'iz-seed-3', word: 'E duba emi', english: 'I am fine', howItSounds: 'Eh doo-bah eh-mee', category: 'greetings', dialect: 'Kolokuma' },
    { id: 'iz-seed-4', word: 'Ẹniẹrẹbe', english: 'My name is', howItSounds: 'Eh-nee-eh-reh-beh', category: 'greetings', dialect: 'Kolokuma' },
    { id: 'iz-seed-5', word: 'Beni', english: 'Water', howItSounds: 'Beh-nee', category: 'nature', dialect: 'Kolokuma' },
    { id: 'iz-seed-6', word: 'Fiyai', english: 'Food', howItSounds: 'Fee-yah-ee', category: 'food', dialect: 'Kolokuma' },
    { id: 'iz-seed-7', word: 'Wari', english: 'House / Home', howItSounds: 'Wah-ree', category: 'family', dialect: 'Kolokuma' },
    { id: 'iz-seed-8', word: 'Aghain', english: 'No', howItSounds: 'Ah-ghine', category: 'basics', dialect: 'Kolokuma' },
    { id: 'iz-seed-9', word: 'Ĩyẽ', english: 'Yes', howItSounds: 'Een-yeh', category: 'basics', dialect: 'Kolokuma' },
    { id: 'iz-seed-10', word: 'Dau', english: 'Father', howItSounds: 'Dah-oo', category: 'family', dialect: 'Kolokuma' },
    { id: 'iz-seed-11', word: 'Yin', english: 'Mother', howItSounds: 'Yeen', category: 'family', dialect: 'Kolokuma' },
    { id: 'iz-seed-12', word: 'Opu', english: 'Big / Great', howItSounds: 'Oh-poo', category: 'basics', dialect: 'Kolokuma' },
  ],
  OGBIA: [
    { id: 'og-seed-1', word: 'Adodón', english: 'Good morning / Greetings', howItSounds: 'Ah-doh-don', category: 'greetings', dialect: null },
    { id: 'og-seed-2', word: 'Omu', english: 'Water', howItSounds: 'Oh-moo', category: 'nature', dialect: null },
    { id: 'og-seed-3', word: 'Igbogi', english: 'Money', howItSounds: 'Ee-gboh-gee', category: 'basics', dialect: null },
    { id: 'og-seed-4', word: 'Ekpom', english: 'Basket', howItSounds: 'Eh-kpom', category: 'basics', dialect: null },
    { id: 'og-seed-5', word: 'Ọnu', english: 'Mouth', howItSounds: 'Aw-noo', category: 'basics', dialect: null },
    { id: 'og-seed-6', word: 'Emì nua', english: 'It is good / Thank you', howItSounds: 'Eh-mee noo-ah', category: 'greetings', dialect: null },
  ],
};

function normalizeLang(lang) {
  return String(lang || 'IZON').toUpperCase().startsWith('OGB') ? 'OGBIA' : 'IZON';
}

export async function cacheVocabulary(lang, items) {
  if (!Array.isArray(items) || items.length === 0) return;
  const code = normalizeLang(lang);
  await save(VOCAB_KEY(code), items, { ttl: CACHE_TTL });
}

export async function getCachedVocabulary(lang) {
  const code = normalizeLang(lang);
  const stored = await get(VOCAB_KEY(code), { defaultValue: null });
  if (Array.isArray(stored) && stored.length > 0) return stored;
  return CORE_SEED[code] || CORE_SEED.IZON;
}

export async function cacheCultureData(lang, data) {
  if (!data) return;
  const code = normalizeLang(lang);
  await save(CULTURE_KEY(code), data, { ttl: CACHE_TTL });
}

export async function getCachedCultureData(lang) {
  const code = normalizeLang(lang);
  const stored = await get(CULTURE_KEY(code), { defaultValue: null });
  return stored || { proverbs: [], stories: [] };
}

export async function cachePronunciationRules(rules) {
  if (!Array.isArray(rules) || rules.length === 0) return;
  await save(RULES_KEY, rules, { ttl: CACHE_TTL });
}

export async function getCachedPronunciationRules() {
  const stored = await get(RULES_KEY, { defaultValue: null });
  if (Array.isArray(stored) && stored.length > 0) return stored;
  return DEFAULT_PRONUNCIATION_RULES;
}

export async function searchOfflineVocabulary(lang, query) {
  const list = await getCachedVocabulary(lang);
  const q = normalizeAnswer(query);
  if (!q) return list.slice(0, 20);
  return list.filter((item) => {
    const word = normalizeAnswer(item.word || item.izonWord || '');
    const english = normalizeAnswer(item.english || item.englishTranslation || '');
    const sound = normalizeAnswer(item.howItSounds || item.pronunciation || '');
    const dialect = normalizeAnswer(item.dialect || '');
    return word.includes(q) || english.includes(q) || sound.includes(q) || (dialect && dialect.includes(q));
  });
}

export async function translateOffline(text, from = 'EN', to = 'IZON') {
  const clean = normalizeAnswer(text);
  const fromCode = String(from || 'EN').toUpperCase();
  const lang = fromCode === 'EN' ? normalizeLang(to) : normalizeLang(fromCode);
  const vocab = await getCachedVocabulary(lang);

  if (!clean) {
    return { translated: '', howItSounds: '', alternatives: [], wordBreakdown: [], fromOfflineCache: true };
  }

  const exact = vocab.find((item) => {
    const w = normalizeAnswer(item.word || item.izonWord || '');
    const e = normalizeAnswer(item.english || item.englishTranslation || '');
    return fromCode === 'EN' ? e === clean || e.includes(clean) : w === clean || w.includes(clean);
  });

  if (exact) {
    return {
      translated: fromCode === 'EN' ? (exact.word || exact.izonWord) : (exact.english || exact.englishTranslation),
      howItSounds: exact.howItSounds || exact.pronunciation || '',
      dialect: exact.dialect || null,
      alternatives: [],
      wordBreakdown: [
        {
          source: text,
          target: fromCode === 'EN' ? (exact.word || exact.izonWord) : (exact.english || exact.englishTranslation),
          note: exact.dialect ? `${lang} (${exact.dialect}) — offline cache` : `${lang} — offline cache`,
        },
      ],
      fromOfflineCache: true,
    };
  }

  const tokens = clean.split(' ').filter(Boolean);
  const breakdown = [];
  const translatedParts = tokens.map((tok) => {
    const hit = vocab.find((item) => {
      const w = normalizeAnswer(item.word || item.izonWord || '');
      const e = normalizeAnswer(item.english || item.englishTranslation || '');
      return fromCode === 'EN' ? e.split(/\s+|\/|,/).includes(tok) : w === tok;
    });
    if (hit) {
      const target = fromCode === 'EN' ? (hit.word || hit.izonWord) : (hit.english || hit.englishTranslation);
      breakdown.push({ source: tok, target, note: hit.howItSounds || hit.pronunciation || '' });
      return target;
    }
    return tok;
  });

  return {
    translated: translatedParts.join(' '),
    howItSounds: breakdown.map((b) => b.note).filter(Boolean).join(' '),
    alternatives: [],
    wordBreakdown: breakdown,
    fromOfflineCache: true,
  };
}

export async function converseOffline(message, lang = 'IZON') {
  const code = normalizeLang(lang);
  const tr = await translateOffline(message || 'hello', 'EN', code);
  const greetingFallback = code === 'OGBIA' ? 'Adodón! Emì nua.' : 'Do! E duba emi.';
  return {
    userMessage: {
      id: `u-off-${Date.now()}`,
      sender: 'user',
      text: toText(message, ''),
      translation: tr.translated || message,
      timestamp: new Date().toISOString(),
      status: 'offline',
    },
    botMessage: {
      id: `b-off-${Date.now() + 1}`,
      sender: 'bot',
      text: tr.translated && tr.wordBreakdown?.length ? tr.translated : greetingFallback,
      translation: tr.howItSounds
        ? `Offline practice (${tr.howItSounds}) — reconnect for full dialogue history.`
        : 'Offline practice mode — showing cached phrase response.',
      timestamp: new Date().toISOString(),
      status: 'offline',
    },
    fromOfflineCache: true,
  };
}

export function getOfflinePhrasebookUrl(lang = 'IZON') {
  const code = normalizeLang(lang);
  const base =
    Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : process.env.EXPO_PUBLIC_API_URL
        ? process.env.EXPO_PUBLIC_API_URL.replace(/\/api\/?$/, '')
        : 'https://lorek.onrender.com';
  return `${base}/api/offline-phrasebook?lang=${code}`;
}

export async function downloadOfflinePhrasebook(lang = 'IZON') {
  const code = normalizeLang(lang);
  const label = code === 'OGBIA' ? 'ogbia' : 'izon';
  const url = getOfflinePhrasebookUrl(code);
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const a = document.createElement('a');
    a.href = url;
    a.download = `lorek-${label}-phrasebook.html`;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return { ok: true, url };
  }
  await Linking.openURL(url);
  return { ok: true, url };
}

export async function shareOfflinePhrasebook(lang = 'IZON', via = 'share') {
  const code = normalizeLang(lang);
  const label = code === 'OGBIA' ? 'Ogbia' : 'Izon';
  const url = getOfflinePhrasebookUrl(code);
  const message = `Learn ${label} offline with Lorek! Includes dialect tags, pronunciation guide (gb, kp, tones), proverbs & cultural notes. Download the HTML phrasebook here: ${url}`;

  if (via === 'whatsapp') {
    const waUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(waUrl, '_blank', 'noopener,noreferrer');
      return { ok: true, url: waUrl };
    }
    await Linking.openURL(waUrl);
    return { ok: true, url: waUrl };
  }

  try {
    await Share.share({ message, title: `Lorek ${label} Offline Phrasebook`, url });
    return { ok: true, url };
  } catch (_err) {
    // Fallback to WhatsApp or copying URL on web if native Share unavailable
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(url);
      return { ok: true, copied: true, url };
    }
    return { ok: false, url };
  }
}
