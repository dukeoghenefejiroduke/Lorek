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
      'Content-Type,Authorization,Accept,Accept-Language,Origin,X-Requested-With,X-API-Key,X-Request-ID,X-Refresh-Token,X-Client-Version,X-Client-Platform,X-Client-Environment,Cache-Control,Pragma,Expires'
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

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
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
    progress: {
      lessonStats: { totalCompleted: 2 },
      streak: { current: 3, longest: 5 },
      completionRate: 18
    }
  };
  const usersByEmail = new Map<string, typeof demoUser & { password?: string }>([
    [demoUser.email, { ...demoUser, password: 'password123' }]
  ]);
  const sanitizeUser = (u: typeof demoUser & { password?: string }) => {
    const { password: _pw, ...safe } = u;
    return safe;
  };
  const demoBadges = [
    { _id: 'b1', name: 'First Greeting', title: 'First Greeting', description: 'Learned your first greeting', icon: '🌿', tier: 'gold', unlocked: true, progress: 100 },
    { _id: 'b2', name: 'River Explorer', title: 'River Explorer', description: 'Started a regional language track', icon: '🛶', tier: 'silver', unlocked: true, progress: 100 },
    { _id: 'b3', name: 'Proverb Keeper', title: 'Proverb Keeper', description: 'Complete your first lesson', icon: '📜', tier: 'bronze', unlocked: true, progress: 100 }
  ];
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

  app.get(['/api/version', '/version'], (_req, res) => {
    res.json({
      success: true,
      latestVersion: '1.0.0',
      version: '1.0.0',
      minSupportedVersion: '1.0.0',
      updateUrl: '/app',
      data: {
        latestVersion: '1.0.0',
        version: '1.0.0',
        minSupportedVersion: '1.0.0',
        updateUrl: '/app'
      }
    });
  });

  app.get(['/api/languages', '/api/user/languages'], (_req, res) => {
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

  app.post('/api/languages/user/add', (req, res) => {
    const code = String(req.body?.languageCode || '').toUpperCase();
    res.json({ success: true, message: `Added ${code}` });
  });

  app.delete('/api/languages/user/remove/:code', (req, res) => {
    res.json({ success: true, message: `Removed ${req.params.code}` });
  });

  app.put('/api/user/language', (req, res) => {
    const raw = req.body?.language;
    const code = typeof raw === 'string' ? raw.toUpperCase() : String(raw?.code || 'IZON').toUpperCase();
    demoUser.activeLanguage = code;
    res.json({ success: true, data: { activeLanguage: code } });
  });

  app.get('/api/languages/:code', (req, res) => {
    const code = String(req.params.code || 'IZON').toUpperCase();
    const found = LANGUAGES_META.find((l) => l.code === code) || LANGUAGES_META[0];
    res.json({ success: true, data: found });
  });

  // Auth endpoints
  app.post(['/api/auth/login', '/auth/login'], (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ success: false, message: 'Please provide an email address.' });
      return;
    }
    const existing = usersByEmail.get(email);
    const userObj = existing
      ? sanitizeUser(existing)
      : {
          ...demoUser,
          _id: `lorek-${Date.now()}`,
          id: `lorek-${Date.now()}`,
          email,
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

  app.post(['/api/auth/register', '/auth/register'], (req, res) => {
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
    const safeUser = sanitizeUser(newUser);
    const payload = {
      token: 'lorek-local-jwt-token',
      refreshToken: 'lorek-local-refresh-token',
      expiresIn: 604800,
      user: safeUser
    };
    res.status(201).json({
      success: true,
      message: 'Account created! You can now sign in and begin learning.',
      ...payload,
      data: payload
    });
  });

  app.post(['/api/auth/google', '/auth/google'], (req, res) => {
    const email = String(req.body?.email || demoUser.email).trim().toLowerCase();
    const name = String(req.body?.name || email.split('@')[0] || demoUser.name).trim();
    const userObj = {
      ...demoUser,
      _id: `lorek-google-${Date.now()}`,
      id: `lorek-google-${Date.now()}`,
      email,
      username: name.replace(/[^a-zA-Z0-9_]/g, '') || 'Learner',
      name
    };
    const payload = {
      token: 'lorek-local-jwt-token',
      refreshToken: 'lorek-local-refresh-token',
      expiresIn: 604800,
      user: userObj
    };
    res.json({ success: true, ...payload, data: payload });
  });

  app.get(['/api/auth/verify-referral/:code', '/auth/verify-referral/:code'], (req, res) => {
    res.json({
      success: true,
      data: { valid: true, code: req.params.code },
      referrer: { username: 'LorekCommunity', displayName: 'Lorek Community' }
    });
  });

  app.post(['/api/auth/forgot-password', '/auth/forgot-password'], (_req, res) => {
    res.json({ success: true, message: 'Password reset instructions have been sent.' });
  });

  app.post(['/api/auth/reset-password', '/auth/reset-password'], (_req, res) => {
    res.json({ success: true, message: 'Password has been reset successfully.' });
  });

  app.post(['/api/auth/verify-email', '/auth/verify-email'], (_req, res) => {
    res.json({ success: true, message: 'Email verified successfully.' });
  });

  app.post(['/api/auth/change-password', '/auth/change-password'], (_req, res) => {
    res.json({ success: true, message: 'Password updated successfully.' });
  });

  app.post(['/api/auth/generate-api-key', '/auth/generate-api-key'], (_req, res) => {
    res.json({ success: true, data: { id: `key-${Date.now()}`, key: 'lorek-local-api-key', name: 'Local Key' } });
  });

  app.get(['/api/auth/api-keys', '/auth/api-keys'], (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.delete(['/api/auth/api-keys/:keyId', '/auth/api-keys/:keyId'], (_req, res) => {
    res.json({ success: true, message: 'API key revoked.' });
  });

  app.post(['/api/auth/refresh-token', '/auth/refresh-token'], (_req, res) => {
    res.json({
      success: true,
      token: 'lorek-local-jwt-token',
      refreshToken: 'lorek-local-refresh-token'
    });
  });

  app.post(['/api/auth/logout', '/auth/logout'], (_req, res) => {
    res.json({ success: true });
  });

  app.get(['/api/auth/profile', '/auth/profile', '/api/user/me', '/api/user/profile', '/api/user/profile/:userId'], (_req, res) => {
    res.json({ success: true, data: { user: demoUser, ...demoUser } });
  });

  app.put(['/api/auth/profile', '/auth/profile', '/api/user/profile'], (req, res) => {
    Object.assign(demoUser, req.body || {});
    res.json({ success: true, data: { user: demoUser, ...demoUser } });
  });

  app.get(['/api/user/stats', '/api/user/stats/:userId'], (_req, res) => {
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

  app.get('/api/user/badges/:userId', (_req, res) => {
    res.json({ success: true, data: demoBadges });
  });

  app.get('/api/user/activity/:userId', (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.post('/api/user/change-password', (_req, res) => {
    res.json({ success: true, message: 'Password updated successfully' });
  });

  app.delete('/api/user/account', (_req, res) => {
    res.json({ success: true, message: 'Account deactivated' });
  });

  app.get('/api/user/avatar', (_req, res) => {
    res.json({ success: true, avatarUrl: demoUser.avatar });
  });

  app.post('/api/user/avatar', (_req, res) => {
    res.json({ success: true, message: 'Avatar updated', avatarUrl: demoUser.avatar });
  });

  app.delete('/api/user/avatar', (_req, res) => {
    res.json({ success: true, message: 'Avatar reset to default' });
  });

  // Curriculum & Lessons (supports both /practice-now and Expo /app schemas)
  app.get('/api/curriculum', (req, res) => {
    const lang = getRequestedLang(req);
    res.json({ lang, units: getCurriculum(lang) });
  });

  const mapExpoLesson = (l: ReturnType<typeof getCurriculum>[number]['lessons'][number], idx: number) => {
    const mappedVocab = l.vocabulary.map((v) => ({
      word: v.word,
      izon: v.word,
      izonWord: v.word,
      english: v.english,
      englishTranslation: v.english,
      pronunciation: v.howItSounds,
      tip: v.soundTip
    }));
    const mappedExercises = l.exercises.map((ex, eIdx) => ({
      ...ex,
      type: ex.type === 'sentence-builder' || ex.type === 'dialogue' ? 'multiple-choice' : ex.type,
      question: { english: ex.prompt, izon: ex.prompt },
      options: ex.options
        ? ex.options.map((o) => ({ ...o, izon: o.text, english: o.text }))
        : ex.wordTiles
          ? [
              { id: `${ex.id}-a`, text: ex.correctAnswer || ex.wordTiles.join(' '), izon: ex.correctAnswer || ex.wordTiles.join(' '), english: ex.correctAnswer || ex.wordTiles.join(' '), isCorrect: true },
              { id: `${ex.id}-b`, text: ex.wordTiles.slice().reverse().join(' '), izon: ex.wordTiles.slice().reverse().join(' '), english: ex.wordTiles.slice().reverse().join(' '), isCorrect: false }
            ]
          : undefined,
      correctAnswer: ex.correctAnswer || `Practice ${eIdx + 1}`
    }));

    return {
      _id: l.id,
      id: l.id,
      unitId: `unit-${l.unitIndex}`,
      unitTitle: l.unitTitle,
      order: idx + 1,
      title: { english: l.title, native: l.title },
      description: { english: l.introduction },
      level: l.unitIndex <= 2 ? 'beginner' : l.unitIndex <= 4 ? 'intermediate' : 'advanced',
      status: 'published',
      category: l.category || 'basics',
      type: l.type || 'vocabulary',
      duration: l.estimatedMinutes,
      estimatedMinutes: l.estimatedMinutes,
      points: 25,
      rewards: { points: 25 },
      vocabulary: mappedVocab,
      isUnlocked: true,
      progress: completedLessonsSet.has(l.id) ? 100 : 0,
      userProgress: {
        completed: completedLessonsSet.has(l.id),
        score: completedLessonsSet.has(l.id) ? 100 : 0
      },
      content: {
        introduction: { english: l.introduction },
        vocabulary: mappedVocab,
        grammar: l.grammarTips.map((g) => ({
          title: { english: g.title },
          explanation: { english: g.explanation }
        })),
        grammarTips: l.grammarTips,
        examples: l.examples.map((ex) => ({
          ...ex,
          izon: ex.native
        })),
        culturalNotes: l.culturalNotes.map((note) =>
          typeof note === 'string'
            ? { title: { english: 'Cultural Note' }, content: { english: note } }
            : note
        )
      },
      exercises: mappedExercises
    };
  };

  app.get('/api/content/hierarchy', (req, res) => {
    const lang = getRequestedLang(req);
    const units = getCurriculum(lang);
    res.json({
      success: true,
      data: units.map((u, idx) => ({
        _id: u.id,
        id: u.id,
        order: idx + 1,
        title: { english: u.title },
        description: { english: u.summary },
        lessons: u.lessons.map(mapExpoLesson)
      }))
    });
  });

  app.get(['/api/lessons', '/api/public/lessons', '/api/lessons/recommendations/list'], (req, res) => {
    const lang = getRequestedLang(req);
    const units = getCurriculum(lang);
    const unitId = typeof req.query.unitId === 'string' ? req.query.unitId : '';
    const status = typeof req.query.status === 'string' ? req.query.status.toLowerCase() : '';
    const limitNum = Number(req.query.limit || 0);

    let all = units.flatMap((u) => u.lessons).map(mapExpoLesson);
    if (status === 'draft') {
      all = [];
    } else if (unitId) {
      const unitMatched = units.find((u) => u.id === unitId);
      all = unitMatched
        ? unitMatched.lessons.map(mapExpoLesson)
        : all.filter((l) => l.unitId === unitId);
    }
    if (Number.isFinite(limitNum) && limitNum > 0) {
      all = all.slice(0, limitNum);
    }
    res.json({ success: true, data: all, lessons: all });
  });

  app.get('/api/lessons/stats/overview', (_req, res) => {
    res.json({ success: true, data: { total: 12, completed: completedLessonsSet.size } });
  });

  app.get('/api/lessons/:id/progress', (req, res) => {
    const done = completedLessonsSet.has(String(req.params.id));
    res.json({ success: true, data: { lessonId: req.params.id, completed: done, progress: done ? 100 : 0 } });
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
      data: {
        lessonId,
        completed: true,
        xpEarned: 25,
        totalXp: demoUser.xp,
        rewards: { pointsEarned: 25, experienceEarned: 25 },
        statistics: { score: Number(req.body?.score ?? 100), timeSpent: Number(req.body?.timeSpent ?? 60) },
        feedback: ['Great progress building your vocabulary!'],
        nextLesson: null
      }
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
      data: items.map((item) => ({ ...item, _id: item.id, izonWord: item.word, englishTranslation: item.english, pronunciation: item.howItSounds }))
    });
  });

  app.post(['/api/vocabulary/mastery/update', '/api/vocabulary/mastery/batch-update', '/api/vocabulary/add', '/api/vocabulary/bulk', '/api/vocabulary/:id/report'], (_req, res) => {
    res.json({ success: true, message: 'Updated' });
  });

  app.get(['/api/vocabulary/category/:category', '/api/public/vocabulary/category/:category'], (req, res) => {
    const lang = getRequestedLang(req);
    const items = getVocabulary(lang, String(req.params.category || 'all'), '');
    res.json({
      success: true,
      data: items.map((item) => ({ ...item, _id: item.id, izonWord: item.word, englishTranslation: item.english, pronunciation: item.howItSounds }))
    });
  });

  app.get(['/api/public/categories', '/api/public/categories/:name'], (_req, res) => {
    res.json({
      success: true,
      data: ['greetings', 'family', 'nature', 'food', 'numbers', 'verbs'].map((name) => ({ id: name, name }))
    });
  });

  app.get('/api/vocabulary/:id', (req, res) => {
    const lang = getRequestedLang(req);
    const all = getVocabulary(lang, 'all', '');
    const found = all.find((w) => w.id === req.params.id) || all[0];
    if (!found) {
      res.status(404).json({ success: false, message: 'Word not found' });
      return;
    }
    res.json({
      success: true,
      data: { ...found, _id: found.id, izonWord: found.word, englishTranslation: found.english, pronunciation: found.howItSounds, isFavorite: favoriteVocabSet.has(found.id) }
    });
  });

  app.get(['/api/pronunciation-guide', '/api/public/pronunciation/guide'], (_req, res) => {
    res.json({ success: true, rules: PRONUNCIATION_RULES, data: PRONUNCIATION_RULES });
  });

  app.post(['/api/public/validate', '/api/pronunciation/:wordId/validate'], (_req, res) => {
    res.json({ success: true, data: { score: 90, feedback: 'Clear pronunciation!' } });
  });

  app.get('/api/pronunciation/:wordId/tips', (_req, res) => {
    res.json({ success: true, data: { tips: PRONUNCIATION_RULES.slice(0, 3) } });
  });

  app.get('/api/pronunciation/audio/:wordId', (_req, res) => {
    res.status(204).end();
  });

  // Progress, Gamification & Leaderboard
  app.get(['/api/progress', '/api/progress/stats', '/api/progress/stats/detailed'], (_req, res) => {
    const badgesList = [
      { _id: 'b1', name: 'First Greeting', title: 'First Greeting', description: 'Learned your first greeting', icon: '🌿', tier: 'gold', unlocked: true, progress: 100 },
      { _id: 'b2', name: 'River Explorer', title: 'River Explorer', description: 'Started a regional language track', icon: '🛶', tier: 'silver', unlocked: true, progress: 100 },
      { _id: 'b3', name: 'Proverb Keeper', title: 'Proverb Keeper', description: 'Complete your first lesson', icon: '📜', tier: 'bronze', unlocked: completedLessonsSet.size > 0, progress: completedLessonsSet.size > 0 ? 100 : 25 }
    ];
    res.json({
      success: true,
      data: {
        progress: {
          currentStreak: demoUser.streak,
          totalPoints: demoUser.xp,
          dailyProgress: Math.min(demoUser.dailyGoal, 10 + completedLessonsSet.size * 5),
          dailyGoal: demoUser.dailyGoal,
          completedLessons: Array.from(completedLessonsSet),
          lessonProgress: [
            { lessonTitle: 'Greetings & Respect', score: 92, attempts: 1, timeSpent: 300 },
            { lessonTitle: 'Everyday Family Words', score: 88, attempts: 1, timeSpent: 240 }
          ],
          achievements: {
            allBadges: badgesList
          }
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
        { _id: 'b1', name: 'First Greeting', title: 'First Greeting', description: 'Learned your first greeting', icon: '🌿', unlocked: true },
        { _id: 'b2', name: 'River Explorer', title: 'River Explorer', description: 'Started a regional language track', icon: '🛶', unlocked: true },
        { _id: 'b3', name: 'Proverb Keeper', title: 'Proverb Keeper', description: 'Complete your first lesson', icon: '📜', unlocked: completedLessonsSet.size > 0 }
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

  app.post(['/api/progress/achievements/check', '/api/progress/milestone', '/api/progress/rewards/:rewardId/claim', '/api/progress/reset'], (_req, res) => {
    res.json({ success: true, data: { unlocked: [], milestones: [] } });
  });

  app.get(['/api/progress/yearly', '/api/progress/export'], (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.get(['/api/leaderboard', '/api/progress/leaderboard', '/api/community/leaderboard'], (_req, res) => {
    const rows = [
      { _id: 'u1', username: demoUser.username, points: demoUser.xp, xp: demoUser.xp, streak: demoUser.streak, words: 24 + completedLessonsSet.size * 5, lessons: completedLessonsSet.size + 2, accuracy: 92, rank: 1 },
      { _id: 'u2', username: 'Ada', points: 105, xp: 105, streak: 2, words: 18, lessons: 2, accuracy: 89, rank: 2 },
      { _id: 'u3', username: 'Tari', points: 85, xp: 85, streak: 2, words: 14, lessons: 1, accuracy: 86, rank: 3 }
    ];
    res.json({
      success: true,
      data: {
        leaderboard: rows,
        userRank: rows[0]
      }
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

  app.post(['/api/community/friends/request/:id', '/api/community/friends/accept/:id'], (_req, res) => {
    res.json({ success: true, message: 'Friend request updated' });
  });

  app.post('/api/community/posts', (req, res) => {
    res.json({
      success: true,
      data: {
        _id: `post-${Date.now()}`,
        ...(req.body || {}),
        user: { username: demoUser.username },
        likesCount: 0,
        createdAt: new Date().toISOString()
      }
    });
  });

  app.post(['/api/community/posts/:id/like', '/api/community/posts/:id/comments', '/api/community/discussions/:id/reply', '/api/community/discussions/:id/pin', '/api/community/discussions/:id/report'], (_req, res) => {
    res.json({ success: true, message: 'Success' });
  });

  app.delete(['/api/community/posts/:id'], (_req, res) => {
    res.json({ success: true, message: 'Post removed' });
  });

  app.get('/api/community/posts/:id/comments', (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.get(['/api/community/contributions/me', '/api/community/contributions/pending'], (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.post(['/api/community/contributions/:id/review'], (_req, res) => {
    res.json({ success: true, message: 'Contribution reviewed' });
  });

  app.get('/api/community/discussions/:id', (req, res) => {
    res.json({
      success: true,
      data: {
        _id: req.params.id,
        title: 'Community Discussion',
        content: 'Preserving Niger Delta heritage through shared knowledge.',
        replies: []
      }
    });
  });

  app.get(['/api/messages/conversations', '/api/messages/unread/count'], (_req, res) => {
    res.json({ success: true, data: [], unreadCount: 0 });
  });

  app.get(['/api/messages/conversation/:id', '/api/messages/conversations/:id/messages'], (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.post(['/api/messages/conversation', '/api/messages'], (req, res) => {
    res.json({
      success: true,
      data: {
        _id: `msg-${Date.now()}`,
        ...(req.body || {}),
        sender: { username: demoUser.username },
        createdAt: new Date().toISOString()
      }
    });
  });

  app.delete(['/api/messages/conversations/:id', '/api/messages/:id'], (_req, res) => {
    res.json({ success: true, message: 'Message removed' });
  });

  app.get(['/api/search/recent', '/api/search/trending', '/api/search/suggestions'], (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.delete(['/api/search/history', '/api/search/history/:query'], (_req, res) => {
    res.json({ success: true, message: 'Search history updated' });
  });

  app.get('/api/search', (req, res) => {
    const lang = getRequestedLang(req);
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const items = getVocabulary(lang, 'all', q).slice(0, 20);
    res.json({ success: true, data: items });
  });

  // Notifications state & full CRUD endpoints
  interface NotificationItem {
    _id: string;
    type: 'proverb' | 'streak' | 'badge' | 'lesson' | 'achievement' | 'system';
    title: string;
    body: string;
    read: boolean;
    priority: 'low' | 'normal' | 'high';
    createdAt: string;
    metadata?: Record<string, any>;
    data?: Record<string, any>;
  }

  let notificationSettings = {
    channels: {
      push: true,
      email: true,
      sms: false,
      inApp: true,
      sound: true,
      vibration: true
    },
    types: {
      lessonReminders: true,
      streakAlerts: true,
      achievements: true,
      friendActivity: true,
      newContent: true,
      tipsAndTricks: true,
      newsletter: false,
      marketing: false,
      security: true,
      system: true
    },
    quietHours: {
      enabled: false,
      start: '22:00',
      end: '08:00'
    },
    emailFrequency: 'daily'
  };

  let notificationsList: NotificationItem[] = [
    {
      _id: 'notif-1',
      type: 'proverb',
      title: 'Daily Niger Delta Proverb',
      body: 'Urhobo: "O share vwo ophu, o vwo omose hepha." (A patient person is never truly poor.)',
      read: false,
      priority: 'normal',
      createdAt: new Date(Date.now() - 35 * 60 * 1000).toISOString(),
      metadata: { category: 'Wisdom', language: 'URHOBO' },
      data: { proverb: 'O share vwo ophu, o vwo omose hepha.' }
    },
    {
      _id: 'notif-2',
      type: 'streak',
      title: '3-Day Practice Streak Active! 🔥',
      body: 'Keep the momentum going! Complete a 2-minute vocabulary session today to protect your streak.',
      read: false,
      priority: 'high',
      createdAt: new Date(Date.now() - 120 * 60 * 1000).toISOString(),
      metadata: { category: 'Streak', count: 3 }
    },
    {
      _id: 'notif-3',
      type: 'badge',
      title: 'Badge Unlocked: Delta Explorer',
      body: 'Congratulations! You unlocked the "Delta Explorer" badge for studying across regional dialects.',
      read: true,
      priority: 'low',
      createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      metadata: { category: 'Milestones', badgeId: 'delta_explorer' }
    },
    {
      _id: 'notif-4',
      type: 'lesson',
      title: 'New Itsekiri Lesson Ready',
      body: 'Market trading phrases and numerical counting are now available in your learning track.',
      read: true,
      priority: 'normal',
      createdAt: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
      metadata: { category: 'Lessons', language: 'ITSEKIRI' }
    }
  ];

  app.get('/api/notifications/settings', (_req, res) => {
    res.json({
      success: true,
      data: notificationSettings
    });
  });

  app.put('/api/notifications/settings', (req, res) => {
    const body = req.body || {};
    notificationSettings = {
      ...notificationSettings,
      ...body,
      channels: { ...notificationSettings.channels, ...(body.channels || {}) },
      types: { ...notificationSettings.types, ...(body.types || {}) },
      quietHours: { ...notificationSettings.quietHours, ...(body.quietHours || {}) }
    };
    res.json({
      success: true,
      message: 'Notification settings updated successfully',
      data: notificationSettings
    });
  });

  app.get('/api/notifications', (req, res) => {
    const limit = parseInt(String(req.query.limit || '50'), 10);
    const slice = notificationsList.slice(0, isNaN(limit) ? 50 : limit);
    const unreadCount = notificationsList.filter((n) => !n.read).length;
    res.json({
      success: true,
      data: slice,
      unreadCount,
      total: notificationsList.length
    });
  });

  app.patch('/api/notifications/read-all', (_req, res) => {
    notificationsList = notificationsList.map((n) => ({ ...n, read: true }));
    res.json({
      success: true,
      message: 'All notifications marked as read',
      unreadCount: 0
    });
  });

  app.patch('/api/notifications/:id/read', (req, res) => {
    const id = req.params.id;
    notificationsList = notificationsList.map((n) => (n._id === id ? { ...n, read: true } : n));
    const unreadCount = notificationsList.filter((n) => !n.read).length;
    res.json({
      success: true,
      message: 'Notification marked as read',
      data: { read: true },
      unreadCount
    });
  });

  app.delete('/api/notifications/register-token', (_req, res) => {
    res.json({ success: true, message: 'Token unregistered' });
  });

  app.post('/api/notifications/register-token', (_req, res) => {
    res.json({ success: true, message: 'Token registered' });
  });

  app.delete('/api/notifications/:id', (req, res) => {
    const id = req.params.id;
    notificationsList = notificationsList.filter((n) => n._id !== id);
    const unreadCount = notificationsList.filter((n) => !n.read).length;
    res.json({
      success: true,
      message: 'Notification deleted',
      unreadCount
    });
  });

  app.delete('/api/notifications', (_req, res) => {
    notificationsList = [];
    res.json({
      success: true,
      message: 'All notifications cleared',
      unreadCount: 0
    });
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

  app.get('/api/games/history', (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.get('/api/practice/daily', (req, res) => {
    const lang = getRequestedLang(req);
    const items = getVocabulary(lang, 'all', '').slice(0, 10);
    const words = items.map((item) => ({
      _id: item.id,
      id: item.id,
      word: item.word,
      izonWord: item.word,
      english: item.english,
      englishTranslation: item.english,
      pronunciation: item.howItSounds
    }));
    res.json({
      success: true,
      data: {
        sessionId: `srs-${Date.now()}`,
        words,
        stats: {
          dueToday: words.length,
          completedToday: completedLessonsSet.size,
          newAvailable: items.length,
          totalMastered: completedLessonsSet.size * 4
        },
        progress: {
          completed: completedLessonsSet.size,
          total: words.length
        }
      }
    });
  });

  app.get('/api/practice/forecast', (_req, res) => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(Date.now() + i * 86400000).toISOString().split('T')[0];
      const count = i === 0 ? 8 : Math.max(2, 7 - i);
      return { date, count, dueCount: count, estimatedTime: count * 2 };
    });
    res.json({ success: true, data: days });
  });

  app.get('/api/practice/stats', (_req, res) => {
    res.json({
      success: true,
      data: {
        summary: { totalSessions: 4, totalWordsReviewed: 24, averageQuality: 3.6, averageSessionTime: 6 },
        streak: { current: demoUser.streak, longest: 5 },
        mastery: { total: 24, newWords: 12 }
      }
    });
  });

  app.post('/api/practice/submit', (_req, res) => {
    demoUser.xp += 10;
    res.json({ success: true, data: { totalXp: demoUser.xp } });
  });

  app.get('/api/progress/categories', (_req, res) => {
    res.json({
      success: true,
      data: {
        byCategory: {
          greetings: { name: 'Greetings', completed: 4, total: 6, averageScore: 92, completionPercentage: 67, totalTime: 480 },
          family: { name: 'Family', completed: 3, total: 5, averageScore: 88, completionPercentage: 60, totalTime: 360 },
          food: { name: 'Food & Market', completed: 2, total: 5, averageScore: 85, completionPercentage: 40, totalTime: 240 }
        }
      }
    });
  });

  app.get('/api/progress/graph', (_req, res) => {
    const daily = Array.from({ length: 7 }, (_, idx) => {
      const date = new Date(Date.now() - (6 - idx) * 86400000).toISOString().split('T')[0];
      return { date, points: [15, 25, 20, 30, 15, 25, 20][idx] };
    });
    res.json({
      success: true,
      data: {
        daily,
        summary: { totalPoints: demoUser.xp, totalLessons: completedLessonsSet.size + 2, totalTime: 42, averageAccuracy: 92 }
      }
    });
  });

  app.post('/api/progress', (req, res) => {
    if (req.body?.dailyGoal) {
      demoUser.dailyGoal = Number(req.body.dailyGoal);
    }
    res.json({
      success: true,
      data: {
        dailyGoal: demoUser.dailyGoal || 15,
        xp: demoUser.xp,
        streak: demoUser.streak
      }
    });
  });

  app.get('/api/progress/monthly', (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.get(['/api/leaderboard/rank', '/api/leaderboard/friends'], (_req, res) => {
    res.json({
      success: true,
      data: [{ _id: 'u1', username: demoUser.username, points: demoUser.xp, xp: demoUser.xp, streak: demoUser.streak, rank: 1 }]
    });
  });

  app.get('/api/referral/referral-code', (_req, res) => {
    res.json({ success: true, data: { code: 'LOREK-DELTA', link: '/app?ref=LOREK-DELTA' } });
  });

  app.get('/api/referral/referral-stats', (_req, res) => {
    res.json({
      success: true,
      data: { code: 'LOREK-DELTA', totalReferrals: 0, completedReferrals: 0, pendingReferrals: 0, totalEarnedXP: 0 }
    });
  });

  app.post(['/api/referral/referral-code/generate', '/api/referral/generate'], (_req, res) => {
    res.json({ success: true, data: { code: 'LOREK-DELTA-NEW', link: '/app?ref=LOREK-DELTA-NEW' } });
  });

  app.post(['/api/referral/referral-rewards/claim', '/api/referral/claim', '/api/referral/process'], (_req, res) => {
    res.json({ success: true, message: 'Reward claimed!' });
  });

  app.get(['/api/referral/referrals', '/api/referral/referral-rewards'], (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.get('/api/premium/status', (_req, res) => {
    res.json({ success: true, data: { isPremium: true, plan: 'community-open', expiresAt: null } });
  });

  app.get('/api/premium/pricing', (_req, res) => {
    res.json({ success: true, data: { plans: [{ id: 'free', name: 'Open Heritage Community', price: 0 }] } });
  });

  app.get('/api/premium/feature/:featureName', (req, res) => {
    res.json({ success: true, data: { allowed: true, feature: req.params.featureName } });
  });

  app.get('/api/premium/check-limit/:actionType', (_req, res) => {
    res.json({ success: true, data: { allowed: true, remaining: 9999 } });
  });

  app.post(['/api/premium/track-usage', '/api/premium/subscribe', '/api/premium/cancel'], (_req, res) => {
    res.json({ success: true, message: 'OK' });
  });

  app.post(['/api/public/feedback', '/api/feedback'], (_req, res) => {
    res.json({ success: true, message: 'Thank you for your feedback!' });
  });

  app.get(['/api/offline-phrasebook', '/offline-phrasebook'], (req, res) => {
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

  app.post('/api/translator/translations', (req, res) => {
    const item = { _id: `tr-${Date.now()}`, ...(req.body || {}), createdAt: new Date().toISOString() };
    translationHistory.unshift(item);
    res.json({ success: true, data: item });
  });

  app.get(['/api/translator/translations/favorites', '/api/translator/translations/offline-pack'], (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.put('/api/translator/translations/:id/favorite', (_req, res) => {
    res.json({ success: true, data: { isFavorite: true } });
  });

  app.delete(['/api/translator/translations/clear', '/api/translator/translations/:id'], (_req, res) => {
    res.json({ success: true, message: 'Updated' });
  });

  app.post('/api/translator/detect', (_req, res) => {
    res.json({ success: true, data: { language: 'EN' } });
  });

  app.post('/api/translator/translate/batch', (req, res) => {
    const texts = Array.isArray(req.body?.texts) ? req.body.texts : [];
    const to = String(req.body?.to || getRequestedLang(req));
    res.json({
      success: true,
      data: texts.map((t: string) => translateText({ text: String(t), from: 'EN', to }))
    });
  });

  app.post('/api/translator/converse', (req, res) => {
    const message = String(req.body?.message || '').trim();
    const lang = String(req.body?.language || getRequestedLang(req)).toUpperCase();
    const reply = translateText({ text: message || 'hello', from: 'EN', to: lang.startsWith('OGB') ? 'OGBIA' : 'IZON' });
    res.json({
      success: true,
      data: {
        userMessage: {
          id: `u-${Date.now()}`,
          sender: 'user',
          text: message,
          translation: reply.translated,
          timestamp: new Date().toISOString(),
          status: 'delivered'
        },
        botMessage: {
          id: `b-${Date.now() + 1}`,
          sender: 'bot',
          text: reply.translated || 'E duba emi!',
          translation: message ? `Practice response for "${message}" (${reply.howItSounds})` : 'I am fine! Let us keep practicing.',
          timestamp: new Date().toISOString(),
          status: 'delivered'
        }
      }
    });
  });

  app.get(['/api/culture', '/api/culture/', '/api/culture/proverbs'], (req, res) => {
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'ALL';
    const culture = getCultureData(lang);
    res.json({
      ...culture,
      success: true,
      data: culture.proverbs
    });
  });

  app.get(['/api/culture/proverbs/daily', '/api/culture/proverbs/featured', '/api/public/proverbs/today'], (req, res) => {
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'ALL';
    const culture = getCultureData(lang);
    const first = culture.proverbs[0] || {
      id: 'p1',
      native: 'Aua',
      howItSounds: 'ah-oo-ah',
      meaning: 'Thank you / Respectful greeting'
    };
    res.json({
      success: true,
      data: {
        ...first,
        _id: first.id,
        izon: first.native,
        english: first.meaning,
        pronunciation: first.howItSounds
      }
    });
  });

  app.get('/api/culture/categories', (_req, res) => {
    res.json({
      success: true,
      data: [
        { id: 'proverbs', name: 'Proverbs', icon: '📜', color: '#4CAF50', order: 1 },
        { id: 'traditions', name: 'Traditions', icon: '🪔', color: '#FF9800', order: 2 },
        { id: 'greetings', name: 'Greetings & Respect', icon: '🤝', color: '#2196F3', order: 3 }
      ]
    });
  });

  app.get('/api/culture/category/:categoryId', (req, res) => {
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'ALL';
    const culture = getCultureData(lang);
    const proverbs = culture.proverbs.map((p) => ({
      ...p,
      _id: p.id,
      izon: p.native,
      english: p.meaning,
      pronunciation: p.howItSounds
    }));
    res.json({
      success: true,
      data: {
        proverbs,
        content: culture.contributions
      }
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

  app.get('/api/culture/proverbs/stats', (_req, res) => {
    res.json({ success: true, data: { totalProverbs: 48, learnedProverbs: 12, favoriteProverbs: 5 } });
  });

  app.get(['/api/culture/proverbs/category/:category', '/api/culture/proverbs/search'], (req, res) => {
    const lang = typeof req.query.lang === 'string' ? req.query.lang : 'ALL';
    const culture = getCultureData(lang);
    res.json({ success: true, data: culture.proverbs });
  });

  app.get('/api/culture/proverbs/:id', (req, res) => {
    const culture = getCultureData('ALL');
    const found = culture.proverbs.find((p) => p.id === req.params.id) || culture.proverbs[0];
    res.json({ success: true, data: found });
  });

  app.get('/api/culture/content/:id', (req, res) => {
    res.json({ success: true, data: { id: req.params.id, title: 'Cultural Heritage', body: 'Oral tradition and cultural roots of the Niger Delta.' } });
  });

  app.post(['/api/culture/proverbs/:id/feedback', '/api/culture/proverbs/:id/comments', '/api/culture/proverbs/:id/like', '/api/culture/proverbs/:id/share'], (_req, res) => {
    res.json({ success: true, message: 'Updated' });
  });

  app.post(['/api/culture/admin/content', '/api/culture/admin/proverbs', '/api/culture/admin/proverbs/:id/verify'], (_req, res) => {
    res.json({ success: true, message: 'Created' });
  });

  app.put(['/api/culture/admin/content/:id', '/api/culture/admin/proverbs/:id'], (_req, res) => {
    res.json({ success: true, message: 'Updated' });
  });

  app.delete('/api/culture/admin/proverbs/:id', (_req, res) => {
    res.json({ success: true, message: 'Deleted' });
  });

  app.get('/api/admin/dashboard', (_req, res) => {
    res.json({
      success: true,
      data: {
        totalUsers: 142,
        activeToday: 38,
        totalLessons: 64,
        languagesCount: LANGUAGES_META.length
      }
    });
  });

  app.get(['/api/admin/users', '/api/admin/content/stats', '/api/admin/content/pending', '/api/admin/contributions/pending', '/api/admin/knowledge', '/api/admin/analytics', '/api/admin/users/contributors/top'], (_req, res) => {
    res.json({ success: true, data: [] });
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
  app.use(['/app/assets/node_modules', '/assets/node_modules'], express.static(path.join(webAppDir, 'vendor_assets'), staticAssetOpts));
  app.use('/app/assets', express.static(path.join(webAppDir, 'assets'), staticAssetOpts));
  app.use('/assets', express.static(path.join(webAppDir, 'assets'), staticAssetOpts));
  app.use(['/app/assets/images', '/assets/images'], express.static(path.join(rootDir, 'frontend', 'assets', 'images'), staticAssetOpts));
  app.use('/app', express.static(webAppDir, { index: false, redirect: false }));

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
