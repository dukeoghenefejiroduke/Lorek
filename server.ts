import fs from 'node:fs';
import express from 'express';
import path from 'node:path';
import {
  LANGUAGES_META,
  PRONUNCIATION_RULES,
  addContribution,
  getCultureData,
  getCurriculum,
  getVocabulary,
  translateText
} from './server/lorekData.ts';

async function createAppServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';
  const rootDir = process.cwd();
  const webDir = path.join(rootDir, 'web');
  const webAppDir = path.join(webDir, 'app');
  const publicDir = path.join(rootDir, 'public');

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type,Authorization,Accept,Accept-Language,X-Client-Version,X-Client-Platform,X-Client-Environment,Cache-Control,Pragma,Expires'
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json());

  // Simple in-memory user & session state for the local preview app
  const demoUser = {
    _id: 'lorek-user-1',
    id: 'lorek-user-1',
    username: 'Pere',
    name: 'Pere',
    email: 'learner@lorek.app',
    role: 'user',
    isPremium: true,
    xp: 120,
    points: 120,
    streak: 3,
    level: 1,
    dailyGoal: 20,
    activeLanguage: 'IZON',
    progress: {
      lessonStats: { totalCompleted: 2 },
      streak: { current: 3, longest: 5 },
      completionRate: 18
    }
  };
  const usersByEmail = new Map<string, typeof demoUser & { password?: string }>([
    [demoUser.email, { ...demoUser, password: 'password123' }]
  ]);
  const completedLessonsSet = new Set<string>();
  const favoriteVocabSet = new Set<string>();
  const translationHistory: Array<Record<string, unknown>> = [];

  const getRequestedLang = (req: express.Request): string => {
    const qLang = typeof req.query.lang === 'string' ? req.query.lang : '';
    const hLang = typeof req.headers['accept-language'] === 'string' ? req.headers['accept-language'] : '';
    const raw = (qLang || hLang || demoUser.activeLanguage || 'IZON').split(',')[0].trim().toUpperCase();
    if (raw.startsWith('OGB')) return 'OGBIA';
    if (raw.startsWith('IZO')) return 'IZON';
    return 'IZON';
  };

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'Lorek', languages: LANGUAGES_META.length });
  });

  app.get('/api/version', (_req, res) => {
    res.json({
      success: true,
      latestVersion: '1.0.0',
      minSupportedVersion: '1.0.0',
      updateUrl: '/app'
    });
  });

  app.get('/api/languages', (_req, res) => {
    res.json({ success: true, data: LANGUAGES_META, languages: LANGUAGES_META });
  });

  app.get('/api/languages/user/active', (_req, res) => {
    const found = LANGUAGES_META.find((l) => l.code === demoUser.activeLanguage) || LANGUAGES_META[0];
    res.json({ success: true, data: { activeLanguage: found } });
  });

  app.post('/api/languages/user/active', (req, res) => {
    const code = String(req.body?.languageCode || 'IZON').toUpperCase();
    demoUser.activeLanguage = code;
    const found = LANGUAGES_META.find((l) => l.code === code) || { code, name: code };
    res.json({ success: true, data: { activeLanguage: found } });
  });

  app.put('/api/user/language', (req, res) => {
    const raw = req.body?.language;
    const code = typeof raw === 'string' ? raw.toUpperCase() : String(raw?.code || 'IZON').toUpperCase();
    demoUser.activeLanguage = code;
    res.json({ success: true, data: { activeLanguage: code } });
  });

  // Auth endpoints
  app.post('/api/auth/login', (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const existing = usersByEmail.get(email);
    const userObj = existing
      ? { ...existing }
      : {
          ...demoUser,
          _id: `lorek-${Date.now()}`,
          id: `lorek-${Date.now()}`,
          email: email || demoUser.email,
          username: (email.split('@')[0] || 'Learner').replace(/[^a-zA-Z0-9_]/g, '') || 'Learner',
          name: (email.split('@')[0] || 'Learner')
        };
    const payload = {
      token: 'lorek-local-jwt-token',
      refreshToken: 'lorek-local-refresh-token',
      expiresIn: 604800,
      user: userObj
    };
    res.json({
      success: true,
      ...payload,
      data: payload
    });
  });

  app.post('/api/auth/register', (req, res) => {
    const email = String(req.body?.email || 'learner@lorek.app').trim().toLowerCase();
    const username = String(req.body?.username || req.body?.name || email.split('@')[0] || 'Learner').trim();
    const newUser = {
      ...demoUser,
      _id: `lorek-${Date.now()}`,
      id: `lorek-${Date.now()}`,
      username,
      name: username,
      email
    };
    usersByEmail.set(email, newUser);
    const payload = {
      token: 'lorek-local-jwt-token',
      refreshToken: 'lorek-local-refresh-token',
      expiresIn: 604800,
      user: newUser
    };
    res.status(201).json({
      success: true,
      message: 'Account created! You can now sign in and begin learning.',
      ...payload,
      data: payload
    });
  });

  app.post('/api/auth/refresh-token', (_req, res) => {
    res.json({
      success: true,
      token: 'lorek-local-jwt-token',
      refreshToken: 'lorek-local-refresh-token'
    });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ success: true });
  });

  app.get(['/api/auth/profile', '/api/user/me', '/api/user/profile'], (_req, res) => {
    res.json({ success: true, data: { user: demoUser, ...demoUser } });
  });

  app.put(['/api/auth/profile', '/api/user/profile'], (req, res) => {
    Object.assign(demoUser, req.body || {});
    res.json({ success: true, data: { user: demoUser, ...demoUser } });
  });

  app.get('/api/user/stats', (_req, res) => {
    res.json({
      success: true,
      data: {
        xp: demoUser.xp,
        streak: demoUser.streak,
        lessonsCompleted: completedLessonsSet.size,
        wordsLearned: 24 + completedLessonsSet.size * 5
      }
    });
  });

  // Curriculum & Lessons (supports both /practice-now and Expo /app schemas)
  app.get('/api/curriculum', (req, res) => {
    const lang = getRequestedLang(req);
    res.json({ lang, units: getCurriculum(lang) });
  });

  const mapExpoLesson = (l: ReturnType<typeof getCurriculum>[number]['lessons'][number], idx: number) => ({
    _id: l.id,
    id: l.id,
    unitId: `unit-${l.unitIndex}`,
    unitTitle: l.unitTitle,
    order: idx + 1,
    title: { english: l.title, native: l.title },
    description: { english: l.introduction },
    level: l.unitIndex <= 2 ? 'beginner' : l.unitIndex <= 4 ? 'intermediate' : 'advanced',
    category: l.category || 'basics',
    type: l.type || 'vocabulary',
    estimatedMinutes: l.estimatedMinutes,
    rewards: { points: 25 },
    isUnlocked: true,
    progress: completedLessonsSet.has(l.id) ? 100 : 0,
    userProgress: {
      completed: completedLessonsSet.has(l.id),
      score: completedLessonsSet.has(l.id) ? 100 : 0
    },
    content: {
      introduction: { english: l.introduction },
      vocabulary: l.vocabulary.map((v) => ({
        word: v.word,
        izon: v.word,
        english: v.english,
        pronunciation: v.howItSounds,
        tip: v.soundTip
      })),
      grammarTips: l.grammarTips,
      examples: l.examples,
      culturalNotes: l.culturalNotes
    },
    exercises: l.exercises
  });

  app.get(['/api/lessons', '/api/public/lessons', '/api/lessons/recommendations/list'], (req, res) => {
    const lang = getRequestedLang(req);
    const units = getCurriculum(lang);
    const all = units.flatMap((u) => u.lessons).map(mapExpoLesson);
    res.json({ success: true, data: all, lessons: all });
  });

  app.get(['/api/lessons/:id', '/api/public/lessons/:id'], (req, res) => {
    const lang = getRequestedLang(req);
    const all = [...getCurriculum('IZON'), ...getCurriculum('OGBIA')].flatMap((u) => u.lessons);
    const found = all.find((l) => l.id === req.params.id) || getCurriculum(lang)[0]?.lessons[0];
    if (!found) {
      res.status(404).json({ success: false, message: 'Lesson not found' });
      return;
    }
    res.json({ success: true, data: mapExpoLesson(found, 0) });
  });

  app.post(['/api/lessons/:id/complete', '/api/progress/lesson/:id'], (req, res) => {
    const lessonId = String(req.params.id);
    completedLessonsSet.add(lessonId);
    demoUser.xp += 25;
    demoUser.points += 25;
    res.json({
      success: true,
      data: { lessonId, completed: true, xpEarned: 25, totalXp: demoUser.xp }
    });
  });

  // Vocabulary
  app.get(['/api/vocabulary', '/api/public/vocabulary', '/api/vocabulary/search', '/api/public/vocabulary/search'], (req, res) => {
    const lang = getRequestedLang(req);
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const items = getVocabulary(lang, category, q);
    const expoItems = items.map((item) => ({
      ...item,
      _id: item.id,
      izonWord: item.word,
      englishTranslation: item.english,
      pronunciation: item.howItSounds,
      difficulty: 'beginner',
      isFavorite: favoriteVocabSet.has(item.id)
    }));
    res.json({ success: true, lang, total: items.length, items, data: expoItems });
  });

  app.get(['/api/vocabulary/stats', '/api/vocabulary/stats/overview'], (req, res) => {
    const lang = getRequestedLang(req);
    const items = getVocabulary(lang, 'all', '');
    res.json({
      success: true,
      data: { total: items.length, mastered: completedLessonsSet.size * 4, learning: 12 }
    });
  });

  app.get(['/api/vocabulary/daily-mix/personalized', '/api/vocabulary/word-of-day/featured', '/api/public/word-of-day'], (req, res) => {
    const lang = getRequestedLang(req);
    const items = getVocabulary(lang, 'all', '').slice(0, 10);
    res.json({
      success: true,
      data: items.map((item) => ({
        ...item,
        _id: item.id,
        izonWord: item.word,
        englishTranslation: item.english,
        pronunciation: item.howItSounds
      }))
    });
  });

  app.get('/api/vocabulary/favorites/list', (_req, res) => {
    res.json({ success: true, data: Array.from(favoriteVocabSet) });
  });

  app.post('/api/vocabulary/:id/favorite', (req, res) => {
    favoriteVocabSet.add(String(req.params.id));
    res.json({ success: true });
  });

  app.delete('/api/vocabulary/:id/favorite', (req, res) => {
    favoriteVocabSet.delete(String(req.params.id));
    res.json({ success: true });
  });

  app.get(['/api/vocabulary/mastery/stats', '/api/vocabulary/review', '/api/vocabulary/suggestions/learning', '/api/vocabulary/recent', '/api/vocabulary/random/selection'], (req, res) => {
    const lang = getRequestedLang(req);
    const items = getVocabulary(lang, 'all', '').slice(0, 12);
    res.json({
      success: true,
      data: items.map((item) => ({ ...item, _id: item.id, izonWord: item.word, pronunciation: item.howItSounds }))
    });
  });

  app.get(['/api/pronunciation-guide', '/api/public/pronunciation/guide'], (_req, res) => {
    res.json({ success: true, rules: PRONUNCIATION_RULES, data: PRONUNCIATION_RULES });
  });

  // Progress, Gamification & Leaderboard
  app.get(['/api/progress', '/api/progress/stats', '/api/progress/stats/detailed'], (_req, res) => {
    res.json({
      success: true,
      data: {
        progress: {
          currentStreak: demoUser.streak,
          totalPoints: demoUser.xp,
          dailyProgress: Math.min(demoUser.dailyGoal, 10 + completedLessonsSet.size * 5),
          dailyGoal: demoUser.dailyGoal,
          completedLessons: Array.from(completedLessonsSet)
        },
        statistics: {
          averageScore: 92,
          lessonsCompleted: completedLessonsSet.size,
          wordsLearned: 24 + completedLessonsSet.size * 5
        }
      }
    });
  });

  app.get(['/api/progress/badges', '/api/progress/achievements'], (_req, res) => {
    res.json({
      success: true,
      data: [
        { _id: 'b1', name: 'First Greeting', title: 'First Greeting', icon: '🌿', unlocked: true },
        { _id: 'b2', name: 'River Explorer', title: 'River Explorer', icon: '🛶', unlocked: true },
        { _id: 'b3', name: 'Proverb Keeper', title: 'Proverb Keeper', icon: '📜', unlocked: completedLessonsSet.size > 0 }
      ]
    });
  });

  app.get('/api/progress/streak', (_req, res) => {
    res.json({ success: true, data: { current: demoUser.streak, longest: 5 } });
  });

  app.post('/api/progress/streak', (_req, res) => {
    res.json({ success: true, data: { current: demoUser.streak, longest: 5 } });
  });

  app.get('/api/progress/points', (_req, res) => {
    res.json({ success: true, data: { points: demoUser.xp } });
  });

  app.get('/api/progress/rank', (_req, res) => {
    res.json({ success: true, data: { rank: 1, xp: demoUser.xp } });
  });

  app.get(['/api/leaderboard', '/api/progress/leaderboard', '/api/community/leaderboard'], (_req, res) => {
    res.json({
      success: true,
      data: [
        { _id: 'u1', username: 'Pere', xp: demoUser.xp, streak: demoUser.streak, rank: 1 },
        { _id: 'u2', username: 'Ada', xp: 105, streak: 2, rank: 2 },
        { _id: 'u3', username: 'Tari', xp: 85, streak: 2, rank: 3 }
      ]
    });
  });

  app.get(['/api/community/feed', '/api/community/discussions'], (_req, res) => {
    const { contributions } = getCultureData('ALL');
    res.json({
      success: true,
      data: contributions.map((c) => ({
        _id: c.id,
        user: { username: c.contributorName },
        author: { username: c.contributorName },
        title: `${c.phrase} (${c.languageCode})`,
        content: `${c.phrase} — ${c.englishMeaning}`,
        likesCount: 4,
        createdAt: c.createdAt
      }))
    });
  });

  app.get(['/api/community/friends', '/api/community/friends/requests', '/api/community/friends/requests/sent'], (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.get(['/api/messages/conversations', '/api/messages/unread/count'], (_req, res) => {
    res.json({ success: true, data: [], unreadCount: 0 });
  });

  app.get(['/api/search/recent', '/api/search/trending'], (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.get('/api/search', (req, res) => {
    const lang = getRequestedLang(req);
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const items = getVocabulary(lang, 'all', q).slice(0, 20);
    res.json({ success: true, data: items });
  });

  app.get('/api/notifications', (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.get('/api/games/words', (req, res) => {
    const lang = getRequestedLang(req);
    const items = getVocabulary(lang, 'all', '').slice(0, 20);
    res.json({ success: true, data: items });
  });

  app.get('/api/games/stats', (_req, res) => {
    res.json({ success: true, data: { gamesPlayed: 4, highScore: 180, totalPoints: demoUser.xp } });
  });

  app.get('/api/games/leaderboard/:gameType', (_req, res) => {
    res.json({
      success: true,
      data: [
        { _id: 'u1', username: demoUser.username, score: 180, rank: 1 },
        { _id: 'u2', username: 'Ada', score: 150, rank: 2 }
      ]
    });
  });

  app.post('/api/games/start', (_req, res) => {
    res.json({ success: true, data: { sessionId: `game-${Date.now()}` } });
  });

  app.post('/api/games/submit', (req, res) => {
    const score = Number(req.body?.score || 20);
    demoUser.xp += score;
    demoUser.points += score;
    res.json({ success: true, data: { score, totalXp: demoUser.xp } });
  });

  app.get('/api/practice/daily', (req, res) => {
    const lang = getRequestedLang(req);
    const items = getVocabulary(lang, 'all', '').slice(0, 10);
    res.json({
      success: true,
      data: items.map((item) => ({
        _id: item.id,
        word: item.word,
        izonWord: item.word,
        english: item.english,
        pronunciation: item.howItSounds
      }))
    });
  });

  app.get('/api/practice/forecast', (_req, res) => {
    res.json({ success: true, data: { dueToday: 5, dueTomorrow: 3, mastered: 12 } });
  });

  app.post('/api/practice/submit', (_req, res) => {
    demoUser.xp += 10;
    res.json({ success: true, data: { totalXp: demoUser.xp } });
  });

  app.get('/api/progress/categories', (_req, res) => {
    res.json({
      success: true,
      data: [
        { category: 'greetings', completed: 4, total: 6 },
        { category: 'family', completed: 3, total: 5 },
        { category: 'food', completed: 2, total: 5 }
      ]
    });
  });

  app.get('/api/progress/graph', (_req, res) => {
    res.json({
      success: true,
      data: {
        labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
        values: [15, 25, 20, 30, 15, 25, 20]
      }
    });
  });

  app.get(['/api/leaderboard/rank', '/api/leaderboard/friends'], (_req, res) => {
    res.json({
      success: true,
      data: [{ _id: 'u1', username: demoUser.username, xp: demoUser.xp, streak: demoUser.streak, rank: 1 }]
    });
  });

  app.get(['/api/referral/referral-stats', '/api/referral/referral-code'], (_req, res) => {
    res.json({ success: true, data: { code: 'LOREK-DELTA', referralsCount: 0, rewardsEarned: 0 } });
  });

  app.get('/api/premium/status', (_req, res) => {
    res.json({ success: true, data: { isPremium: true, plan: 'community-open' } });
  });

  app.get('/api/offline-phrasebook', (req, res) => {
    const lang = typeof req.query.lang === 'string' ? req.query.lang.toUpperCase() : 'IZON';
    const langLabel = lang.startsWith('OGB') ? 'Ogbia' : 'Izon';
    const vocabItems = getVocabulary(lang, 'all', '').slice(0, 120);
    const { proverbs } = getCultureData(lang);
    const esc = (s: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Lorek Offline Phrasebook — ${esc(langLabel)}</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 820px; margin: 2rem auto; padding: 0 1rem; color: #112219; background: #f7f9f7; line-height: 1.5; }
  h1 { color: #1a4c2e; }
  .card { background: #fff; border: 1px solid #dce5df; border-radius: 12px; padding: 14px 16px; margin-bottom: 10px; }
  .word { font-size: 1.15rem; font-weight: 700; }
  .sound { color: #b45309; font-size: 0.9rem; }
</style>
</head>
<body>
  <h1>Lorek Offline Phrasebook — ${esc(langLabel)}</h1>
  <p>Works anywhere without internet. Print or open in any browser.</p>
  <h2>Proverbs</h2>
  ${proverbs
    .map(
      (p) =>
        `<div class="card"><div class="word">“${esc(p.native)}”</div><div class="sound">Say: ${esc(p.howItSounds)}</div><div><strong>Meaning:</strong> ${esc(p.meaning)}</div></div>`
    )
    .join('\n')}
  <h2>Everyday Words & Phrases</h2>
  ${vocabItems
    .map(
      (v) =>
        `<div class="card"><div class="word">${esc(v.word)} — ${esc(v.english)}</div><div class="sound">Say: ${esc(v.howItSounds)}</div></div>`
    )
    .join('\n')}
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="lorek-${langLabel.toLowerCase()}-phrasebook.html"`);
    res.send(html);
  });

  app.post(['/api/translate', '/api/translator/translate'], (req, res) => {
    const body = (req.body || {}) as {
      text?: string;
      sourceText?: string;
      from?: string;
      sourceLang?: string;
      to?: string;
      targetLang?: string;
    };
    const text = typeof body.text === 'string' ? body.text : typeof body.sourceText === 'string' ? body.sourceText : '';
    const from = String(body.from || body.sourceLang || 'EN');
    const to = String(body.to || body.targetLang || getRequestedLang(req));

    if (!text.trim()) {
      res.status(400).json({ error: 'Please enter a word or phrase to translate.' });
      return;
    }

    const result = translateText({ text, from, to });
    translationHistory.unshift({
      _id: `tr-${Date.now()}`,
      sourceText: text,
      translatedText: result.translated,
      from,
      to,
      pronunciation: result.howItSounds,
      createdAt: new Date().toISOString()
    });
    res.json({
      ...result,
      success: true,
      data: {
        translation: result.translated,
        translatedText: result.translated,
        pronunciation: result.howItSounds,
        confidence: 'high',
        alternatives: result.alternatives,
        wordBreakdown: result.wordBreakdown
      }
    });
  });

  app.get('/api/translator/translations', (_req, res) => {
    res.json({ success: true, data: translationHistory.slice(0, 20) });
  });

  app.get(['/api/culture', '/api/culture/', '/api/culture/proverbs', '/api/culture/proverbs/daily', '/api/culture/proverbs/featured', '/api/public/proverbs/today'], (req, res) => {
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'ALL';
    const culture = getCultureData(lang);
    res.json({
      ...culture,
      success: true,
      data: culture.proverbs
    });
  });

  app.get('/api/culture/categories', (_req, res) => {
    res.json({
      success: true,
      data: [
        { _id: 'cat-1', name: 'Greetings & Respect', slug: 'greetings' },
        { _id: 'cat-2', name: 'Wisdom & Proverbs', slug: 'wisdom' },
        { _id: 'cat-3', name: 'Family & Heritage', slug: 'family' }
      ]
    });
  });

  app.post('/api/contributions', (req, res) => {
    const body = (req.body || {}) as {
      languageCode?: string;
      phrase?: string;
      englishMeaning?: string;
      howItSounds?: string;
      contextNote?: string;
      contributorName?: string;
    };

    if (!body.phrase?.trim() || !body.englishMeaning?.trim()) {
      res.status(400).json({ error: 'Please include both the phrase and its English meaning.' });
      return;
    }

    const saved = addContribution({
      languageCode: (body.languageCode || 'EPIE').toUpperCase(),
      phrase: body.phrase.trim(),
      englishMeaning: body.englishMeaning.trim(),
      howItSounds: (body.howItSounds || '').trim(),
      contextNote: (body.contextNote || 'Shared by a community learner').trim(),
      contributorName: (body.contributorName || 'Heritage Learner').trim()
    });

    res.status(201).json({ contribution: saved });
  });

  // 1. Original Lorek Landing Page at /
  app.get('/', (_req, res) => {
    res.sendFile(path.join(webDir, 'index.html'));
  });

  // 2. Original standalone web pages from /web
  for (const page of ['verify-email', 'reset-password', 'achievements', 'streak-reminder', 'weekly-report']) {
    app.get(`/${page}`, (_req, res) => {
      res.sendFile(path.join(webDir, `${page}.html`));
    });
  }

  // 3. Original Expo Web App static bundles & assets (/app/_expo, /_expo, /assets, /favicon.ico)
  const staticAssetOpts = { maxAge: '1d', etag: true };
  app.get('/favicon.ico', (_req, res) => {
    res.sendFile(path.join(webAppDir, 'favicon.ico'));
  });
  app.use('/app/_expo', express.static(path.join(webAppDir, '_expo'), staticAssetOpts));
  app.use('/_expo', express.static(path.join(webAppDir, '_expo'), staticAssetOpts));
  app.use('/app/assets', express.static(path.join(webAppDir, 'assets'), staticAssetOpts));
  app.use('/assets', express.static(path.join(webAppDir, 'assets'), staticAssetOpts));
  app.use('/app', express.static(webAppDir, { index: false }));

  // 4. Original Expo Web App entry & client-side routes
  const expoRoutes = [
    '/app',
    '/app/',
    '/app/{*splat}',
    '/Main',
    '/Main/',
    '/Main/{*splat}',
    '/main',
    '/main/',
    '/main/{*splat}',
    '/login',
    '/register',
    '/Onboarding',
    '/lessons',
    '/dashboard',
    '/profile',
    '/settings',
    '/community',
    '/culture',
    '/practice'
  ];
  app.get(expoRoutes, (_req, res) => {
    res.sendFile(path.join(webAppDir, 'index.html'));
  });

  // 5. Serve static files from /web (manifest, sw.js) and /public (PWA icons)
  app.use(express.static(webDir, { index: false }));
  app.use(express.static(publicDir, { index: false }));

  // 6. Optional no-signup Quick Practice Companion at /practice-now
  // Bind port 3000 IMMEDIATELY so /, /app, /assets/*, and /api/* never stall behind Vite startup
  if (!isProd) {
    let viteInstance: Awaited<ReturnType<typeof import('vite').createServer>> | null = null;
    const viteInitPromise = import('vite')
      .then(({ createServer }) =>
        createServer({
          server: { middlewareMode: true },
          appType: 'custom'
        })
      )
      .then((vite) => {
        viteInstance = vite;
        return vite;
      })
      .catch((err) => {
        console.error('Vite middleware initialization error:', err);
        return null;
      });

    app.get(['/practice-now', '/practice-now/{*splat}'], async (req, res, next) => {
      try {
        const vite = viteInstance || (await viteInitPromise);
        const rawHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');
        if (!vite) {
          res.status(200).set({ 'Content-Type': 'text/html' }).end(rawHtml);
          return;
        }
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        next(err);
      }
    });

    app.use(async (req, res, next) => {
      const vite = viteInstance || (await viteInitPromise);
      if (!vite) {
        next();
        return;
      }
      vite.middlewares(req, res, next);
    });
  } else {
    const distDir = path.join(rootDir, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get(['/practice-now', '/practice-now/{*splat}'], (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Lorek server listening on http://0.0.0.0:${port}`);
  });
}

createAppServer().catch((err) => {
  console.error('Failed to start Lorek server:', err);
  process.exit(1);
});
