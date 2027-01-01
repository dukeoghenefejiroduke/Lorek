import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

export interface VocabItem {
  id: string;
  word: string;
  english: string;
  howItSounds: string;
  soundTip?: string;
  category: string;
  dialect: string;
  example?: string;
  exampleEnglish?: string;
  lang: 'IZON' | 'OGBIA';
}

export interface ExerciseItem {
  id: string;
  type: 'multiple-choice' | 'translation' | 'fill-blank' | 'matching' | 'sentence-builder' | 'dialogue' | 'listening';
  difficulty: string;
  prompt: string;
  word?: string;
  howItSounds?: string;
  scenarioContext?: string;
  scenarioFeedback?: string;
  audioUrl?: string | null;
  options?: Array<{ id: string; text: string; isCorrect: boolean; howItSounds?: string; tip?: string }>;
  correctAnswer?: string;
  acceptableAnswers?: string[];
  pairs?: Array<{ left: string; right: string }>;
  wordTiles?: string[];
  speakerLabel?: string;
  speakerLine?: string;
  speakerSoundsLike?: string;
  speakerEnglish?: string;
  points: number;
  hint?: string;
}

export interface LessonData {
  id: string;
  unitIndex: number;
  unitTitle: string;
  order: number;
  title: string;
  type: string;
  category: string;
  estimatedMinutes: number;
  introduction: string;
  vocabulary: Array<{
    word: string;
    english: string;
    howItSounds: string;
    soundTip?: string;
  }>;
  grammarTips: Array<{
    title: string;
    explanation: string;
  }>;
  examples: Array<{
    native: string;
    english: string;
    howItSounds: string;
  }>;
  culturalNotes: string[];
  exercises: ExerciseItem[];
}

export interface UnitData {
  id: string;
  title: string;
  summary: string;
  lessons: LessonData[];
}

export interface ProverbItem {
  id: string;
  lang: 'IZON' | 'OGBIA';
  native: string;
  howItSounds: string;
  literal: string;
  meaning: string;
  whenToUse: string;
  category: string;
}

export interface CultureStory {
  id: string;
  lang: 'IZON' | 'OGBIA' | 'ALL';
  title: string;
  category: string;
  summary: string;
  details: string;
  imageKey: 'attire' | 'elder' | 'river';
}

export interface PronunciationRule {
  symbol: string;
  name: string;
  soundsLike: string;
  mouthTip: string;
  exampleWord: string;
  exampleSoundsLike: string;
  exampleMeaning: string;
  appliesTo: string;
}

export interface ContributionEntry {
  id: string;
  languageCode: string;
  phrase: string;
  englishMeaning: string;
  howItSounds: string;
  contextNote: string;
  contributorName: string;
  createdAt: string;
}

export interface LanguageMeta {
  code: string;
  name: string;
  nativeName: string;
  region: string;
  dialects: string[];
  greeting: string;
  thankYou: string;
  status: 'live' | 'contribute-only';
  notInGoogleTranslate: boolean;
  description: string;
  wordOrderNote: string;
}

const ROOT_DIR = process.cwd();
const PACKS_DIR = path.join(ROOT_DIR, 'backend', 'src', 'translation', 'packs');
const SCRIPTS_DIR = path.join(ROOT_DIR, 'backend', 'src', 'scripts');

function readJsonSafe<T>(filePath: string, fallback: T): T {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const SPECIAL_PRONUNCIATIONS: Record<string, string> = {
  'ibasa': 'Ee-bah-sah',
  'seridou': 'Seh-ree-doh',
  'baidẹ': 'Bah-ee-deh',
  'dó': 'Doh',
  'buburudẹ': 'Boo-boo-roo-deh',
  'búnù dá sèri': 'Boo-noo dah seh-ree',
  'di mu': 'Dee moo',
  'baị': 'Bah-ee',
  'tubara': 'Too-bah-rah',
  'tubara?': 'Too-bah-rah?',
  'emi': 'Eh-mee',
  'nua': 'Noo-ah',
  'nua doo': 'Noo-ah doh',
  'ondutimi': 'On-doo-tee-mee',
  'ịrẹ': 'Ee-reh',
  'ịnẹ ịrẹ': 'Ee-neh ee-reh',
  'ẹniẹrẹbe': 'Eh-nee-eh-reh-beh',
  'te ịrẹ?': 'Teh ee-reh?',
  'pasisei': 'Pah-see-say',
  'mbana': 'Mm-bah-nah',
  'dílà': 'Dee-lah',
  'ibuomo': 'Ee-bwo-moh',
  'inyòo': 'Een-yoh',
  'aghain': 'Ah-ghine (soft throat g)',
  'koide': 'Koy-deh',
  'seri': 'Seh-ree',
  'beni': 'Beh-nee',
  'indi': 'Een-dee',
  'dada': 'Dah-dah',
  'ina': 'Ee-nah',
  'bo': 'Boh',
  'mu': 'Moo',
  'tobou': 'Toh-boh',
  'wari': 'Wah-ree',
  'aru': 'Ah-roo',
  'fiyai': 'Fee-yah-ee',
  'fun': 'Foon',
  'obiri': 'Oh-bee-ree',
  'ọmọ': 'Aw-maw',
  'ạmum': 'Ah-moom',
  'ạguo': 'Ah-gwo',
  'otu': 'Oh-too',
  'ade': 'Ah-deh',
  'emugh': 'Eh-moogh',
  'ekpom': 'Eh-kpom (press k+p together)',
  'ẹnụr': 'Eh-noor',
  'ẹnur': 'Eh-noor',
  'ẹnam': 'Eh-nam',
  'ọba': 'Aw-bah',
  'asido': 'Ah-see-doh',
  'igbogi': 'Ee-gboh-gee (heavy gb)',
  'azib`a': 'Ah-zee-bah',
  'aziba': 'Ah-zee-bah',
  'mí': 'Mee',
  'wá': 'Wah',
  'adodón': 'Ah-doh-don',
  'obodo': 'Oh-boh-doh',
  'abobh': 'Ah-bob (soft b)',
  'egberb`a': 'Eh-gbeh-bah',
  'ad`írí': 'Ah-dee-ree',
  'á`da': 'Ah-dah',
  'ạyíga': 'Ah-yee-gah',
  'ologbó': 'Oh-loh-gboh',
  'osókpó': 'Oh-soh-kpoh'
};

export function buildHowItSounds(text: string): { guide: string; tip?: string } {
  const cleaned = text
    .replace(/`/g, '')
    .trim();
  const key = cleaned.toLowerCase();

  let tip: string | undefined;
  if (/gb/i.test(cleaned)) {
    tip = "Say 'g' and 'b' together in one beat, as in 'ig-bo'.";
  } else if (/kp/i.test(cleaned)) {
    tip = "Press lips and throat together for 'kp' in one crisp pop.";
  } else if (/gh/i.test(cleaned)) {
    tip = "Soft 'gh' from the back of the throat, gentler than a hard 'g'.";
  } else if (/bh/i.test(cleaned)) {
    tip = "Gentle 'b' sound without puffing air.";
  } else if (/[ẹịọụạ]/i.test(cleaned)) {
    tip = "Under-dotted vowels sound slightly more open and relaxed.";
  }

  if (SPECIAL_PRONUNCIATIONS[key]) {
    return { guide: SPECIAL_PRONUNCIATIONS[key], tip };
  }

  // Handle slash-separated alternatives cleanly
  if (cleaned.includes('/')) {
    const firstPart = cleaned.split('/')[0].trim();
    const firstKey = firstPart.toLowerCase();
    if (SPECIAL_PRONUNCIATIONS[firstKey]) {
      return { guide: SPECIAL_PRONUNCIATIONS[firstKey], tip };
    }
  }

  const normalized = cleaned
    .replace(/[.,!?;:]/g, '')
    .replace(/ẹ/g, 'eh')
    .replace(/ị/g, 'ih')
    .replace(/ọ/g, 'aw')
    .replace(/ụ/g, 'oo')
    .replace(/ạ/g, 'ah')
    .replace(/[àáâ]/g, 'ah')
    .replace(/[èéê]/g, 'eh')
    .replace(/[ìíî]/g, 'ee')
    .replace(/[òóô]/g, 'oh')
    .replace(/[ùúû]/g, 'oo');

  const words = normalized.split(/\s+/).filter(Boolean).slice(0, 6);
  const formatted = words
    .map((w) => {
      const syllables = w
        .replace(/([aeiouy]{1,2})(?=[^aeiouy]{1,2}[aeiouy])/gi, '$1-')
        .replace(/--+/g, '-');
      return syllables.charAt(0).toUpperCase() + syllables.slice(1);
    })
    .join(' ');

  return { guide: formatted || cleaned, tip };
}

function loadRawIzonCurriculum(): any[] {
  const filePath = path.join(SCRIPTS_DIR, 'Izo', 'seedCurriculum.js');
  const raw = fs.readFileSync(filePath, 'utf8');
  const startMatch = raw.indexOf('const curriculum = [');
  const endMarker = '\n\n// ============================================================\n// HELPERS';
  const endMatch = raw.indexOf(endMarker, startMatch);
  if (startMatch === -1 || endMatch === -1) {
    return [];
  }
  const snippet = raw.slice(startMatch, endMatch) + '\ncurriculum;';
  try {
    return vm.runInNewContext(snippet) as any[];
  } catch {
    return [];
  }
}

const rawIzonLookup = readJsonSafe<Array<{ id: number; izon_context: string; text: string }>>(
  path.join(PACKS_DIR, 'izo', 'IzonLookup.json'),
  []
);
const rawIzonReverse = readJsonSafe<Record<string, string[]>>(
  path.join(PACKS_DIR, 'izo', 'EnglishReverseLookup.json'),
  {}
);
const rawOgbiaLookup = readJsonSafe<{ entries?: Array<any> }>(
  path.join(PACKS_DIR, 'ogb', 'ogbiaLookup.json'),
  { entries: [] }
);
const rawOgbiaReverse = readJsonSafe<{ index?: Record<string, Array<{ ogbia: string; category?: string }>> }>(
  path.join(PACKS_DIR, 'ogb', 'ogbiaEnglishReverse.json'),
  { index: {} }
);
const rawOgbiaDictionary = readJsonSafe<Record<string, any>>(
  path.join(PACKS_DIR, 'ogb', 'ogbiaDictionary.json'),
  {}
);
const rawIzonGrammar = readJsonSafe<Record<string, any>>(
  path.join(PACKS_DIR, 'izo', 'IzonGrammarRules.json'),
  {}
);
const rawOgbiaGrammar = readJsonSafe<Record<string, any>>(
  path.join(PACKS_DIR, 'ogb', 'ogbiaGrammarRules.json'),
  {}
);

function buildIzonUnits(): UnitData[] {
  const rawUnits = loadRawIzonCurriculum();
  return rawUnits.map((unitObj, uIdx) => {
    const unitTitle = String(unitObj.unit || `Unit ${uIdx + 1}`).replace(/—/g, '·');
    const lessons: LessonData[] = (unitObj.lessons || []).map((lesson: any, lIdx: number) => {
      const vocab = (lesson.content?.vocabulary || []).map((v: any) => {
        const word = String(v.izon || '').trim();
        const { guide, tip } = buildHowItSounds(word);
        return {
          word,
          english: String(v.english || '').trim(),
          howItSounds: guide,
          soundTip: tip
        };
      });

      const grammarTips = (lesson.content?.grammar || []).map((g: any) => ({
        title: String(g.title?.english || 'Helpful Tip'),
        explanation: String(g.explanation?.english || '')
      }));

      if (grammarTips.length === 0) {
        grammarTips.push({
          title: 'Word Order Tip',
          explanation:
            'In Izon, the action word (verb) naturally lands at the end of a thought — for example: "beni ni piri" literally flows as "water me give".'
        });
      }

      const examples = (lesson.content?.examples || []).map((ex: any) => {
        const native = String(ex.izon || '').trim();
        const { guide } = buildHowItSounds(native);
        return {
          native,
          english: String(ex.english || '').trim(),
          howItSounds: guide
        };
      });

      const culturalNotes = (lesson.content?.culturalNotes || [])
        .map((c: any) => String(c.english || '').trim())
        .filter(Boolean);

      const exercises: ExerciseItem[] = (lesson.exercises || []).map((ex: any, eIdx: number) => {
        if (ex.type === 'multiple-choice') {
          return {
            id: `iz-u${uIdx + 1}-l${lIdx + 1}-e${eIdx + 1}`,
            type: 'multiple-choice',
            difficulty: ex.difficulty || 'easy',
            prompt: String(ex.question?.english || 'Choose the right match'),
            options: (ex.options || []).map((opt: any) => ({
              id: String(opt.id || opt.english),
              text: String(opt.izon || opt.english || ''),
              isCorrect: Boolean(opt.isCorrect)
            })),
            points: Number(ex.points || 10)
          };
        }
        const answer: string =
          typeof ex.correctAnswer === 'string'
            ? ex.correctAnswer
            : String(ex.correctAnswer?.izon || ex.correctAnswer?.english || '');
        const cleanVariants = answer
          .split('/')
          .map((s: string) => s.trim())
          .filter(Boolean);
        return {
          id: `iz-u${uIdx + 1}-l${lIdx + 1}-e${eIdx + 1}`,
          type: ex.type === 'fill-blank' ? 'fill-blank' : 'translation',
          difficulty: ex.difficulty || 'easy',
          prompt: String(ex.question?.english || 'Write the Izon phrase'),
          correctAnswer: cleanVariants[0] || answer,
          acceptableAnswers: cleanVariants,
          points: Number(ex.points || 15),
          hint: vocab[0] ? `Look closely at "${vocab[0].word}" (${vocab[0].english})` : undefined
        };
      });

      // Add a matching exercise when lesson has 3+ vocab words so learners get tactile variety
      if (vocab.length >= 3) {
        const sample: Array<{ word: string; english: string }> = vocab.slice(0, 3);
        exercises.push({
          id: `iz-u${uIdx + 1}-l${lIdx + 1}-match`,
          type: 'matching',
          difficulty: 'easy',
          prompt: 'Tap each Izon word and pair it with its English meaning.',
          pairs: sample.map((s: { word: string; english: string }) => ({ left: s.word, right: s.english })),
          points: 20
        });
      }

      // Add a Tap-to-Order Sentence Builder when the lesson has a multi-word example
      const multiWordEx = examples.find(
        (ex: { native: string; english: string; howItSounds: string }) =>
          ex.native.replace(/[,.!?]/g, '').trim().split(/\s+/).length >= 2 &&
          ex.native.replace(/[,.!?]/g, '').trim().split(/\s+/).length <= 6
      );
      if (multiWordEx) {
        const cleanTokens = multiWordEx.native.replace(/[,.!?]/g, '').trim().split(/\s+/);
        const scrambled = [...cleanTokens].sort((a, b) => a.localeCompare(b));
        if (scrambled.join(' ') === cleanTokens.join(' ') && scrambled.length >= 2) {
          scrambled.reverse();
        }
        exercises.push({
          id: `iz-u${uIdx + 1}-l${lIdx + 1}-builder`,
          type: 'sentence-builder',
          difficulty: 'easy',
          prompt: `Tap the words in order to say: "${multiWordEx.english}"`,
          wordTiles: scrambled,
          correctAnswer: cleanTokens.join(' '),
          acceptableAnswers: [cleanTokens.join(' '), multiWordEx.native],
          howItSounds: multiWordEx.howItSounds,
          hint: 'Remember: in Izon, the action word usually lands at the end.',
          points: 20
        });
      }

      // Add a Real-Life Family Dialogue Roleplay for greetings/conversation lessons
      if (lIdx === 0 || String(lesson.category || '').toLowerCase() === 'greetings') {
        exercises.push({
          id: `iz-u${uIdx + 1}-l${lIdx + 1}-dialogue`,
          type: 'dialogue',
          difficulty: 'easy',
          speakerLabel: 'Grandfather (Dada) at home',
          speakerLine: 'Seridou, ịnẹ tobou! Tubara?',
          speakerSoundsLike: 'Seh-ree-doh, ee-neh toh-boh! Too-bah-rah?',
          speakerEnglish: 'Good morning, my child! How are you?',
          prompt: 'Choose the warm, respectful reply you would say at home:',
          options: [
            {
              id: 'a',
              text: 'Koide! Emi, nua.',
              isCorrect: true,
              howItSounds: 'Koy-deh! Eh-mee, noo-ah.',
              tip: '"Koide" shows elder respect, "Emi" means I am fine, and "Nua" says thank you.'
            },
            {
              id: 'b',
              text: 'Aghain, Di Mu.',
              isCorrect: false,
              howItSounds: 'Ah-ghine, dee moo.',
              tip: 'That means "No, goodbye" — too abrupt for a morning greeting.'
            },
            {
              id: 'c',
              text: 'Pasisei, beni.',
              isCorrect: false,
              howItSounds: 'Pah-see-say, beh-nee.',
              tip: 'Always answer a greeting warmly before making a request.'
            }
          ],
          points: 20
        });
      }

      // Add a focused listening exercise on the single target greetings lesson (izon-u1-l1).
      // audioUrl stays null until a native speaker clip is approved in Content Studio.
      if (uIdx === 0 && lIdx === 0) {
        exercises.push({
          id: 'iz-u1-l1-listen',
          type: 'listening',
          difficulty: 'easy',
          word: 'Seridou',
          howItSounds: 'Seh-ree-doh',
          audioUrl: null,
          scenarioContext: 'Early morning at home in Bayelsa: you walk out and meet your grandfather (Dada) or an elder neighbour.',
          prompt: 'Listen to the greeting (or use the pronunciation guide if audio is not yet approved) and choose the right reply:',
          correctAnswer: 'Ondutimi! Emi, nua.',
          scenarioFeedback: 'Morning greeting rule: "Seridou" is used in the morning when waking up and greeting elders or family at home. Responding warmly with "Ondutimi" (or "Koide" with an elder) and "Emi, nua" shows respect. For afternoon or casual peer check-ins, use "Tubara?" rather than a rushed goodbye.',
          options: [
            {
              id: 'a',
              text: 'Ondutimi! Emi, nua.',
              isCorrect: true,
              howItSounds: 'Ohn-doo-tee-mee! Eh-mee, noo-ah.',
              tip: 'Morning greeting to an elder: answering with "Ondutimi" / "Koide" acknowledges the morning warmly, "Emi" means "I am fine", and "Nua" adds respect and thanks.'
            },
            {
              id: 'b',
              text: 'Aghain, Di Mu.',
              isCorrect: false,
              howItSounds: 'Ah-ghine, dee moo.',
              tip: 'This means "No, goodbye." Saying that in reply to a morning greeting from an elder sounds abrupt and disrespectful in Nigerian family settings.'
            },
            {
              id: 'c',
              text: 'Beni ni piri.',
              isCorrect: false,
              howItSounds: 'Beh-nee nee pee-ree.',
              tip: 'That is a request ("Give me water"). Even at home or informally with peers, greet back properly before asking for anything.'
            }
          ],
          points: 20
        });
      }

      return {
        id: `izon-u${uIdx + 1}-l${lIdx + 1}`,
        unitIndex: uIdx + 1,
        unitTitle,
        order: lIdx + 1,
        title: String(lesson.title || `Lesson ${lIdx + 1}`),
        type: String(lesson.type || 'vocabulary'),
        category: String(lesson.category || 'general'),
        estimatedMinutes: 4 + Math.min(3, Math.floor(vocab.length / 4)),
        introduction: String(lesson.content?.introduction?.english || ''),
        vocabulary: vocab,
        grammarTips,
        examples,
        culturalNotes,
        exercises
      };
    });

    return {
      id: `izon-unit-${uIdx + 1}`,
      title: unitTitle,
      summary: lessons.map((l) => l.title).slice(0, 3).join(' · '),
      lessons
    };
  });
}

function buildOgbiaUnits(): UnitData[] {
  const ogbiaLessons: LessonData[] = [
    {
      id: 'ogbia-u1-l1',
      unitIndex: 1,
      unitTitle: 'Unit 1 · Everyday Greetings & Family',
      order: 1,
      title: 'Warm Greetings in Ogbia',
      type: 'vocabulary',
      category: 'greetings',
      estimatedMinutes: 4,
      introduction:
        'Start every conversation respectfully in Ogbia (Agholo/Oloibiri). These greetings work with grandparents, uncles, aunties, and friends.',
      vocabulary: [
        { word: 'Nua', english: 'Hello / Thank you / Well done', ...(() => { const h = buildHowItSounds('Nua'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Nua doo', english: 'Thank you very much', ...(() => { const h = buildHowItSounds('Nua doo'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Mí', english: 'I / Me', ...(() => { const h = buildHowItSounds('Mí'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Wá', english: 'You', ...(() => { const h = buildHowItSounds('Wá'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Adodón', english: 'Today', ...(() => { const h = buildHowItSounds('Adodón'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Á`da', english: 'Father', ...(() => { const h = buildHowItSounds('Á`da'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Ạyíga', english: 'Baby / Little child', ...(() => { const h = buildHowItSounds('Ạyíga'); return { howItSounds: h.guide, soundTip: h.tip }; })() }
      ],
      grammarTips: [
        {
          title: 'Word Order Tip',
          explanation:
            'Good news for English speakers: Ogbia follows Subject-Verb-Object order just like English, and nearly every noun starts with a vowel like a-, e-, o-, or i-.'
        }
      ],
      examples: [
        { native: 'Nua, á`da', english: 'Thank you / Greetings, Father', howItSounds: 'Noo-ah, ah-dah' },
        { native: 'Nua doo adodón', english: 'Thank you very much today', howItSounds: 'Noo-ah doh ah-doh-don' }
      ],
      culturalNotes: [
        'In Ogbia communities around Oloibiri, Kolo, and Anyama, saying "Nua" warmly acknowledges both the person and their effort.'
      ],
      exercises: [
        {
          id: 'og-u1-l1-e1',
          type: 'multiple-choice',
          difficulty: 'easy',
          prompt: 'How do you greet someone warmly or say Thank you in Ogbia?',
          options: [
            { id: 'a', text: 'Nua', isCorrect: true },
            { id: 'b', text: 'Ạmum', isCorrect: false },
            { id: 'c', text: 'Emugh', isCorrect: false }
          ],
          points: 10
        },
        {
          id: 'og-u1-l1-e2',
          type: 'fill-blank',
          difficulty: 'easy',
          prompt: 'Complete: ____ means "Today" in Ogbia.',
          correctAnswer: 'Adodón',
          acceptableAnswers: ['Adodon', 'Adodón'],
          points: 15
        },
        {
          id: 'og-u1-l1-match',
          type: 'matching',
          difficulty: 'easy',
          prompt: 'Match each Ogbia word to its English meaning.',
          pairs: [
            { left: 'Nua doo', right: 'Thank you very much' },
            { left: 'Áda', right: 'Father' },
            { left: 'Adodón', right: 'Today' }
          ],
          points: 20
        },
        {
          id: 'og-u1-l1-builder',
          type: 'sentence-builder',
          difficulty: 'easy',
          prompt: 'Tap the words in order to say: "Thank you very much today"',
          wordTiles: ['adodón', 'Nua', 'doo'],
          correctAnswer: 'Nua doo adodón',
          acceptableAnswers: ['Nua doo adodón', 'Nua doo adodon'],
          howItSounds: 'Noo-ah doh ah-doh-don',
          hint: 'Ogbia keeps the English-like flow: greeting first, time word at the end.',
          points: 20
        },
        {
          id: 'og-u1-l1-dialogue',
          type: 'dialogue',
          difficulty: 'easy',
          speakerLabel: 'Auntie in Oloibiri',
          speakerLine: 'Nua, ạyíga! Adodón!',
          speakerSoundsLike: 'Noo-ah, ah-yee-gah! Ah-doh-don!',
          speakerEnglish: 'Warm greetings, little one! Good day today!',
          prompt: 'How do you reply warmly in Ogbia?',
          options: [
            {
              id: 'a',
              text: 'Nua doo!',
              isCorrect: true,
              howItSounds: 'Noo-ah doh!',
              tip: '"Nua doo!" expresses warm gratitude and respect.'
            },
            {
              id: 'b',
              text: 'Abobh!',
              isCorrect: false,
              howItSounds: 'Ah-bob!',
              tip: '"Abobh" means salt.'
            },
            {
              id: 'c',
              text: 'Ọnu!',
              isCorrect: false,
              howItSounds: 'Aw-noo!',
              tip: '"Ọnu" means mouth.'
            }
          ],
          points: 20
        }
      ]
    },
    {
      id: 'ogbia-u1-l2',
      unitIndex: 1,
      unitTitle: 'Unit 1 · Everyday Greetings & Family',
      order: 2,
      title: 'Home, Food & Creek Life',
      type: 'vocabulary',
      category: 'food',
      estimatedMinutes: 5,
      introduction:
        'Essential everyday nouns from Ogbia homes, kitchens, and river life around Kolo Creek.',
      vocabulary: [
        { word: 'Ạmum', english: 'Water', ...(() => { const h = buildHowItSounds('Ạmum'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Otu', english: 'House / Home', ...(() => { const h = buildHowItSounds('Otu'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Iyi', english: 'Creek / Stream', ...(() => { const h = buildHowItSounds('Iyi'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Ẹnam', english: 'Meat / Animal', ...(() => { const h = buildHowItSounds('Ẹnam'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Abobh', english: 'Salt', ...(() => { const h = buildHowItSounds('Abobh'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Osókpó', english: 'Banana', ...(() => { const h = buildHowItSounds('Osókpó'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Ẹnur', english: 'Chicken', ...(() => { const h = buildHowItSounds('Ẹnur'); return { howItSounds: h.guide, soundTip: h.tip }; })() }
      ],
      grammarTips: [
        {
          title: 'Vowels at the Start',
          explanation:
            'Notice how "Amum" (water), "Otu" (house), and "Enam" (meat) all begin with a vowel. Changing "o-" to "i-" or "e-" often turns one item into many (e.g., obodo = road, ibodo = roads).'
        }
      ],
      examples: [
        { native: 'Otu bha', english: 'The house', howItSounds: 'Oh-too bah' },
        { native: 'Obodo / Ibodo', english: 'Road / Roads', howItSounds: 'Oh-boh-doh / Ee-boh-doh' }
      ],
      culturalNotes: [
        'When referring to "the" something in Ogbia, add "-bha" at the end of the word instead of before it — just like "owubha" means "the canoe".'
      ],
      exercises: [
        {
          id: 'og-u1-l2-e1',
          type: 'multiple-choice',
          difficulty: 'easy',
          prompt: 'Which Ogbia word means "Water"?',
          options: [
            { id: 'a', text: 'Ạmum', isCorrect: true },
            { id: 'b', text: 'Abobh', isCorrect: false },
            { id: 'c', text: 'Otu', isCorrect: false }
          ],
          points: 10
        },
        {
          id: 'og-u1-l2-e2',
          type: 'translation',
          difficulty: 'easy',
          prompt: 'Translate into Ogbia: House',
          correctAnswer: 'Otu',
          acceptableAnswers: ['Otu'],
          points: 15
        },
        {
          id: 'og-u1-l2-match',
          type: 'matching',
          difficulty: 'easy',
          prompt: 'Pair the Ogbia kitchen & home words.',
          pairs: [
            { left: 'Ạmum', right: 'Water' },
            { left: 'Abobh', right: 'Salt' },
            { left: 'Ẹnur', right: 'Chicken' }
          ],
          points: 20
        }
      ]
    },
    {
      id: 'ogbia-u2-l1',
      unitIndex: 2,
      unitTitle: 'Unit 2 · Stories, Proverbs & Respect',
      order: 1,
      title: 'Body Parts & Everyday Nouns',
      type: 'vocabulary',
      category: 'basics',
      estimatedMinutes: 4,
      introduction:
        'Learn common everyday words that appear in Ogbia family conversation and proverbs.',
      vocabulary: [
        { word: 'Emugh', english: 'Head', ...(() => { const h = buildHowItSounds('Emugh'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Ạguo', english: 'Hand', ...(() => { const h = buildHowItSounds('Ạguo'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Ọnu', english: 'Mouth', ...(() => { const h = buildHowItSounds('Ọnu'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Awel', english: 'Leg / Foot', ...(() => { const h = buildHowItSounds('Awel'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Asido', english: 'Proverb', ...(() => { const h = buildHowItSounds('Asido'); return { howItSounds: h.guide, soundTip: h.tip }; })() },
        { word: 'Ọba', english: 'Story', ...(() => { const h = buildHowItSounds('Ọba'); return { howItSounds: h.guide, soundTip: h.tip }; })() }
      ],
      grammarTips: [
        {
          title: 'Rising Pitch for Questions',
          explanation:
            'In Ogbia, lifting the pitch of your voice turns a simple statement into a question — for example, "Abobh" (It is salt) vs "Ábóbh?" (Is it salt?).'
        }
      ],
      examples: [
        { native: 'Ogbia asido', english: 'An Ogbia proverb', howItSounds: 'Oh-gbee-ah ah-see-doh' },
        { native: 'Mí náárú', english: 'I am coming', howItSounds: 'Mee nah-roo' }
      ],
      culturalNotes: [
        'Proverbs (asido) and stories (ọba) are how elders pass down practical wisdom at evening gatherings.'
      ],
      exercises: [
        {
          id: 'og-u2-l1-e1',
          type: 'multiple-choice',
          difficulty: 'easy',
          prompt: 'What does "Asido" mean in Ogbia?',
          options: [
            { id: 'a', text: 'Proverb', isCorrect: true },
            { id: 'b', text: 'Road', isCorrect: false },
            { id: 'c', text: 'Basket', isCorrect: false }
          ],
          points: 10
        },
        {
          id: 'og-u2-l1-e2',
          type: 'fill-blank',
          difficulty: 'easy',
          prompt: 'Complete: "Mí ____" means "I am coming".',
          correctAnswer: 'náárú',
          acceptableAnswers: ['naaru', 'náárú'],
          points: 15
        }
      ]
    }
  ];

  return [
    {
      id: 'ogbia-unit-1',
      title: 'Unit 1 · Everyday Greetings & Family',
      summary: 'Warm Greetings · Home & Water · Creek Life',
      lessons: ogbiaLessons.slice(0, 2)
    },
    {
      id: 'ogbia-unit-2',
      title: 'Unit 2 · Stories, Proverbs & Respect',
      summary: 'Body Parts · Everyday Nouns · Tone Questions',
      lessons: ogbiaLessons.slice(2)
    }
  ];
}

function buildIzonVocabulary(units: UnitData[]): VocabItem[] {
  const seen = new Set<string>();
  const items: VocabItem[] = [];

  for (const unit of units) {
    for (const lesson of unit.lessons) {
      for (const v of lesson.vocabulary) {
        const cleanWord = v.word.replace(/\.+$/, '').trim();
        const key = cleanWord.toLowerCase();
        if (!cleanWord || seen.has(key)) continue;
        seen.add(key);
        const matchingEx = lesson.examples.find((ex) =>
          ex.native.toLowerCase().includes(cleanWord.toLowerCase().split('/')[0].trim())
        );
        items.push({
          id: `iz-v-${items.length + 1}`,
          word: cleanWord,
          english: v.english,
          howItSounds: v.howItSounds,
          soundTip: v.soundTip,
          category: lesson.category || 'basics',
          dialect: 'Kolokuma / Central Izon',
          example: matchingEx?.native,
          exampleEnglish: matchingEx?.english,
          lang: 'IZON'
        });
      }
    }
  }

  // Enrich with clean everyday dictionary entries from IzonLookup + EnglishReverseLookup
  const izonToEnglish = new Map<string, string[]>();
  for (const [eng, words] of Object.entries(rawIzonReverse)) {
    if (!Array.isArray(words) || eng.length < 2) continue;
    for (const w of words) {
      const k = w.toLowerCase().trim();
      if (!izonToEnglish.has(k)) izonToEnglish.set(k, []);
      const arr = izonToEnglish.get(k)!;
      if (!arr.includes(eng) && arr.length < 3) arr.push(eng);
    }
  }

  for (const entry of rawIzonLookup) {
    if (items.length >= 160) break;
    const w = String(entry.izon_context || '').trim();
    if (!w || w.length < 2 || /[^a-zA-Zẹịọụàáèéìíòóùú'\-\s]/i.test(w)) continue;
    const key = w.toLowerCase();
    if (seen.has(key)) continue;
    const glossList = izonToEnglish.get(key);
    const rawText = String(entry.text || '');
    // Skip noisy OCR lines
    if (rawText.includes('mg') || rawText.includes('0,') || rawText.length > 140) continue;
    const eng = glossList && glossList.length > 0 ? glossList.join(', ') : '';
    if (!eng || eng.length < 2) continue;
    seen.add(key);

    let category = 'everyday';
    const lowerEng = eng.toLowerCase();
    if (/fish|water|food|yam|cook|eat|pot|pepper|salt|oil/.test(lowerEng)) category = 'food';
    else if (/mother|father|child|wife|husband|family|brother|sister/.test(lowerEng)) category = 'family';
    else if (/canoe|river|paddle|creek|boat|net|tree/.test(lowerEng)) category = 'nature';
    else if (/one|two|three|four|five|ten/.test(lowerEng)) category = 'numbers';

    const { guide, tip } = buildHowItSounds(w);
    items.push({
      id: `iz-v-${items.length + 1}`,
      word: w,
      english: eng,
      howItSounds: guide,
      soundTip: tip,
      category,
      dialect: 'Kolokuma / Central Izon',
      example: rawText.length < 110 ? rawText : undefined,
      lang: 'IZON'
    });
  }

  return items;
}

function buildOgbiaVocabulary(): VocabItem[] {
  const seen = new Set<string>();
  const items: VocabItem[] = [];

  const coreSeeds: Array<{ word: string; english: string; category: string }> = [
    { word: 'Nua', english: 'Hello / Thank you / Well done', category: 'greetings' },
    { word: 'Nua doo', english: 'Thank you very much', category: 'greetings' },
    { word: 'Mí', english: 'I / Me', category: 'basics' },
    { word: 'Wá', english: 'You', category: 'basics' },
    { word: 'Adodón', english: 'Today', category: 'basics' }
  ];

  for (const s of coreSeeds) {
    seen.add(s.word.toLowerCase());
    const { guide, tip } = buildHowItSounds(s.word);
    items.push({
      id: `og-v-${items.length + 1}`,
      word: s.word,
      english: s.english,
      howItSounds: guide,
      soundTip: tip,
      category: s.category,
      dialect: 'Agholo / Oloibiri',
      lang: 'OGBIA'
    });
  }

  const entries = rawOgbiaLookup.entries || [];
  for (const entry of entries) {
    if (items.length >= 160) break;
    const word = String(entry.ogbia || '').replace(/`/g, '').trim();
    const eng = String(entry.english || '').trim();
    if (!word || !eng || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());

    let category = String(entry.category || 'everyday').toLowerCase();
    const lowerEng = eng.toLowerCase();
    if (/water|salt|pepper|yam|banana|chicken|meat|oil|honey|cook|eat/.test(lowerEng)) category = 'food';
    else if (/father|mother|baby|girl|boy|family|child|friend/.test(lowerEng)) category = 'family';
    else if (/creek|river|canoe|bush|tree|sand|rain/.test(lowerEng)) category = 'nature';
    else if (/three|five|ten|one|two/.test(lowerEng)) category = 'numbers';
    else if (/head|hand|mouth|leg|tooth|hair|body/.test(lowerEng)) category = 'body';

    const { guide, tip } = buildHowItSounds(word);
    items.push({
      id: `og-v-${items.length + 1}`,
      word,
      english: eng,
      howItSounds: guide,
      soundTip: tip,
      category,
      dialect: String(entry.dialect || 'Agholo'),
      lang: 'OGBIA'
    });
  }

  // Fallback check from dictionary if lookup had fewer items
  if (items.length < 40 && Array.isArray(rawOgbiaDictionary.nouns)) {
    for (const n of rawOgbiaDictionary.nouns.slice(0, 50)) {
      const word = String(n.ogbia || '').replace(/`/g, '').trim();
      const eng = String(n.english || '').trim();
      if (!word || !eng || seen.has(word.toLowerCase())) continue;
      seen.add(word.toLowerCase());
      const { guide, tip } = buildHowItSounds(word);
      items.push({
        id: `og-v-${items.length + 1}`,
        word,
        english: eng,
        howItSounds: guide,
        soundTip: tip,
        category: 'everyday',
        dialect: String(n.dialect || 'Agholo'),
        lang: 'OGBIA'
      });
    }
  }

  return items;
}

const IZON_PHRASE_PAIRS: Array<{ en: string; native: string; alt?: string[]; tip?: string }> = [
  { en: 'hello', native: 'Ibasa', alt: ['Dó'], tip: 'Friendly greeting any time of day.' },
  { en: 'good morning', native: 'Seridou', alt: ['Baidẹ'], tip: 'Literally means "have you woken up well?"' },
  { en: 'good afternoon', native: 'Dó', alt: ['Ibasa'] },
  { en: 'good evening', native: 'Buburudẹ', alt: ['Dó'] },
  { en: 'good night', native: 'Búnù dá sèri' },
  { en: 'goodbye', native: 'Di Mu', alt: ['Baị'] },
  { en: 'how are you', native: 'Tubara?', alt: ['Te bara?'] },
  { en: "i'm fine", native: 'Emi', alt: ['Ebi emi'] },
  { en: 'i am fine', native: 'Emi', alt: ['Ebi emi'] },
  { en: 'thank you', native: 'Nua', alt: ['Mbana'], tip: '"Nua" is also used to say "well done" or "welcome".' },
  { en: 'please', native: 'Pasisei' },
  { en: 'sorry', native: 'Dílà', tip: 'Used both for apologizing and showing warm sympathy.' },
  { en: 'excuse me', native: 'Ibuomo' },
  { en: 'yes', native: 'Inyòo' },
  { en: 'no', native: 'Aghain' },
  { en: 'what is your name', native: 'Te ịrẹ?', alt: ['Ịnẹ ịrẹ te?'] },
  { en: 'please give me water', native: 'Pasisei, beni ni piri', tip: 'Izon places the action at the end: "Please, water me give".' },
  { en: 'give me water', native: 'Beni ni piri' },
  { en: 'i bow', native: 'Koide', tip: 'Respectful greeting spoken to elders; the elder replies "Seri" (rise).' },
  { en: 'welcome', native: 'Nua', alt: ['Bo'] },
  { en: 'water', native: 'Beni' },
  { en: 'fish', native: 'Indi' },
  { en: 'food', native: 'Fiyai' },
  { en: 'father', native: 'Dada' },
  { en: 'mother', native: 'Ina' },
  { en: 'house', native: 'Wari' },
  { en: 'canoe', native: 'Aru' },
  { en: 'child', native: 'Tobou' },
  { en: 'love', native: 'Tarakiri' },
  { en: 'god', native: 'Tamarau' },
  { en: 'come', native: 'Bo' },
  { en: 'go', native: 'Mu' }
];

const OGBIA_PHRASE_PAIRS: Array<{ en: string; native: string; alt?: string[]; tip?: string }> = [
  { en: 'hello', native: 'Nua', tip: 'Warm everyday Ogbia greeting.' },
  { en: 'thank you', native: 'Nua', alt: ['Nua doo'] },
  { en: 'thank you very much', native: 'Nua doo' },
  { en: 'good morning', native: 'Nua', alt: ['Nua doo'] },
  { en: 'welcome', native: 'Nua' },
  { en: 'today', native: 'Adodón' },
  { en: 'tomorrow', native: 'Elegíen' },
  { en: 'water', native: 'Ạmum' },
  { en: 'house', native: 'Otu' },
  { en: 'father', native: 'Áda' },
  { en: 'baby', native: 'Ạyíga' },
  { en: 'creek', native: 'Iyi' },
  { en: 'salt', native: 'Abobh' },
  { en: 'meat', native: 'Ẹnam' },
  { en: 'chicken', native: 'Ẹnur' },
  { en: 'proverb', native: 'Asido' },
  { en: 'story', native: 'Ọba' },
  { en: 'god', native: 'Aziba' },
  { en: 'head', native: 'Emugh' },
  { en: 'hand', native: 'Ạguo' },
  { en: 'mouth', native: 'Ọnu' },
  { en: 'i am coming', native: 'Mí náárú', tip: 'Ogbia uses Subject-Verb-Object flow similar to English.' },
  { en: 'i will come', native: 'Mí naarú' },
  { en: 'do not go', native: 'Kạogí!' },
  { en: 'do not come', native: 'Kaorú!' }
];

const izonUnits = buildIzonUnits();
const ogbiaUnits = buildOgbiaUnits();
const izonVocab = buildIzonVocabulary(izonUnits);
const ogbiaVocab = buildOgbiaVocabulary();

export const PRONUNCIATION_RULES: PronunciationRule[] = [
  {
    symbol: 'ẹ',
    name: 'Open "eh"',
    soundsLike: 'Like the "e" in "bed" or "pet"',
    mouthTip: 'Relax your tongue slightly lower than a tight "ey".',
    exampleWord: 'Ẹniẹrẹbe',
    exampleSoundsLike: 'Eh-nee-eh-reh-beh',
    exampleMeaning: 'My name is...',
    appliesTo: 'Izon & Ogbia'
  },
  {
    symbol: 'ị',
    name: 'Soft "ih"',
    soundsLike: 'Like the "i" in "sit" or "bit"',
    mouthTip: 'Shorter and softer than "ee" in "see".',
    exampleWord: 'Ịrẹ',
    exampleSoundsLike: 'Ee-reh',
    exampleMeaning: 'Name',
    appliesTo: 'Izon & Ogbia'
  },
  {
    symbol: 'ọ',
    name: 'Open "aw"',
    soundsLike: 'Like the "aw" in "law" or "caught"',
    mouthTip: 'Round your lips gently as if saying "awe".',
    exampleWord: 'Ọnu',
    exampleSoundsLike: 'Aw-noo',
    exampleMeaning: 'Mouth (Ogbia)',
    appliesTo: 'Izon & Ogbia'
  },
  {
    symbol: 'ụ / u`',
    name: 'Soft "oo"',
    soundsLike: 'Like the "oo" in "book" or "good"',
    mouthTip: 'Less tight than "boot".',
    exampleWord: 'Fụrụ',
    exampleSoundsLike: 'Foo-roo',
    exampleMeaning: 'Wind (Izon)',
    appliesTo: 'Izon & Ogbia'
  },
  {
    symbol: 'gb',
    name: 'Single "gb" beat',
    soundsLike: 'Say "g" and "b" at the exact same moment',
    mouthTip: 'Do not say "guh-buh" — release both lips and back of tongue together, like in "Igbo".',
    exampleWord: 'Igbogi',
    exampleSoundsLike: 'Ee-gboh-gee',
    exampleMeaning: 'Money (Ogbia)',
    appliesTo: 'Izon & Ogbia'
  },
  {
    symbol: 'kp',
    name: 'Crisp "kp" pop',
    soundsLike: 'Say "k" and "p" in one unified tap',
    mouthTip: 'Close lips and throat lightly, then pop open together.',
    exampleWord: 'Ekpom',
    exampleSoundsLike: 'Eh-kpom',
    exampleMeaning: 'Basket (Ogbia)',
    appliesTo: 'Izon & Ogbia'
  },
  {
    symbol: 'gh / bh',
    name: 'Gentle throat or lip stop',
    soundsLike: 'Soft voiced breath — never harsh',
    mouthTip: 'For "gh", vibrate lightly in the throat; for Ogbia "bh", close lips gently.',
    exampleWord: 'Aghain',
    exampleSoundsLike: 'Ah-ghine',
    exampleMeaning: 'No (Izon)',
    appliesTo: 'Izon & Ogbia'
  }
];

export const PROVERBS: ProverbItem[] = [
  {
    id: 'prov-iz-1',
    lang: 'IZON',
    native: 'Opu koro, opu koro.',
    howItSounds: 'Oh-poo koh-roh, oh-poo koh-roh',
    literal: 'Big pot, big pot.',
    meaning: 'Great achievements come from generous preparation and patience.',
    whenToUse: 'Encourage someone preparing for a family celebration or big milestone.',
    category: 'wisdom'
  },
  {
    id: 'prov-iz-2',
    lang: 'IZON',
    native: 'Fụrụ koro, fụrụ koro.',
    howItSounds: 'Foo-roo koh-roh, foo-roo koh-roh',
    literal: 'Wind blows, wind blows.',
    meaning: 'Seasons shift naturally — stay steady through change.',
    whenToUse: 'Comfort a relative going through a transition.',
    category: 'life'
  },
  {
    id: 'prov-iz-3',
    lang: 'IZON',
    native: 'Koide — Seri.',
    howItSounds: 'Koy-deh — Seh-ree',
    literal: 'I bow in respect — Rise in blessing.',
    meaning: 'Mutual respect keeps elders and youth tied together across generations.',
    whenToUse: 'Morning greeting exchange with grandparents or community elders.',
    category: 'respect'
  },
  {
    id: 'prov-og-1',
    lang: 'OGBIA',
    native: 'Ogbia asido: Asido odi.',
    howItSounds: 'Oh-gbee-ah ah-see-doh: Ah-see-doh oh-dee',
    literal: 'Ogbia proverb: Word of the land endures.',
    meaning: 'Truth and heritage outlast passing trends.',
    whenToUse: 'Remind younger family members why speaking our home tongue matters.',
    category: 'wisdom'
  },
  {
    id: 'prov-og-2',
    lang: 'OGBIA',
    native: 'Nua doo — águo ghana águo.',
    howItSounds: 'Noo-ah doh — ah-gwo gha-nah ah-gwo',
    literal: 'Thank you well — one hand supports another.',
    meaning: 'Gratitude and mutual help keep a compound strong.',
    whenToUse: 'Thanking family after shared cooking or community work.',
    category: 'community'
  }
];

export const CULTURE_STORIES: CultureStory[] = [
  {
    id: 'cult-1',
    lang: 'IZON',
    title: 'George Fabric, Coral Beads & Ceremony',
    category: 'Heritage Attire',
    summary: 'How traditional patterned wrappers and coral necklaces carry family pride at Bayelsa gatherings.',
    details:
      'At weddings, naming ceremonies, and chieftaincy celebrations across Bayelsa, Izon families wear rich woven George cloth paired with deep red coral beads and walking sticks. Wearing the wrapper with poise and greeting elders with "Koide" (respectful bow) honors both lineage and community.',
    imageKey: 'attire'
  },
  {
    id: 'cult-2',
    lang: 'ALL',
    title: 'Why Greeting Elders Opens Every Door',
    category: 'Family Etiquette',
    summary: 'Learn the warm call-and-response greetings grandparents expect before any request is made.',
    details:
      'Across Izon, Ogbia, and Epie households, jumping straight into a request feels abrupt. Beginning with "Seridou" (Good morning in Izon) or "Nua" (Warm greeting in Ogbia), listening for the blessing ("Ondutimi" — live long), and adding "Pasisei" (please) turns a simple visit into an unforgettable bond.',
    imageKey: 'elder'
  },
  {
    id: 'cult-3',
    lang: 'OGBIA',
    title: 'Life Along Kolo Creek & Oloibiri Waters',
    category: 'River Heritage',
    summary: 'Why rivers, canoes, and fishing appear at the heart of everyday Ogbia and Izon words.',
    details:
      'From Oloibiri to Yenagoa and Nembe, calm mangrove creeks shaped trade, proverbs, and storytelling. Even modern vocabulary borrows rhythm from the water — "aru" (canoe), "beni" / "ạmum" (water), and "iyi" (creek) appear in daily idioms about patience and steady paddling.',
    imageKey: 'river'
  }
];

export const LANGUAGES_META: LanguageMeta[] = [
  {
    code: 'IZON',
    name: 'Izon',
    nativeName: 'Ịzọn / Ịjọ',
    region: 'Bayelsa, Delta & Rivers',
    dialects: ['Kolokuma (Yenagoa)', 'Mein', 'Tarakiri'],
    greeting: 'Ibasa / Seridou',
    thankYou: 'Nua',
    status: 'live',
    notInGoogleTranslate: true,
    description: 'Complete 5-unit beginner path from greetings to ordering food and holding family conversations.',
    wordOrderNote: 'Action comes at the end: "Beni ni piri" (Water me give).'
  },
  {
    code: 'OGBIA',
    name: 'Ogbia',
    nativeName: 'Ogbia (Agholo / Oloibiri)',
    region: 'Ogbia LGA, Bayelsa State',
    dialects: ['Agholo (Kolo)', 'Oloibiri (Otakeme)', 'Anyama'],
    greeting: 'Nua',
    thankYou: 'Nua doo',
    status: 'live',
    notInGoogleTranslate: true,
    description: 'Guided beginner units + searchable Oloibiri/Agholo wordbank with clear syllable tips.',
    wordOrderNote: 'Flows like English: Subject · Action · Object.'
  },
  {
    code: 'EPIE',
    name: 'Epie-Atissa',
    nativeName: 'Epie',
    region: 'Yenagoa, Bayelsa State',
    dialects: ['Epie', 'Atissa'],
    greeting: 'Nua',
    thankYou: 'Meyi',
    status: 'contribute-only',
    notInGoogleTranslate: true,
    description: 'Community phrase archive open for native speaker & elder contributions.',
    wordOrderNote: 'Share phrases from your family elders in Culture to help grow Epie.'
  },
  {
    code: 'NEMBE',
    name: 'Nembe',
    nativeName: 'Nembe',
    region: 'Nembe LGA, Bayelsa State',
    dialects: ['Nembe City', 'Bassambiri', 'Ogbolomabiri'],
    greeting: 'Ibasa',
    thankYou: 'Nua',
    status: 'contribute-only',
    notInGoogleTranslate: true,
    description: 'Ijoid coastal language preserved through family phrases and oral greetings.',
    wordOrderNote: 'Related to Central Izon; share your household phrases in Culture.'
  },
  {
    code: 'KALABARI',
    name: 'Kalabari',
    nativeName: 'Kalabari',
    region: 'Rivers State (Buguma, Abonnema)',
    dialects: ['Buguma', 'Abonnema', 'Bakana'],
    greeting: 'Ibasa',
    thankYou: 'Nua',
    status: 'contribute-only',
    notInGoogleTranslate: true,
    description: 'Ijoid trading-city dialect ready for family sayings and audio notes.',
    wordOrderNote: 'Contribute Kalabari greetings and kitchen words in Culture.'
  },
  {
    code: 'OKRIKA',
    name: 'Okrika',
    nativeName: 'Kirike',
    region: 'Rivers State',
    dialects: ['Kirike', 'Ogu'],
    greeting: 'Nua',
    thankYou: 'Doo',
    status: 'contribute-only',
    notInGoogleTranslate: true,
    description: 'Coastal Rivers tongue waiting for family elders and youth contributors.',
    wordOrderNote: 'Contribute Kirike expressions directly in the Culture archive.'
  },
  {
    code: 'ENGENNI',
    name: 'Engenni',
    nativeName: 'Egene',
    region: 'Rivers & Bayelsa Border',
    dialects: ['Egene', 'Ediro'],
    greeting: 'Nua',
    thankYou: 'Doo',
    status: 'contribute-only',
    notInGoogleTranslate: true,
    description: 'Edoid Niger Delta language being documented through community memory.',
    wordOrderNote: 'Add Engenni family words and greetings in Culture.'
  },
  {
    code: 'ZARAMA',
    name: 'Zarama',
    nativeName: 'Zarama',
    region: 'Bayelsa State',
    dialects: ['Zarama'],
    greeting: 'Nua',
    thankYou: 'Doo',
    status: 'contribute-only',
    notInGoogleTranslate: true,
    description: 'Bayelsa community heritage tongue open for elder recordings and phrase notes.',
    wordOrderNote: 'Help document Zarama words via the Culture archive.'
  },
  {
    code: 'BISENI',
    name: 'Biseni',
    nativeName: 'Biseni',
    region: 'Biseni Clan, Yenagoa LGA, Bayelsa State',
    dialects: [],
    greeting: '',
    thankYou: '',
    status: 'contribute-only',
    notInGoogleTranslate: true,
    description: 'Preservation track only. No verified Biseni vocabulary, pronunciations, or audio exist in Lorek yet (only clan/place references appear in reverse lookup data). Help document real Biseni words with native speaker audio and permission to publish.',
    wordOrderNote: 'Submit verified Biseni spelling, exact dialect/clan, English meaning, example sentence, real audio, and publish permission in Speaker Studio.'
  }
];

const communityContributions: ContributionEntry[] = [
  {
    id: 'contrib-1',
    languageCode: 'EPIE',
    phrase: 'Meyi',
    englishMeaning: 'Thank you',
    howItSounds: 'Meh-yee',
    contextNote: 'Spoken warmly when receiving a gift or greeting from an auntie in Yenagoa.',
    contributorName: 'Pereowei D.',
    createdAt: '2026-03-14T10:00:00Z'
  },
  {
    id: 'contrib-2',
    languageCode: 'OGBIA',
    phrase: 'Adodón emi nua',
    englishMeaning: 'Today is good / Thankful today',
    howItSounds: 'Ah-doh-don eh-mee noo-ah',
    contextNote: 'Heard at Sunday family dinners in Kolo.',
    contributorName: 'Adaeze K.',
    createdAt: '2026-04-02T15:30:00Z'
  }
];

export function getCurriculum(langCode: string): UnitData[] {
  const code = (langCode || 'IZON').toUpperCase();
  if (code.startsWith('OGB')) return ogbiaUnits;
  return izonUnits;
}

export function getVocabulary(langCode: string, category?: string, query?: string): VocabItem[] {
  const code = (langCode || 'IZON').toUpperCase();
  const base = code.startsWith('OGB') ? ogbiaVocab : izonVocab;
  return base.filter((item) => {
    if (category && category !== 'all' && item.category.toLowerCase() !== category.toLowerCase()) {
      return false;
    }
    if (query && query.trim()) {
      const q = query.trim().toLowerCase();
      return (
        item.word.toLowerCase().includes(q) ||
        item.english.toLowerCase().includes(q) ||
        item.howItSounds.toLowerCase().includes(q)
      );
    }
    return true;
  });
}

export function getCultureData(langCode?: string) {
  const code = (langCode || 'ALL').toUpperCase();
  return {
    proverbs:
      code === 'ALL'
        ? PROVERBS
        : PROVERBS.filter((p) => p.lang === (code.startsWith('OGB') ? 'OGBIA' : 'IZON')),
    stories:
      code === 'ALL'
        ? CULTURE_STORIES
        : CULTURE_STORIES.filter(
            (s) => s.lang === 'ALL' || s.lang === (code.startsWith('OGB') ? 'OGBIA' : 'IZON')
          ),
    contributions: communityContributions
  };
}

export function addContribution(entry: Omit<ContributionEntry, 'id' | 'createdAt'>): ContributionEntry {
  const created: ContributionEntry = {
    ...entry,
    howItSounds: entry.howItSounds.trim() || buildHowItSounds(entry.phrase).guide,
    id: `contrib-${Date.now()}`,
    createdAt: new Date().toISOString()
  };
  communityContributions.unshift(created);
  return created;
}

export function translateText(params: {
  text: string;
  from: string;
  to: string;
}) {
  const rawInput = (params.text || '').trim();
  const from = (params.from || 'EN').toUpperCase();
  const to = (params.to || 'IZON').toUpperCase();
  const cleanInput = rawInput
    .toLowerCase()
    .replace(/[.,!?;:"']/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!rawInput) {
    return {
      translated: '',
      howItSounds: '',
      alternatives: [],
      wordBreakdown: [],
      wordOrderTip: '',
      unknownWords: []
    };
  }

  const targetCode: 'IZON' | 'OGBIA' =
    from === 'EN' ? (to.startsWith('OGB') ? 'OGBIA' : 'IZON') : from.startsWith('OGB') ? 'OGBIA' : 'IZON';
  const phraseBank = targetCode === 'OGBIA' ? OGBIA_PHRASE_PAIRS : IZON_PHRASE_PAIRS;
  const vocabList = targetCode === 'OGBIA' ? ogbiaVocab : izonVocab;

  // Handle "My name is X" cleanly for Izon
  if (from === 'EN' && targetCode === 'IZON') {
    const nameMatch = rawInput.match(/^my\s+name\s+is\s+(.+)$/i);
    if (nameMatch) {
      const personName = nameMatch[1].replace(/[.!?]/g, '').trim();
      const translated = `Ẹniẹrẹbe ${personName}`;
      return {
        translated,
        howItSounds: `Eh-nee-eh-reh-beh ${personName}`,
        alternatives: [`Ịnẹ ịrẹ ${personName}`],
        wordBreakdown: [
          { source: 'My name is', target: 'Ẹniẹrẹbe', note: 'Standard self-introduction' },
          { source: personName, target: personName, note: 'Your name' }
        ],
        wordOrderTip: 'Say "Ẹniẹrẹbe" followed straight by your name.',
        unknownWords: []
      };
    }
  }

  // Direct phrase match
  if (from === 'EN') {
    const exact = phraseBank.find((p) => p.en === cleanInput);
    if (exact) {
      const h = buildHowItSounds(exact.native);
      return {
        translated: exact.native,
        howItSounds: h.guide,
        alternatives: exact.alt || [],
        wordBreakdown: [
          {
            source: rawInput,
            target: exact.native,
            note: exact.tip || `${targetCode === 'OGBIA' ? 'Ogbia' : 'Izon'} everyday phrase`
          }
        ],
        wordOrderTip:
          exact.tip ||
          (targetCode === 'IZON'
            ? 'In Izon, polite requests put the action at the very end.'
            : 'Ogbia keeps the same Subject · Verb · Object flow as English.'),
        unknownWords: []
      };
    }

    // Vocab lookup for single-word or close English meaning
    const vocabMatch = vocabList.find(
      (v) =>
        v.english.toLowerCase() === cleanInput ||
        v.english
          .toLowerCase()
          .split(/[,/]/)
          .some((part) => part.trim() === cleanInput)
    );
    if (vocabMatch) {
      return {
        translated: vocabMatch.word,
        howItSounds: vocabMatch.howItSounds,
        alternatives: [],
        wordBreakdown: [{ source: rawInput, target: vocabMatch.word, note: vocabMatch.english }],
        wordOrderTip:
          vocabMatch.soundTip ||
          (targetCode === 'IZON'
            ? 'Kolokuma Izon word from the course dictionary.'
            : 'Ogbia (Agholo) word from the language archive.'),
        unknownWords: []
      };
    }

    // Token-by-token assembly using real pack data + grammar order rules
    const tokens = cleanInput.split(' ').filter(Boolean);
    const isNegative = tokens.includes('not') || tokens.includes("don't");
    const isQuestion = rawInput.endsWith('?');
    const pronounMapIzon: Record<string, string> = {
      i: rawIzonGrammar.pronouns?.personal_pronouns_long?.['1sg']?.izon || 'ari',
      me: 'i',
      my: 'ịnẹ',
      you: 'ari',
      your: 'ịnẹ',
      he: rawIzonGrammar.pronouns?.personal_pronouns_long?.['3sg_m']?.izon || 'eri',
      she: rawIzonGrammar.pronouns?.personal_pronouns_long?.['3sg_f']?.izon || 'arau',
      we: rawIzonGrammar.pronouns?.personal_pronouns_long?.['1pl']?.izon || 'woni',
      they: rawIzonGrammar.pronouns?.personal_pronouns_long?.['3pl']?.izon || 'omini'
    };
    const pronounMapOgbia: Record<string, string> = {
      i: 'mí',
      me: 'mí',
      you: 'wá',
      he: 'eri',
      she: 'arau',
      we: 'iwa',
      they: 'amini'
    };

    const breakdown: Array<{ source: string; target: string; note: string }> = [];
    const unknownWords: string[] = [];
    const mappedTokens: Array<{ src: string; target: string; isVerb: boolean }> = [];

    const commonVerbs = new Set(['give', 'come', 'go', 'eat', 'drink', 'see', 'love', 'want', 'read', 'buy', 'cook', 'say']);

    for (const tok of tokens) {
      if (tok === 'the' || tok === 'a' || tok === 'an' || tok === 'am' || tok === 'is' || tok === 'not') {
        continue;
      }
      if (targetCode === 'IZON' && pronounMapIzon[tok]) {
        const t = pronounMapIzon[tok];
        breakdown.push({ source: tok, target: t, note: 'pronoun' });
        mappedTokens.push({ src: tok, target: t, isVerb: false });
        continue;
      }
      if (targetCode === 'OGBIA' && pronounMapOgbia[tok]) {
        const t = pronounMapOgbia[tok];
        breakdown.push({ source: tok, target: t, note: 'pronoun' });
        mappedTokens.push({ src: tok, target: t, isVerb: false });
        continue;
      }

      const phraseHit = phraseBank.find((p) => p.en === tok);
      if (phraseHit) {
        breakdown.push({ source: tok, target: phraseHit.native, note: 'core word' });
        mappedTokens.push({ src: tok, target: phraseHit.native, isVerb: commonVerbs.has(tok) });
        continue;
      }

      const vHit = vocabList.find((v) =>
        v.english
          .toLowerCase()
          .split(/[,/]/)
          .some((part) => part.trim() === tok)
      );
      if (vHit) {
        breakdown.push({ source: tok, target: vHit.word, note: vHit.english });
        mappedTokens.push({ src: tok, target: vHit.word, isVerb: commonVerbs.has(tok) });
        continue;
      }

      if (targetCode === 'IZON' && rawIzonReverse[tok]?.[0]) {
        const candidate = rawIzonReverse[tok][0];
        breakdown.push({ source: tok, target: candidate, note: 'dictionary' });
        mappedTokens.push({ src: tok, target: candidate, isVerb: commonVerbs.has(tok) });
        continue;
      }
      if (targetCode === 'OGBIA' && rawOgbiaReverse.index?.[tok]?.[0]?.ogbia) {
        const candidate = rawOgbiaReverse.index[tok][0].ogbia.replace(/`/g, '');
        breakdown.push({ source: tok, target: candidate, note: 'dictionary' });
        mappedTokens.push({ src: tok, target: candidate, isVerb: commonVerbs.has(tok) });
        continue;
      }

      unknownWords.push(tok);
      breakdown.push({ source: tok, target: tok, note: 'kept as written' });
      mappedTokens.push({ src: tok, target: tok, isVerb: false });
    }

    let ordered = [...mappedTokens];
    if (targetCode === 'IZON') {
      // SOV reordering: move verbs to the end
      const nonVerbs = ordered.filter((m) => !m.isVerb);
      const verbs = ordered.filter((m) => m.isVerb);
      ordered = [...nonVerbs, ...verbs];
    }

    let sentence = ordered.map((m) => m.target).join(' ');
    if (isNegative && sentence) sentence += targetCode === 'IZON' ? ' ghá' : ' dọ';
    if (isQuestion && sentence && !sentence.endsWith('?')) sentence += '?';

    const h = buildHowItSounds(sentence);
    return {
      translated: sentence || rawInput,
      howItSounds: h.guide,
      alternatives: [],
      wordBreakdown: breakdown,
      wordOrderTip:
        unknownWords.length > 0
          ? `Some words (${unknownWords.join(', ')}) were not in the pocket dictionary yet — try a shorter everyday phrase or help add them in Culture.`
          : targetCode === 'IZON'
            ? 'Notice how the action word moved toward the end (Izon Subject · Object · Action order).'
            : 'Ogbia keeps the English-style Subject · Action · Object word order.',
      unknownWords
    };
  }

  // Native -> English
  const exactNative = phraseBank.find(
    (p) =>
      p.native.toLowerCase().replace(/[.,!?;:]/g, '') === cleanInput ||
      (p.alt || []).some((a) => a.toLowerCase().replace(/[.,!?;:]/g, '') === cleanInput)
  );
  if (exactNative) {
    return {
      translated: exactNative.en.charAt(0).toUpperCase() + exactNative.en.slice(1),
      howItSounds: buildHowItSounds(rawInput).guide,
      alternatives: [],
      wordBreakdown: [{ source: rawInput, target: exactNative.en, note: exactNative.tip || 'Direct match' }],
      wordOrderTip: exactNative.tip || 'Matched directly from the everyday phrasebook.',
      unknownWords: []
    };
  }

  const vocabReverse = vocabList.find(
    (v) => v.word.toLowerCase().replace(/[`.,!?;:]/g, '') === cleanInput
  );
  if (vocabReverse) {
    return {
      translated: vocabReverse.english,
      howItSounds: vocabReverse.howItSounds,
      alternatives: [],
      wordBreakdown: [{ source: rawInput, target: vocabReverse.english, note: vocabReverse.dialect }],
      wordOrderTip: vocabReverse.example ? `Example: "${vocabReverse.example}"` : 'Matched from the heritage dictionary.',
      unknownWords: []
    };
  }

  // Fallback word-by-word Native -> English
  const nativeTokens = cleanInput.split(' ').filter(Boolean);
  const breakdown: Array<{ source: string; target: string; note: string }> = [];
  const unknownWords: string[] = [];
  const outWords: string[] = [];

  for (const tok of nativeTokens) {
    const hit = vocabList.find((v) =>
      v.word
        .toLowerCase()
        .replace(/`/g, '')
        .split('/')
        .some((p) => p.trim() === tok)
    );
    if (hit) {
      const shortEng = hit.english.split('/')[0].split(',')[0].trim();
      outWords.push(shortEng);
      breakdown.push({ source: tok, target: shortEng, note: hit.howItSounds });
    } else {
      unknownWords.push(tok);
      outWords.push(tok);
      breakdown.push({ source: tok, target: tok, note: 'not in pocket dictionary' });
    }
  }

  return {
    translated: outWords.join(' '),
    howItSounds: buildHowItSounds(rawInput).guide,
    alternatives: [],
    wordBreakdown: breakdown,
    wordOrderTip:
      unknownWords.length > 0
        ? `Translated known words; check Phrasebook for dialect variations of "${unknownWords.join(', ')}".`
        : 'Word-by-word translation from the local language pack.',
    unknownWords
  };
}
