import crypto from 'node:crypto';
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

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Private storage directories (NEVER exposed via express.static)
  const privateStateDir = path.resolve(rootDir, '.lorek_private_state');
  const privateAudioDir = path.resolve(rootDir, '.lorek_private_audio');
  const privateStateFile = path.join(privateStateDir, 'store.json');
  const tokenSecretFile = path.join(privateStateDir, '.token_secret');
  const previewCredsFile = path.join(privateStateDir, 'preview_credentials.json');
  fs.mkdirSync(privateStateDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(privateAudioDir, { recursive: true, mode: 0o700 });

  const resolvePrivateAudioPath = (fileName: string): string | null => {
    if (!fileName || typeof fileName !== 'string') return null;
    const base = path.basename(fileName);
    if (base !== fileName || /[^a-zA-Z0-9._-]/.test(base)) return null;
    const full = path.resolve(privateAudioDir, base);
    if (!full.startsWith(privateAudioDir + path.sep)) return null;
    return full;
  };

  // Load or generate server-side HMAC signing secret (no hardcoded secret in source)
  let tokenSecret = process.env.JWT_SECRET || '';
  if (!tokenSecret) {
    if (fs.existsSync(tokenSecretFile)) {
      tokenSecret = fs.readFileSync(tokenSecretFile, 'utf8').trim();
    }
    if (!tokenSecret || tokenSecret.length < 32) {
      tokenSecret = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(tokenSecretFile, tokenSecret, { mode: 0o600 });
    }
  }

  const hashPassword = (password: string): string => {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  };

  const verifyPassword = (password: string, stored: string): boolean => {
    if (!password || !stored || !stored.includes(':')) return false;
    const [salt, expectedHex] = stored.split(':');
    if (!salt || !expectedHex) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  };

  const base64Url = (buf: Buffer | string) =>
    Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');

  const signToken = (payload: Record<string, unknown>, expiresInSec: number): string => {
    const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const now = Math.floor(Date.now() / 1000);
    const body = base64Url(JSON.stringify({ ...payload, iat: now, exp: now + expiresInSec }));
    const sig = base64Url(crypto.createHmac('sha256', tokenSecret).update(`${header}.${body}`).digest());
    return `${header}.${body}.${sig}`;
  };

  const verifyToken = (token: string): Record<string, unknown> | null => {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return null;
      const [header, body, sig] = parts;
      const expected = base64Url(crypto.createHmac('sha256', tokenSecret).update(`${header}.${body}`).digest());
      const a = Buffer.from(sig);
      const b = Buffer.from(expected);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
      const json = JSON.parse(Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
      if (!json || typeof json.exp !== 'number' || json.exp < Math.floor(Date.now() / 1000)) return null;
      return json;
    } catch {
      return null;
    }
  };

  interface StoredUser {
    _id: string;
    id: string;
    username: string;
    name: string;
    email: string;
    passwordHash: string;
    role: 'user' | 'reviewer' | 'moderator' | 'admin';
    isPremium: boolean;
    xp: number;
    points: number;
    streak: number;
    longestStreak: number;
    lastActiveDate: string | null;
    level: number;
    dailyGoal: number;
    dailyProgress: number;
    dailyProgressDate: string | null;
    activeLanguage: string;
    avatar: string;
    completedLessons: string[];
    favorites: string[];
    createdAt: string;
  }

  const todayIso = () => new Date().toISOString().slice(0, 10);

  const sanitizeUser = (u: StoredUser) => {
    const { passwordHash: _pw, ...safe } = u;
    const completedCount = Array.isArray(u.completedLessons) ? u.completedLessons.length : 0;
    return {
      ...safe,
      progress: {
        lessonStats: { totalCompleted: completedCount },
        streak: { current: u.streak || 0, longest: u.longestStreak || u.streak || 0 },
        completionRate: Math.min(100, completedCount * 10)
      }
    };
  };

  const makeUser = (opts: {
    id: string;
    username: string;
    email: string;
    password: string;
    role?: StoredUser['role'];
    xp?: number;
    streak?: number;
    dailyGoal?: number;
    activeLanguage?: string;
  }): StoredUser => ({
    _id: opts.id,
    id: opts.id,
    username: opts.username,
    name: opts.username,
    email: opts.email.toLowerCase(),
    passwordHash: hashPassword(opts.password),
    role: opts.role || 'user',
    isPremium: false,
    xp: opts.xp ?? 0,
    points: opts.xp ?? 0,
    streak: opts.streak ?? 0,
    longestStreak: opts.streak ?? 0,
    lastActiveDate: null,
    level: 1,
    dailyGoal: opts.dailyGoal ?? 20,
    dailyProgress: 0,
    dailyProgressDate: todayIso(),
    activeLanguage: opts.activeLanguage || 'IZON',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
    completedLessons: [],
    favorites: [],
    createdAt: new Date().toISOString()
  });

  const REVIEWER_ROLES = new Set(['admin', 'reviewer', 'moderator']);
  const usersByEmail = new Map<string, StoredUser>();
  const usersById = new Map<string, StoredUser>();
  const demoBadges = [
    { _id: 'b1', name: 'First Greeting', title: 'First Greeting', description: 'Learned your first greeting', icon: '🌿', tier: 'gold', unlocked: true, progress: 100 },
    { _id: 'b2', name: 'River Explorer', title: 'River Explorer', description: 'Started a regional language track', icon: '🛶', tier: 'silver', unlocked: true, progress: 100 },
    { _id: 'b3', name: 'Proverb Keeper', title: 'Proverb Keeper', description: 'Complete your first lesson', icon: '📜', tier: 'bronze', unlocked: false, progress: 25 }
  ];
  const completedLessonsSet = new Set<string>();
  const favoriteVocabSet = new Set<string>();
  const translationHistory: Array<Record<string, unknown>> = [];

  // Stateful native audio registry, requests, and unified moderation queue
  interface ApprovedAudioRecord {
    clipId: string;
    url: string;
    word: string;
    wordId?: string;
    languageCode: string;
    dialect: string | null;
    uploadedBy: string;
    approvedAt: string;
  }
  interface ModerationItem {
    _id: string;
    id: string;
    kind: 'audio' | 'vocabulary' | 'phrase';
    status: 'pending' | 'approved' | 'rejected';
    visibility: 'private' | 'public';
    languageCode: string;
    dialect: string | null;
    wordId?: string;
    word: string;
    english: string;
    howItSounds: string;
    contextNote: string;
    permissionToPublish: boolean;
    privateFileName?: string;
    mimeType?: string;
    contributorId?: string;
    contributorName: string;
    createdAt: string;
    reviewedAt?: string;
    reviewedBy?: string;
    rejectionReason?: string;
    publishedToLive?: boolean;
  }
  const audioRecordingsMap = new Map<string, ApprovedAudioRecord>();
  const audioRequestsMap = new Map<string, { wordId: string; word: string; lang: string; count: number; lastRequestedAt: string }>();
  const approvedLiveVocab: Array<{
    id: string;
    word: string;
    english: string;
    howItSounds: string;
    soundTip?: string;
    category: string;
    dialect: string | null;
    example: string;
    exampleEnglish: string;
    lang: string;
    audioUrl?: string;
  }> = [];
  const moderationQueue: ModerationItem[] = [];

  const sanitizeModerationForReviewer = (m: ModerationItem) => {
    const { privateFileName: _pf, ...rest } = m;
    return {
      ...rest,
      audioStreamUrl: m.kind === 'audio' && m.privateFileName ? `/api/admin/audio/${m.id}/stream` : null,
      audioUrl: m.kind === 'audio' && m.status === 'approved' && m.publishedToLive && m.permissionToPublish
        ? `/api/audio/approved/${m.id}/stream`
        : null
    };
  };

  const sanitizeModerationForContributor = (m: ModerationItem) => {
    const { privateFileName: _pf, ...rest } = m;
    return {
      ...rest,
      audioStreamUrl: null,
      audioUrl: m.kind === 'audio' && m.status === 'approved' && m.publishedToLive && m.permissionToPublish
        ? `/api/audio/approved/${m.id}/stream`
        : null
    };
  };

  // Stateful runtime stores for admin, community, knowledge, and version endpoints
  const appVersionConfig = {
    latestVersion: '1.0.0',
    version: '1.0.0',
    minSupportedVersion: '1.0.0',
    updateUrl: '/app'
  };
  const customLessons: Array<Record<string, unknown> & { id: string; _id: string; status: string; lang: string }> = [];
  const publishedLessonIds = new Set<string>();
  const verifiedVocabIds = new Set<string>();
  const deletedVocabIds = new Set<string>();
  const vocabEditsMap = new Map<string, Record<string, unknown>>();
  const knowledgeItems: Array<{ _id: string; id: string; text: string; category: string; createdAt: string; updatedAt?: string }> = [];
  const contentHierarchyExtra: Array<{ id: string; kind: 'course' | 'section' | 'unit'; title: string; parentId?: string; lang: string; createdAt: string }> = [];
  interface CommunityReply {
    _id: string;
    id: string;
    content: string;
    author: { username: string };
    likesCount: number;
    createdAt: string;
  }
  interface CommunityPost {
    _id: string;
    id: string;
    user: { username: string };
    author: { username: string };
    title: string;
    content: string;
    likesCount: number;
    pinned?: boolean;
    reported?: boolean;
    replies: CommunityReply[];
    createdAt: string;
  }
  const communityPosts: CommunityPost[] = [];
  const adminUsersStore = new Map<string, Record<string, unknown> & { id: string; _id: string; username: string; email: string; role: string }>();

  const syncAdminUserStore = (u: StoredUser) => {
    const safe = sanitizeUser(u);
    adminUsersStore.set(u.id, {
      ...safe,
      id: u.id,
      _id: u._id,
      username: u.username,
      email: u.email,
      role: u.role
    });
  };

  const registerUserRecord = (u: StoredUser) => {
    usersByEmail.set(u.email.toLowerCase(), u);
    usersById.set(u.id, u);
    syncAdminUserStore(u);
  };

  const saveState = () => {
    try {
      const payload = {
        users: Array.from(usersByEmail.values()),
        moderationQueue,
        audioRecordings: Array.from(audioRecordingsMap.entries()),
        approvedLiveVocab,
        audioRequests: Array.from(audioRequestsMap.entries())
      };
      fs.writeFileSync(privateStateFile, JSON.stringify(payload, null, 2), { mode: 0o600 });
    } catch (_err) {
      // Ignore write failures in read-only edge cases
    }
  };

  const loadState = () => {
    if (fs.existsSync(privateStateFile)) {
      try {
        const raw = JSON.parse(fs.readFileSync(privateStateFile, 'utf8'));
        if (Array.isArray(raw.users)) {
          for (const u of raw.users) {
            if (u && u.email && u.id && u.passwordHash) {
              registerUserRecord(u as StoredUser);
            }
          }
        }
        if (Array.isArray(raw.moderationQueue)) {
          moderationQueue.push(...raw.moderationQueue);
        }
        if (Array.isArray(raw.audioRecordings)) {
          for (const [k, v] of raw.audioRecordings) {
            if (k && v && v.url) audioRecordingsMap.set(k, v);
          }
        }
        if (Array.isArray(raw.approvedLiveVocab)) {
          approvedLiveVocab.push(...raw.approvedLiveVocab);
        }
        if (Array.isArray(raw.audioRequests)) {
          for (const [k, v] of raw.audioRequests) {
            if (k && v) audioRequestsMap.set(k, v);
          }
        }
      } catch (_err) {
        // Start clean if state file is corrupted
      }
    }

    // Ensure seed learner & reviewer accounts exist (zero hardcoded admin password in source)
    const adminEmail = (process.env.ADMIN_EMAIL || 'reviewer@lorek.app').toLowerCase();
    const learnerEmail = (process.env.DEMO_USER_EMAIL || 'learner@lorek.app').toLowerCase();
    if (!usersByEmail.has(adminEmail) || !usersByEmail.has(learnerEmail)) {
      let generated: Record<string, string> = {};
      if (!isProd && fs.existsSync(previewCredsFile)) {
        try { generated = JSON.parse(fs.readFileSync(previewCredsFile, 'utf8')); } catch { generated = {}; }
      }
      if (!usersByEmail.has(adminEmail)) {
        const adminPw = process.env.ADMIN_PASSWORD || generated.adminPassword || crypto.randomBytes(12).toString('base64url');
        generated.adminEmail = adminEmail;
        generated.adminPassword = adminPw;
        registerUserRecord(makeUser({
          id: 'lorek-reviewer-1',
          username: 'LorekReviewer',
          email: adminEmail,
          password: adminPw,
          role: 'admin',
          xp: 0,
          streak: 0
        }));
      }
      if (!usersByEmail.has(learnerEmail)) {
        const learnerPw = process.env.DEMO_USER_PASSWORD || generated.learnerPassword || crypto.randomBytes(12).toString('base64url');
        generated.learnerEmail = learnerEmail;
        generated.learnerPassword = learnerPw;
        registerUserRecord(makeUser({
          id: 'lorek-user-1',
          username: 'Pere',
          email: learnerEmail,
          password: learnerPw,
          role: 'user',
          xp: 120,
          streak: 3,
          dailyGoal: 20
        }));
      }
      if (!isProd) {
        fs.writeFileSync(previewCredsFile, JSON.stringify(generated, null, 2), { mode: 0o600 });
      }
    }

    if (moderationQueue.length === 0) {
      moderationQueue.push({
        _id: 'mod-seed-1',
        id: 'mod-seed-1',
        kind: 'phrase',
        status: 'pending',
        visibility: 'private',
        languageCode: 'OGBIA',
        dialect: null,
        word: 'Adodón emi nua',
        english: 'Today is good / Thankful today',
        howItSounds: 'Ah-doh-don eh-mee noo-ah',
        contextNote: 'Shared by a community speaker in Kolo for review before publishing.',
        permissionToPublish: true,
        contributorName: 'Adaeze K.',
        createdAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString()
      });
    }
    saveState();
  };
  loadState();

  const getAuthUser = (req: express.Request): StoredUser | null => {
    const authHeader = String(req.headers.authorization || '');
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const decoded = verifyToken(token);
    if (!decoded || decoded.typ === 'refresh') return null;
    const uid = String(decoded.id || '');
    return usersById.get(uid) || null;
  };

  const requireAuth: express.RequestHandler = (req, res, next) => {
    const user = getAuthUser(req);
    if (!user) {
      res.status(401).json({ success: false, message: 'Authentication required. Please sign in.' });
      return;
    }
    (req as express.Request & { user?: StoredUser }).user = user;
    next();
  };

  const requireReviewer: express.RequestHandler = (req, res, next) => {
    const user = getAuthUser(req);
    if (!user) {
      res.status(401).json({ success: false, message: 'Authentication required.' });
      return;
    }
    if (!REVIEWER_ROLES.has(user.role)) {
      res.status(403).json({ success: false, message: 'Reviewer or admin permission required.' });
      return;
    }
    (req as express.Request & { user?: StoredUser }).user = user;
    next();
  };

  const requireAdmin: express.RequestHandler = (req, res, next) => {
    const user = getAuthUser(req);
    if (!user) {
      res.status(401).json({ success: false, message: 'Authentication required.' });
      return;
    }
    if (user.role !== 'admin') {
      res.status(403).json({ success: false, message: 'Admin permission required.' });
      return;
    }
    (req as express.Request & { user?: StoredUser }).user = user;
    next();
  };

  const getReqUser = (req: express.Request): StoredUser | null =>
    ((req as express.Request & { user?: StoredUser }).user) || getAuthUser(req);

  const demoUser = usersById.get('lorek-user-1') || Array.from(usersByEmail.values())[0];

  const cleanDialect = (val: unknown): string | null => {
    if (typeof val !== 'string') return null;
    const t = val.trim();
    if (!t || ['null', 'undefined', 'unknown', 'n/a'].includes(t.toLowerCase())) return null;
    return t;
  };

  const getEnrichedVocabulary = (lang: string, category = 'all', q = '') => {
    const base = getVocabulary(lang, category, q)
      .filter((item) => !deletedVocabIds.has(item.id))
      .map((item) => {
        const rec = audioRecordingsMap.get(item.id);
        const edit = vocabEditsMap.get(item.id) || {};
        const d = cleanDialect((edit.dialect as string | undefined) ?? rec?.dialect ?? (item as { dialect?: string }).dialect);
        return {
          ...item,
          ...edit,
          id: item.id,
          dialect: d,
          verified: verifiedVocabIds.has(item.id),
          audioUrl: rec?.url || null,
          audioAvailable: Boolean(rec?.url)
        };
      });
    const normLang = lang.toUpperCase().startsWith('OGB') ? 'OGBIA' : 'IZON';
    const extra = approvedLiveVocab
      .filter((v) => v.lang === normLang)
      .filter((v) => !category || category === 'all' || v.category.toLowerCase() === category.toLowerCase())
      .filter((v) => {
        if (!q || !q.trim()) return true;
        const ql = q.trim().toLowerCase();
        return v.word.toLowerCase().includes(ql) || v.english.toLowerCase().includes(ql) || v.howItSounds.toLowerCase().includes(ql);
      })
      .map((item) => {
        const rec = audioRecordingsMap.get(item.id);
        const url = rec?.url || item.audioUrl || null;
        return {
          ...item,
          dialect: cleanDialect(rec?.dialect ?? item.dialect),
          audioUrl: url,
          audioAvailable: Boolean(url)
        };
      });
    return [...extra, ...base];
  };

  // Build exact top 200 prioritized core Izon items (160 core vocab + 40 core proverbs & lesson phrases)
  const buildPriorityAudioItems = (lang: 'IZON' | 'OGBIA') => {
    const vocab = getEnrichedVocabulary(lang, 'all', '');
    const items: Array<{
      id: string;
      word: string;
      english: string;
      howItSounds: string;
      category: string;
      type: 'vocab' | 'proverb' | 'phrase';
      dialect: string | null;
      priority: number;
      audioAvailable: boolean;
      audioUrl: string | null;
      requestCount: number;
    }> = vocab.map((v, i) => ({
      id: v.id,
      word: v.word,
      english: v.english,
      howItSounds: v.howItSounds,
      category: v.category,
      type: 'vocab' as const,
      dialect: cleanDialect(v.dialect),
      priority: i + 1,
      audioAvailable: Boolean(v.audioAvailable),
      audioUrl: v.audioUrl || null,
      requestCount: audioRequestsMap.get(v.id)?.count || 0
    }));

    const seenWords = new Set(items.map((x) => x.word.toLowerCase().trim()));
    if (lang === 'IZON' && items.length < 200) {
      const { proverbs } = getCultureData('IZON');
      for (const p of proverbs) {
        if (items.length >= 200) break;
        const key = p.native.toLowerCase().trim();
        if (seenWords.has(key)) continue;
        seenWords.add(key);
        const rec = audioRecordingsMap.get(p.id);
        items.push({
          id: p.id,
          word: p.native,
          english: p.meaning,
          howItSounds: p.howItSounds,
          category: p.category || 'proverb',
          type: 'proverb',
          dialect: cleanDialect((p as { dialect?: string }).dialect),
          priority: items.length + 1,
          audioAvailable: Boolean(rec?.url),
          audioUrl: rec?.url || null,
          requestCount: audioRequestsMap.get(p.id)?.count || 0
        });
      }
      const units = getCurriculum('IZON');
      for (const u of units) {
        for (const l of u.lessons) {
          for (const ex of l.examples || []) {
            if (items.length >= 200) break;
            const key = String(ex.native || '').toLowerCase().trim();
            if (!key || seenWords.has(key)) continue;
            seenWords.add(key);
            const exId = `iz-phr-${items.length + 1}`;
            const rec = audioRecordingsMap.get(exId);
            items.push({
              id: exId,
              word: ex.native,
              english: ex.english,
              howItSounds: ex.howItSounds || '',
              category: l.category || 'phrase',
              type: 'phrase',
              dialect: cleanDialect((ex as { dialect?: string }).dialect ?? (l as { dialect?: string }).dialect),
              priority: items.length + 1,
              audioAvailable: Boolean(rec?.url),
              audioUrl: rec?.url || null,
              requestCount: audioRequestsMap.get(exId)?.count || 0
            });
          }
          if (items.length >= 200) break;
        }
        if (items.length >= 200) break;
      }
      if (items.length < 200) {
        for (const u of units) {
          for (const l of u.lessons) {
            for (const v of l.vocabulary || []) {
              if (items.length >= 200) break;
              const raw = String(v.word || '').trim();
              const key = raw.toLowerCase();
              if (!raw || seenWords.has(key)) continue;
              seenWords.add(key);
              const vId = `iz-lvoc-${items.length + 1}`;
              const rec = audioRecordingsMap.get(vId);
              items.push({
                id: vId,
                word: raw,
                english: v.english || '',
                howItSounds: v.howItSounds || '',
                category: l.category || 'vocab',
                type: 'vocab',
                dialect: cleanDialect((v as { dialect?: string }).dialect ?? (l as { dialect?: string }).dialect),
                priority: items.length + 1,
                audioAvailable: Boolean(rec?.url),
                audioUrl: rec?.url || null,
                requestCount: audioRequestsMap.get(vId)?.count || 0
              });
            }
            for (const ex of l.exercises || []) {
              if (items.length >= 200) break;
              if (ex.type !== 'sentence-builder' && ex.type !== 'translation' && ex.type !== 'dialogue') continue;
              const raw = String(ex.correctAnswer || '').trim();
              const key = raw.toLowerCase();
              if (!raw || raw.startsWith('Practice ') || raw.length < 2 || seenWords.has(key)) continue;
              seenWords.add(key);
              const exId = `iz-ex-${items.length + 1}`;
              const rec = audioRecordingsMap.get(exId);
              const cleanMeaning = String(ex.prompt || '')
                .replace(/^Translate(?: the conversation)?:\s*/i, '')
                .replace(/^Tap the words in order to say:\s*/i, '')
                .replace(/^["']|["']$/g, '')
                .trim();
              items.push({
                id: exId,
                word: raw,
                english: cleanMeaning,
                howItSounds: '',
                category: l.category || 'phrase',
                type: 'phrase',
                dialect: cleanDialect((ex as { dialect?: string }).dialect ?? (l as { dialect?: string }).dialect),
                priority: items.length + 1,
                audioAvailable: Boolean(rec?.url),
                audioUrl: rec?.url || null,
                requestCount: audioRequestsMap.get(exId)?.count || 0
              });
            }
            if (items.length >= 200) break;
          }
          if (items.length >= 200) break;
        }
      }
    }
    return items.slice(0, 200);
  };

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
      ...appVersionConfig,
      data: { ...appVersionConfig }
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
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (!email || !email.includes('@')) {
        res.status(400).json({ success: false, message: 'Please provide a valid email address.' });
        return;
      }
      if (!password) {
        res.status(400).json({ success: false, message: 'Please enter your password.' });
        return;
      }
      const existing = usersByEmail.get(email);
      if (!existing || !verifyPassword(password, existing.passwordHash)) {
        res.status(401).json({ success: false, message: 'Invalid email or password.' });
        return;
      }
      const token = signToken({ id: existing.id, email: existing.email, role: existing.role, typ: 'access' }, 7 * 24 * 3600);
      const refreshToken = signToken({ id: existing.id, typ: 'refresh' }, 30 * 24 * 3600);
      const userObj = sanitizeUser(existing);
      const payload = { token, refreshToken, expiresIn: 604800, user: userObj };
      res.json({ success: true, ...payload, data: payload });
    } catch (_err) {
      res.status(400).json({ success: false, message: 'Could not complete sign in. Please check your details.' });
    }
  });

  app.post(['/api/auth/register', '/auth/register'], (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (!email || !email.includes('@')) {
        res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ success: false, message: 'Password must be at least 6 characters long.' });
        return;
      }
      if (usersByEmail.has(email)) {
        res.status(409).json({ success: false, message: 'An account with this email already exists. Please sign in.' });
        return;
      }
      const username = String(req.body?.username || req.body?.name || email.split('@')[0] || 'Learner').trim().slice(0, 60);
      const newId = `lorek-${crypto.randomUUID()}`;
      const newUser = makeUser({
        id: newId,
        username,
        email,
        password,
        role: 'user',
        xp: 0,
        streak: 0,
        dailyGoal: 20
      });
      registerUserRecord(newUser);
      saveState();
      const token = signToken({ id: newUser.id, email: newUser.email, role: newUser.role, typ: 'access' }, 7 * 24 * 3600);
      const refreshToken = signToken({ id: newUser.id, typ: 'refresh' }, 30 * 24 * 3600);
      const safeUser = sanitizeUser(newUser);
      const payload = { token, refreshToken, expiresIn: 604800, user: safeUser };
      res.status(201).json({
        success: true,
        message: 'Account created! You can now sign in and begin learning.',
        ...payload,
        data: payload
      });
    } catch (_err) {
      res.status(400).json({ success: false, message: 'Could not create account. Please check your details.' });
    }
  });

  app.post(['/api/auth/google', '/auth/google'], (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      res.status(400).json({ success: false, message: 'Valid Google account email is required.' });
      return;
    }
    const existing = usersByEmail.get(email);
    let userRecord = existing;
    if (!userRecord) {
      const name = String(req.body?.name || email.split('@')[0] || 'Learner').trim().slice(0, 60);
      userRecord = makeUser({
        id: `lorek-google-${crypto.randomUUID()}`,
        username: name.replace(/[^a-zA-Z0-9_ ]/g, '') || 'Learner',
        email,
        password: crypto.randomBytes(24).toString('hex'),
        role: 'user'
      });
      registerUserRecord(userRecord);
      saveState();
    }
    const token = signToken({ id: userRecord.id, email: userRecord.email, role: userRecord.role, typ: 'access' }, 7 * 24 * 3600);
    const refreshToken = signToken({ id: userRecord.id, typ: 'refresh' }, 30 * 24 * 3600);
    const payload = { token, refreshToken, expiresIn: 604800, user: sanitizeUser(userRecord) };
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

  app.post(['/api/auth/reset-password', '/auth/reset-password'], (req, res) => {
    const token = String(req.body?.token || '').trim();
    const password = String(req.body?.password || '');
    if (!token) {
      res.status(400).json({ success: false, message: 'Reset token is required.', error: 'Reset token is required.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ success: false, message: 'Password must be at least 8 characters.', error: 'Password must be at least 8 characters.' });
      return;
    }
    res.json({ success: true, message: 'Password has been reset successfully.' });
  });

  app.post(['/api/auth/verify-email', '/auth/verify-email'], (req, res) => {
    const token = String(req.body?.token || '').trim();
    if (!token) {
      res.status(400).json({ success: false, message: 'Verification token is required.', error: 'Verification token is required.' });
      return;
    }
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

  app.post(['/api/auth/refresh-token', '/auth/refresh-token'], (req, res) => {
    const rt = String(req.body?.refreshToken || req.headers['x-refresh-token'] || '').trim();
    const decoded = verifyToken(rt);
    if (!decoded || decoded.typ !== 'refresh') {
      res.status(401).json({ success: false, message: 'Invalid or expired refresh token.' });
      return;
    }
    const user = usersById.get(String(decoded.id || ''));
    if (!user) {
      res.status(401).json({ success: false, message: 'Account not found.' });
      return;
    }
    const token = signToken({ id: user.id, email: user.email, role: user.role, typ: 'access' }, 7 * 24 * 3600);
    const refreshToken = signToken({ id: user.id, typ: 'refresh' }, 30 * 24 * 3600);
    const payload = { token, refreshToken, expiresIn: 604800 };
    res.json({ success: true, ...payload, data: payload });
  });

  app.post(['/api/auth/logout', '/auth/logout'], (_req, res) => {
    res.json({ success: true });
  });

  app.get(['/api/auth/profile', '/auth/profile', '/api/user/me', '/api/user/profile'], requireAuth, (req, res) => {
    const user = getReqUser(req)!;
    const safe = sanitizeUser(user);
    res.json({ success: true, data: { user: safe, ...safe } });
  });

  app.get('/api/user/profile/:userId', (req, res) => {
    const target = usersById.get(String(req.params.userId));
    if (!target) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    const pub = { id: target.id, _id: target._id, username: target.username, name: target.name, avatar: target.avatar, xp: target.xp, streak: target.streak, activeLanguage: target.activeLanguage };
    res.json({ success: true, data: { user: pub, ...pub } });
  });

  app.put(['/api/auth/profile', '/auth/profile', '/api/user/profile'], requireAuth, (req, res) => {
    const user = getReqUser(req)!;
    const body = (req.body || {}) as Record<string, unknown>;
    if (typeof body.username === 'string' && body.username.trim()) user.username = body.username.trim().slice(0, 60);
    if (typeof body.name === 'string' && body.name.trim()) user.name = body.name.trim().slice(0, 60);
    if (typeof body.activeLanguage === 'string' && body.activeLanguage.trim()) user.activeLanguage = body.activeLanguage.trim().toUpperCase();
    if (typeof body.dailyGoal === 'number' && Number.isFinite(body.dailyGoal) && body.dailyGoal >= 5 && body.dailyGoal <= 200) {
      user.dailyGoal = Math.round(body.dailyGoal);
    }
    syncAdminUserStore(user);
    saveState();
    const safe = sanitizeUser(user);
    res.json({ success: true, data: { user: safe, ...safe } });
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
    const lessonLang = String((l as { lang?: string }).lang || (l.id.startsWith('og') ? 'OGBIA' : 'IZON')).toUpperCase();
    const cultureForLang = getCultureData(lessonLang);
    const lessonDialect = cleanDialect((l as { dialect?: string }).dialect ?? (l.vocabulary?.[0] as { dialect?: string } | undefined)?.dialect);
    const matchedProverb = cultureForLang.proverbs[idx % Math.max(1, cultureForLang.proverbs.length)] || null;
    const wordOrderTip = lessonLang.startsWith('OGB')
      ? 'Ogbia generally uses Subject · Verb · Object word order, similar to English.'
      : 'In Izon, polite requests and verbs often sit at the end of the sentence (Subject · Object · Verb).';

    const enrichedVocab = getEnrichedVocabulary(lessonLang);
    const enrichedByWord = new Map<string, (typeof enrichedVocab)[number]>();
    for (const item of enrichedVocab) {
      if (item.word) enrichedByWord.set(String(item.word).trim().toLowerCase(), item);
    }

    const mappedVocab = l.vocabulary.map((v, vIdx) => {
      const lookupKey = String(v.word || '').trim().toLowerCase();
      const matched = enrichedByWord.get(lookupKey);
      const vId = String(matched?.id || `${l.id}-v-${vIdx}`);
      const rec = audioRecordingsMap.get(vId) || (matched?.id ? audioRecordingsMap.get(String(matched.id)) : undefined);
      const vDialect = cleanDialect(rec?.dialect ?? matched?.dialect ?? (v as { dialect?: string }).dialect);
      return {
        id: vId,
        _id: vId,
        word: v.word,
        izon: v.word,
        izonWord: v.word,
        english: v.english,
        englishTranslation: v.english,
        pronunciation: v.howItSounds,
        howItSounds: v.howItSounds,
        tip: v.soundTip,
        soundTip: v.soundTip,
        dialect: vDialect,
        audioUrl: rec?.url || matched?.audioUrl || null,
        audioAvailable: Boolean(rec?.url || matched?.audioUrl)
      };
    });

    const mappedExercises = l.exercises.map((ex, eIdx) => {
      const exWordRaw = String((ex as { word?: string }).word || ex.correctAnswer || '').trim();
      const vocabHit = mappedVocab.find(
        (v) =>
          v.word.toLowerCase() === exWordRaw.toLowerCase() ||
          String(ex.prompt || '').toLowerCase().includes(v.word.toLowerCase())
      ) || mappedVocab[eIdx % Math.max(1, mappedVocab.length)];
      const exDialect = cleanDialect((ex as { dialect?: string }).dialect ?? vocabHit?.dialect ?? lessonDialect);
      const mappedType: string = ex.type === 'sentence-builder' ? 'reorder' : ex.type;
      const phraseRec = exWordRaw
        ? audioRecordingsMap.get(`phrase:${lessonLang}:${exWordRaw.toLowerCase()}`)
        : undefined;
      const idRec = (ex as { wordId?: string }).wordId ? audioRecordingsMap.get(String((ex as { wordId?: string }).wordId)) : undefined;
      // Only approved clips exist in audioRecordingsMap; pending/rejected NEVER appear here.
      const resolvedAudioRec = mappedType === 'listening'
        ? (phraseRec || idRec || (vocabHit?.audioUrl ? { url: vocabHit.audioUrl, dialect: vocabHit.dialect } : undefined))
        : (vocabHit?.audioUrl ? { url: vocabHit.audioUrl, dialect: vocabHit.dialect } : undefined);
      const exAudio = resolvedAudioRec?.url || null;
      const resolvedDialect = cleanDialect(resolvedAudioRec?.dialect ?? exDialect);
      const correctStr = ex.correctAnswer || (ex.wordTiles ? ex.wordTiles.join(' ') : `Practice ${eIdx + 1}`);
      const tiles = ex.wordTiles && ex.wordTiles.length > 0
        ? ex.wordTiles
        : (mappedType === 'reorder' || mappedType === 'word-bank'
            ? correctStr.split(/\s+/).filter(Boolean)
            : undefined);

      let options = ex.options
        ? ex.options.map((o) => ({ ...o, izon: o.text, english: o.text }))
        : undefined;
      if (mappedType === 'dialogue' && (!options || options.length < 2)) {
        const distractors = mappedVocab
          .filter((v) => v.word.toLowerCase() !== correctStr.toLowerCase())
          .slice(0, 2)
          .map((v, di) => ({ id: `${ex.id}-d${di}`, text: v.word, izon: v.word, english: v.word, isCorrect: false }));
        options = [
          { id: `${ex.id}-ok`, text: correctStr, izon: correctStr, english: correctStr, isCorrect: true },
          ...distractors
        ];
      }

      return {
        ...ex,
        type: mappedType,
        originalType: ex.type,
        dialect: resolvedDialect,
        wordId: vocabHit?.id || ex.id,
        word: (ex as { word?: string }).word || vocabHit?.word || correctStr,
        howItSounds: (ex as { howItSounds?: string }).howItSounds || vocabHit?.howItSounds || '',
        soundTip: vocabHit?.soundTip || '',
        audioUrl: exAudio,
        audioAvailable: Boolean(exAudio),
        question: { english: ex.prompt, izon: ex.prompt },
        wordTiles: tiles,
        wordBank: tiles,
        correctOrder: ex.correctAnswer ? ex.correctAnswer.split(/\s+/).filter(Boolean) : tiles,
        options,
        correctAnswer: correctStr,
        culturalNote: l.culturalNotes?.[0] || null,
        wordOrderTip
      };
    });

    return {
      _id: l.id,
      id: l.id,
      lang: lessonLang,
      dialect: lessonDialect,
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
      proverb: matchedProverb,
      wordOrderTip,
      pronunciationRules: PRONUNCIATION_RULES,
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
        wordOrderTip,
        proverb: matchedProverb,
        examples: l.examples.map((ex) => ({
          ...ex,
          izon: ex.native,
          dialect: cleanDialect((ex as { dialect?: string }).dialect ?? lessonDialect)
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

    const reqUser = getAuthUser(req);
    const isReviewer = Boolean(reqUser && REVIEWER_ROLES.has(reqUser.role));

    let all: Array<Record<string, unknown>> = [
      ...customLessons
        .filter((cl) => cl.lang === lang && (isReviewer || cl.status === 'published' || publishedLessonIds.has(cl.id)))
        .map((cl) => ({ ...cl })),
      ...units.flatMap((u) => u.lessons).map(mapExpoLesson)
    ];
    if (status === 'draft') {
      if (!isReviewer) {
        res.status(403).json({ success: false, message: 'Reviewer permission required to view draft lessons.' });
        return;
      }
      all = customLessons.filter((cl) => cl.status === 'draft' && !publishedLessonIds.has(cl.id));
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

  app.post('/api/lessons', requireReviewer, (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const id = `lesson-custom-${Date.now()}`;
    const lang = String(body.language || body.lang || getRequestedLang(req)).toUpperCase();
    const created = {
      ...body,
      id,
      _id: id,
      lang,
      status: body.isPublished === false ? 'draft' : String(body.status || 'draft'),
      createdAt: new Date().toISOString()
    };
    customLessons.unshift(created);
    if (created.status === 'published') publishedLessonIds.add(id);
    res.status(201).json({ success: true, message: 'Lesson created', data: created });
  });

  app.put('/api/lessons/:id', requireReviewer, (req, res) => {
    const id = String(req.params.id);
    const idx = customLessons.findIndex((l) => l.id === id || l._id === id);
    if (idx >= 0) {
      customLessons[idx] = { ...customLessons[idx], ...(req.body || {}), id: customLessons[idx].id, _id: customLessons[idx]._id };
      res.json({ success: true, message: 'Lesson updated', data: customLessons[idx] });
      return;
    }
    res.status(404).json({ success: false, message: 'Lesson not found' });
  });

  app.delete('/api/lessons/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id);
    const idx = customLessons.findIndex((l) => l.id === id || l._id === id);
    if (idx >= 0) {
      customLessons.splice(idx, 1);
      publishedLessonIds.delete(id);
      res.json({ success: true, message: 'Lesson deleted' });
      return;
    }
    res.status(404).json({ success: false, message: 'Lesson not found' });
  });

  app.post('/api/lessons/:id/publish', requireReviewer, (req, res) => {
    const id = String(req.params.id);
    publishedLessonIds.add(id);
    const found = customLessons.find((l) => l.id === id || l._id === id);
    if (found) found.status = 'published';
    res.json({ success: true, message: 'Lesson published', data: found || { id, status: 'published' } });
  });

  app.get('/api/lessons/stats/overview', (req, res) => {
    const user = getAuthUser(req);
    const total =
      getCurriculum('IZON').flatMap((u) => u.lessons).length +
      getCurriculum('OGBIA').flatMap((u) => u.lessons).length +
      customLessons.filter((l) => l.status === 'published' || publishedLessonIds.has(l.id)).length;
    res.json({ success: true, data: { total, completed: user ? user.completedLessons.length : completedLessonsSet.size } });
  });

  app.get('/api/lessons/:id/progress', (req, res) => {
    const user = getAuthUser(req);
    const lessonId = String(req.params.id);
    const done = user ? user.completedLessons.includes(lessonId) : completedLessonsSet.has(lessonId);
    res.json({ success: true, data: { lessonId, completed: done, progress: done ? 100 : 0 } });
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

  app.post(['/api/lessons/:id/complete', '/api/progress/lesson/:id'], requireAuth, (req, res) => {
    const user = getReqUser(req)!;
    const lessonId = String(req.params.id);
    const alreadyCompleted = user.completedLessons.includes(lessonId);
    const xpEarned = alreadyCompleted ? 0 : 25;
    if (!alreadyCompleted) {
      user.completedLessons.push(lessonId);
    }
    completedLessonsSet.add(lessonId);
    if (xpEarned > 0) {
      user.xp = (user.xp || 0) + xpEarned;
      user.points = (user.points || 0) + xpEarned;
    }
    const today = todayIso();
    if (user.dailyProgressDate !== today) {
      user.dailyProgressDate = today;
      user.dailyProgress = 0;
    }
    if (xpEarned > 0) {
      user.dailyProgress = (user.dailyProgress || 0) + xpEarned;
    }
    if (user.lastActiveDate !== today) {
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      user.streak = user.lastActiveDate === yesterday ? (user.streak || 0) + 1 : Math.max(1, user.streak || 1);
      user.longestStreak = Math.max(user.longestStreak || 0, user.streak);
      user.lastActiveDate = today;
    }
    syncAdminUserStore(user);
    saveState();
    res.json({
      success: true,
      data: {
        lessonId,
        completed: true,
        alreadyCompleted,
        xpEarned,
        totalXp: user.xp,
        streak: user.streak,
        dailyGoal: user.dailyGoal,
        dailyProgress: user.dailyProgress,
        rewards: { pointsEarned: xpEarned, experienceEarned: xpEarned },
        statistics: { score: Number(req.body?.score ?? 100), timeSpent: Number(req.body?.timeSpent ?? 60) },
        feedback: [
          alreadyCompleted
            ? 'Review complete! XP is awarded once per lesson.'
            : 'Great progress building your vocabulary!'
        ],
        nextLesson: null
      }
    });
  });

  // Vocabulary
  app.get(['/api/vocabulary', '/api/public/vocabulary', '/api/vocabulary/search', '/api/public/vocabulary/search'], (req, res) => {
    const lang = getRequestedLang(req);
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const items = getEnrichedVocabulary(lang, category, q);
    const expoItems = items.map((item) => ({
      ...item,
      _id: item.id,
      izonWord: item.word,
      englishTranslation: item.english,
      pronunciation: item.howItSounds,
      dialect: item.dialect,
      audioUrl: item.audioUrl,
      audioAvailable: item.audioAvailable,
      difficulty: 'beginner',
      isFavorite: favoriteVocabSet.has(item.id)
    }));
    res.json({ success: true, lang, total: items.length, items, data: expoItems });
  });

  app.get(['/api/vocabulary/stats', '/api/vocabulary/stats/overview'], (req, res) => {
    const lang = getRequestedLang(req);
    const items = getEnrichedVocabulary(lang, 'all', '');
    const withAudio = items.filter((i) => i.audioAvailable).length;
    res.json({
      success: true,
      data: { total: items.length, withAudio, missingAudio: items.length - withAudio, mastered: completedLessonsSet.size * 4, learning: 12 }
    });
  });

  app.get(['/api/vocabulary/daily-mix/personalized', '/api/vocabulary/word-of-day/featured', '/api/public/word-of-day'], (req, res) => {
    const lang = getRequestedLang(req);
    const items = getEnrichedVocabulary(lang, 'all', '').slice(0, 10);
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
    const items = getEnrichedVocabulary(lang, 'all', '').slice(0, 12);
    res.json({
      success: true,
      data: items.map((item) => ({ ...item, _id: item.id, izonWord: item.word, englishTranslation: item.english, pronunciation: item.howItSounds }))
    });
  });

  // Community vocabulary additions go into moderation queue — NOT directly live
  app.post('/api/vocabulary/add', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const word = String(body.word || body.izonWord || body.phrase || '').trim();
    const english = String(body.english || body.englishTranslation || body.meaning || '').trim();
    if (!word || !english) {
      res.status(400).json({ success: false, message: 'Please provide both the native word and English meaning.' });
      return;
    }
    const lang = String(body.languageCode || body.lang || getRequestedLang(req)).trim().toUpperCase();
    const id = `mod-vocab-${crypto.randomUUID()}`;
    const reqUser = getAuthUser(req);
    const entry: ModerationItem = {
      _id: id,
      id,
      kind: 'vocabulary',
      status: 'pending',
      visibility: 'private',
      languageCode: lang,
      dialect: cleanDialect(body.dialect),
      word,
      english,
      howItSounds: String(body.howItSounds || body.pronunciation || '').trim(),
      contextNote: String(body.contextNote || body.example || 'Submitted for Content Studio review').trim(),
      permissionToPublish: body.permissionToPublish === true || body.permissionToPublish === 'true',
      contributorId: reqUser?.id,
      contributorName: String(reqUser?.username || body.contributorName || 'Community Contributor').trim(),
      createdAt: new Date().toISOString()
    };
    moderationQueue.unshift(entry);
    saveState();
    res.status(201).json({
      success: true,
      queued: true,
      status: 'pending',
      message: 'Submitted to Content Studio for moderation before going live.',
      data: sanitizeModerationForContributor(entry)
    });
  });

  app.post(['/api/vocabulary/mastery/update', '/api/vocabulary/mastery/batch-update', '/api/vocabulary/bulk', '/api/vocabulary/:id/report'], (_req, res) => {
    res.json({ success: true, message: 'Updated' });
  });

  // Audio Coverage (top 200 core Izon items), Audio Requests, and Speaker Upload -> Moderation
  app.get('/api/audio/coverage', (req, res) => {
    const lang = getRequestedLang(req).startsWith('OGB') ? 'OGBIA' : 'IZON';
    const items = buildPriorityAudioItems(lang);
    const recorded = items.filter((i) => i.audioAvailable).length;
    const missing = items.length - recorded;
    const coveragePercent = items.length > 0 ? Math.round((recorded / items.length) * 100) : 0;
    const izonTotal = buildPriorityAudioItems('IZON');
    const ogbiaTotal = buildPriorityAudioItems('OGBIA');
    res.json({
      success: true,
      data: {
        lang,
        total: items.length,
        recorded,
        missing,
        coveragePercent,
        summary: {
          IZON: {
            total: izonTotal.length,
            recorded: izonTotal.filter((i) => i.audioAvailable).length,
            missing: izonTotal.filter((i) => !i.audioAvailable).length
          },
          OGBIA: {
            total: ogbiaTotal.length,
            recorded: ogbiaTotal.filter((i) => i.audioAvailable).length,
            missing: ogbiaTotal.filter((i) => !i.audioAvailable).length
          }
        },
        items
      }
    });
  });

  app.post('/api/audio/request', (req, res) => {
    const wordId = String(req.body?.wordId || '').trim();
    const word = String(req.body?.word || '').trim();
    const lang = String(req.body?.lang || getRequestedLang(req)).toUpperCase();
    if (!wordId && !word) {
      res.status(400).json({ success: false, message: 'Missing wordId or word for audio request.' });
      return;
    }
    const key = wordId || `req-${word.toLowerCase()}`;
    const existing = audioRequestsMap.get(key);
    const record = {
      wordId: key,
      word: word || existing?.word || key,
      lang,
      count: (existing?.count || 0) + 1,
      lastRequestedAt: new Date().toISOString()
    };
    audioRequestsMap.set(key, record);
    res.json({ success: true, message: 'Audio request logged for native speakers.', data: record });
  });

  const ALLOWED_AUDIO_MIME: Record<string, string> = {
    'audio/webm': 'webm',
    'audio/mp4': 'm4a',
    'audio/m4a': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/ogg': 'ogg',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/aac': 'aac'
  };

  app.post('/api/upload/audio', requireAuth, (req, res) => {
    const user = getReqUser(req)!;
    const body = (req.body || {}) as Record<string, unknown>;
    const word = String(body.word || body.phrase || '').trim();
    const english = String(body.english || body.englishMeaning || '').trim();
    const wordId = String(body.wordId || '').trim() || undefined;
    const languageCode = String(body.languageCode || body.lang || '').trim().toUpperCase();
    const dialect = cleanDialect(body.dialect);
    const permissionToPublish = body.permissionToPublish === true || body.permissionToPublish === 'true';
    const rawDataUrl = String(body.audioDataUrl || body.audioUrl || '').trim();

    if (!languageCode) {
      res.status(400).json({ success: false, message: 'Language is required.' });
      return;
    }
    if (!dialect) {
      res.status(400).json({ success: false, message: 'Dialect/clan is required. We never guess a dialect.' });
      return;
    }
    if (!word) {
      res.status(400).json({ success: false, message: 'Phrase in the language is required.' });
      return;
    }
    if (!english) {
      res.status(400).json({ success: false, message: 'English meaning is required.' });
      return;
    }
    if (!permissionToPublish) {
      res.status(400).json({ success: false, message: 'Explicit permission to publish is required before submitting audio.' });
      return;
    }
    const match = rawDataUrl.match(/^data:(audio\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) {
      res.status(400).json({ success: false, message: 'A real audio recording (base64 data:audio/... URL) is required.' });
      return;
    }
    const mimeType = match[1].toLowerCase();
    const ext = ALLOWED_AUDIO_MIME[mimeType];
    if (!ext) {
      res.status(400).json({ success: false, message: `Unsupported audio format: ${mimeType}` });
      return;
    }
    const audioBuffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    if (audioBuffer.length < 16 || audioBuffer.length > 5 * 1024 * 1024) {
      res.status(400).json({ success: false, message: 'Audio clip must be between 16 bytes and 5MB.' });
      return;
    }

    const id = `mod-audio-${crypto.randomUUID()}`;
    const privateFileName = `${id}.${ext}`;
    const filePath = resolvePrivateAudioPath(privateFileName);
    if (!filePath) {
      res.status(500).json({ success: false, message: 'Could not allocate private storage path.' });
      return;
    }
    fs.writeFileSync(filePath, audioBuffer, { mode: 0o600 });

    const entry: ModerationItem = {
      _id: id,
      id,
      kind: 'audio',
      status: 'pending',
      visibility: 'private',
      languageCode,
      dialect,
      wordId,
      word,
      english,
      howItSounds: String(body.howItSounds || '').trim(),
      contextNote: String(body.note || body.contextNote || 'Native speaker audio recording pending private reviewer approval.').trim(),
      permissionToPublish: true,
      privateFileName,
      mimeType,
      contributorId: user.id,
      contributorName: String(user.username || 'Native Speaker').trim(),
      createdAt: new Date().toISOString()
    };
    moderationQueue.unshift(entry);
    saveState();
    res.status(201).json({
      success: true,
      queued: true,
      status: 'pending',
      visibility: 'private',
      message: 'Recording saved privately and submitted to Content Studio for reviewer approval.',
      data: sanitizeModerationForContributor(entry)
    });
  });

  // Private reviewer-only audio stream (pending, rejected, or approved)
  app.get('/api/admin/audio/:id/stream', requireReviewer, (req, res) => {
    const id = String(req.params.id || '');
    const item = moderationQueue.find((m) => (m.id === id || m._id === id) && m.kind === 'audio');
    if (!item || !item.privateFileName) {
      res.status(404).json({ success: false, message: 'Private recording not found.' });
      return;
    }
    const filePath = resolvePrivateAudioPath(item.privateFileName);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ success: false, message: 'Recording file not available.' });
      return;
    }
    res.setHeader('Content-Type', item.mimeType || 'audio/webm');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    fs.createReadStream(filePath).pipe(res);
  });

  // Learner-facing stream: ONLY serves approved, published clips with explicit speaker permission
  app.get('/api/audio/approved/:id/stream', (req, res) => {
    const id = String(req.params.id || '');
    const item = moderationQueue.find(
      (m) =>
        (m.id === id || m._id === id) &&
        m.kind === 'audio' &&
        m.status === 'approved' &&
        m.publishedToLive === true &&
        m.permissionToPublish === true
    );
    if (!item || !item.privateFileName) {
      res.status(404).json({ success: false, message: 'Approved audio clip not found.' });
      return;
    }
    const filePath = resolvePrivateAudioPath(item.privateFileName);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ success: false, message: 'Audio file not available.' });
      return;
    }
    res.setHeader('Content-Type', item.mimeType || 'audio/webm');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    fs.createReadStream(filePath).pipe(res);
  });

  app.get(['/api/vocabulary/category/:category', '/api/public/vocabulary/category/:category'], (req, res) => {
    const lang = getRequestedLang(req);
    const items = getEnrichedVocabulary(lang, String(req.params.category || 'all'), '');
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
    const all = [...getEnrichedVocabulary(lang, 'all', ''), ...getEnrichedVocabulary(lang === 'IZON' ? 'OGBIA' : 'IZON', 'all', '')];
    const found = all.find((w) => w.id === req.params.id) || getEnrichedVocabulary(lang, 'all', '')[0];
    if (!found) {
      res.status(404).json({ success: false, message: 'Word not found' });
      return;
    }
    res.json({
      success: true,
      data: { ...found, _id: found.id, izonWord: found.word, englishTranslation: found.english, pronunciation: found.howItSounds, isFavorite: favoriteVocabSet.has(found.id) }
    });
  });

  app.put('/api/vocabulary/:id', requireReviewer, (req, res) => {
    const id = String(req.params.id);
    const patch = (req.body || {}) as Record<string, unknown>;
    const existingLive = approvedLiveVocab.find((v) => v.id === id);
    if (existingLive) {
      if (typeof patch.word === 'string' || typeof patch.izonWord === 'string') existingLive.word = String(patch.word || patch.izonWord);
      if (typeof patch.english === 'string' || typeof patch.englishTranslation === 'string') existingLive.english = String(patch.english || patch.englishTranslation);
      if (typeof patch.howItSounds === 'string' || typeof patch.pronunciation === 'string') existingLive.howItSounds = String(patch.howItSounds || patch.pronunciation);
      if ('dialect' in patch) existingLive.dialect = cleanDialect(patch.dialect);
      res.json({ success: true, message: 'Vocabulary updated', data: existingLive });
      return;
    }
    const prev = vocabEditsMap.get(id) || {};
    const merged: Record<string, unknown> = { ...prev, ...patch };
    if ('dialect' in patch) merged.dialect = cleanDialect(patch.dialect);
    if (typeof patch.izonWord === 'string') merged.word = patch.izonWord;
    if (typeof patch.englishTranslation === 'string') merged.english = patch.englishTranslation;
    vocabEditsMap.set(id, merged);
    res.json({ success: true, message: 'Vocabulary updated', data: { id, ...merged } });
  });

  app.delete('/api/vocabulary/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id);
    const liveIdx = approvedLiveVocab.findIndex((v) => v.id === id);
    if (liveIdx >= 0) approvedLiveVocab.splice(liveIdx, 1);
    else deletedVocabIds.add(id);
    vocabEditsMap.delete(id);
    res.json({ success: true, message: 'Vocabulary entry deleted' });
  });

  app.post('/api/vocabulary/:id/verify', requireReviewer, (req, res) => {
    const id = String(req.params.id);
    verifiedVocabIds.add(id);
    res.json({ success: true, message: 'Vocabulary entry verified', data: { id, verified: true } });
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
  app.get(['/api/progress', '/api/progress/stats', '/api/progress/stats/detailed'], (req, res) => {
    const user = getAuthUser(req) || demoUser;
    const completedList = user.completedLessons || [];
    const today = todayIso();
    const dailyProg = user.dailyProgressDate === today ? (user.dailyProgress || 0) : 0;
    const badgesList = [
      { _id: 'b1', name: 'First Greeting', title: 'First Greeting', description: 'Learned your first greeting', icon: '🌿', tier: 'gold', unlocked: true, progress: 100 },
      { _id: 'b2', name: 'River Explorer', title: 'River Explorer', description: 'Started a regional language track', icon: '🛶', tier: 'silver', unlocked: true, progress: 100 },
      { _id: 'b3', name: 'Proverb Keeper', title: 'Proverb Keeper', description: 'Complete your first lesson', icon: '📜', tier: 'bronze', unlocked: completedList.length > 0, progress: completedList.length > 0 ? 100 : 25 }
    ];
    res.json({
      success: true,
      data: {
        progress: {
          currentStreak: user.streak || 0,
          longestStreak: user.longestStreak || user.streak || 0,
          totalPoints: user.xp || 0,
          dailyProgress: dailyProg,
          dailyGoal: user.dailyGoal || 20,
          completedLessons: completedList,
          lessonProgress: completedList.map((lid) => ({ lessonId: lid, lessonTitle: lid, score: 100, attempts: 1, timeSpent: 120 })),
          achievements: {
            allBadges: badgesList
          }
        },
        statistics: {
          averageScore: completedList.length > 0 ? 100 : 0,
          lessonsCompleted: completedList.length,
          wordsLearned: completedList.length * 5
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
    const seeded = contributions.map((c) => ({
      _id: c.id,
      id: c.id,
      user: { username: c.contributorName },
      author: { username: c.contributorName },
      title: `${c.phrase} (${c.languageCode})`,
      content: `${c.phrase} — ${c.englishMeaning}`,
      likesCount: 4,
      replies: [] as CommunityReply[],
      createdAt: c.createdAt
    }));
    res.json({
      success: true,
      data: [...communityPosts, ...seeded]
    });
  });

  app.get(['/api/community/friends', '/api/community/friends/requests', '/api/community/friends/requests/sent'], (_req, res) => {
    res.json({ success: true, data: [] });
  });

  app.post(['/api/community/friends/request/:id', '/api/community/friends/accept/:id'], (_req, res) => {
    res.json({ success: true, message: 'Friend request updated' });
  });

  const createCommunityPostHandler = (req: express.Request, res: express.Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const id = `post-${Date.now()}`;
    const post: CommunityPost = {
      _id: id,
      id,
      title: String(body.title || body.subject || 'Community Discussion').trim(),
      content: String(body.content || body.message || body.body || '').trim(),
      user: { username: demoUser.username },
      author: { username: demoUser.username },
      likesCount: 0,
      replies: [],
      createdAt: new Date().toISOString()
    };
    if (!post.content) {
      res.status(400).json({ success: false, message: 'Post content is required.' });
      return;
    }
    communityPosts.unshift(post);
    res.status(201).json({ success: true, data: post });
  };

  app.post('/api/community/posts', createCommunityPostHandler);
  app.post('/api/community/discussions', createCommunityPostHandler);

  app.post('/api/community/posts/:id/like', (req, res) => {
    const post = communityPosts.find((p) => p.id === req.params.id || p._id === req.params.id);
    if (post) post.likesCount += 1;
    res.json({ success: true, message: 'Liked', likesCount: post?.likesCount ?? 1 });
  });

  app.post(['/api/community/posts/:id/comments', '/api/community/discussions/:id/reply'], (req, res) => {
    const content = String(req.body?.content || req.body?.text || req.body?.comment || '').trim();
    if (!content) {
      res.status(400).json({ success: false, message: 'Reply content is required.' });
      return;
    }
    const reply: CommunityReply = {
      _id: `rep-${Date.now()}`,
      id: `rep-${Date.now()}`,
      content,
      author: { username: demoUser.username },
      likesCount: 0,
      createdAt: new Date().toISOString()
    };
    const post = communityPosts.find((p) => p.id === req.params.id || p._id === req.params.id);
    if (post) post.replies.push(reply);
    res.status(201).json({ success: true, message: 'Reply posted', data: reply });
  });

  app.post('/api/community/discussions/:discussionId/replies/:replyId/like', (req, res) => {
    const post = communityPosts.find((p) => p.id === req.params.discussionId || p._id === req.params.discussionId);
    const reply = post?.replies.find((r) => r.id === req.params.replyId || r._id === req.params.replyId);
    if (reply) reply.likesCount += 1;
    res.json({ success: true, message: 'Reply liked', likesCount: reply?.likesCount ?? 1 });
  });

  app.post('/api/community/discussions/:id/pin', (req, res) => {
    const post = communityPosts.find((p) => p.id === req.params.id || p._id === req.params.id);
    if (post) post.pinned = !post.pinned;
    res.json({ success: true, message: 'Pin state updated', pinned: post?.pinned ?? true });
  });

  app.post('/api/community/discussions/:id/report', (req, res) => {
    const post = communityPosts.find((p) => p.id === req.params.id || p._id === req.params.id);
    if (post) post.reported = true;
    res.json({ success: true, message: 'Report submitted for review.' });
  });

  app.delete(['/api/community/posts/:id'], (req, res) => {
    const idx = communityPosts.findIndex((p) => p.id === req.params.id || p._id === req.params.id);
    if (idx >= 0) communityPosts.splice(idx, 1);
    res.json({ success: true, message: 'Post removed' });
  });

  app.get('/api/community/posts/:id/comments', (req, res) => {
    const post = communityPosts.find((p) => p.id === req.params.id || p._id === req.params.id);
    res.json({ success: true, data: post?.replies || [] });
  });

  app.get('/api/community/contributions/me', requireAuth, (req, res) => {
    const user = getReqUser(req)!;
    res.json({
      success: true,
      data: moderationQueue
        .filter((m) => m.contributorId === user.id || m.contributorName === user.username)
        .map(sanitizeModerationForContributor)
    });
  });

  app.get('/api/community/contributions/pending', requireReviewer, (_req, res) => {
    res.json({
      success: true,
      data: moderationQueue.filter((m) => m.status === 'pending').map(sanitizeModerationForReviewer)
    });
  });

  const handleModeration: express.RequestHandler = (req, res) => {
    const reviewer = getReqUser(req);
    const id = String(req.params.id || '');
    const body = (req.body || {}) as { action?: string; status?: string; dialect?: string; publishToLive?: boolean; reason?: string };
    const rawAction = String(body.action || body.status || '').toLowerCase();
    if (!['approve', 'approved', 'reject', 'rejected'].includes(rawAction)) {
      res.status(400).json({ success: false, message: 'Action must be "approve" or "reject".' });
      return;
    }
    const item = moderationQueue.find((m) => m.id === id || m._id === id);
    if (!item) {
      res.status(404).json({ success: false, message: 'Moderation item not found.' });
      return;
    }
    const taggedDialect = cleanDialect(body.dialect) ?? item.dialect;
    item.reviewedAt = new Date().toISOString();
    item.reviewedBy = reviewer?.id || 'reviewer';

    if (rawAction === 'reject' || rawAction === 'rejected') {
      item.status = 'rejected';
      item.visibility = 'private';
      item.publishedToLive = false;
      item.rejectionReason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : undefined;
      if (taggedDialect) item.dialect = taggedDialect;
      // Guarantee rejected clip is removed from any live lookup key
      for (const [k, rec] of Array.from(audioRecordingsMap.entries())) {
        if (rec.clipId === item.id) audioRecordingsMap.delete(k);
      }
      saveState();
      res.json({ success: true, message: 'Item rejected and kept private.', data: sanitizeModerationForReviewer(item) });
      return;
    }

    if (item.kind === 'audio' && item.permissionToPublish !== true) {
      res.status(400).json({ success: false, message: 'Cannot approve audio without explicit speaker permission to publish.' });
      return;
    }
    if (item.kind === 'audio' && !taggedDialect) {
      res.status(400).json({ success: false, message: 'Dialect must be confirmed before approving audio. We never guess a dialect.' });
      return;
    }

    item.dialect = taggedDialect;
    item.status = 'approved';
    const shouldPublish = body.publishToLive !== false;
    if (shouldPublish) {
      item.publishedToLive = true;
      item.visibility = 'public';
      if (item.kind === 'audio' && item.privateFileName) {
        const publicStreamUrl = `/api/audio/approved/${item.id}/stream`;
        const targetId = item.wordId || (() => {
          const hit = getVocabulary(item.languageCode, 'all', '').find(
            (v) => v.word.toLowerCase() === item.word.toLowerCase()
          );
          return hit?.id || `live-aud-${item.id}`;
        })();
        const record: ApprovedAudioRecord = {
          clipId: item.id,
          url: publicStreamUrl,
          word: item.word,
          wordId: targetId,
          languageCode: item.languageCode,
          dialect: taggedDialect,
          uploadedBy: item.contributorName,
          approvedAt: item.reviewedAt
        };
        audioRecordingsMap.set(targetId, record);
        // Also index by exact normalized language + phrase so lessons (e.g. izon-u1-l1 Seridou) bind cleanly
        audioRecordingsMap.set(`phrase:${item.languageCode.toUpperCase()}:${item.word.trim().toLowerCase()}`, record);
      }
      if (item.kind === 'vocabulary' || item.kind === 'phrase') {
        const normLang = item.languageCode.toUpperCase();
        const liveId = `live-${item.id}`;
        if (!approvedLiveVocab.some((v) => v.id === liveId)) {
          approvedLiveVocab.unshift({
            id: liveId,
            word: item.word,
            english: item.english,
            howItSounds: item.howItSounds,
            category: 'community',
            dialect: taggedDialect,
            example: item.word,
            exampleEnglish: item.english,
            lang: normLang
          });
        }
      }
    }
    saveState();
    res.json({
      success: true,
      message: shouldPublish ? 'Approved and published to live content.' : 'Approved (not yet published).',
      data: sanitizeModerationForReviewer(item)
    });
  };

  app.post(['/api/community/contributions/:id/review'], requireReviewer, handleModeration);

  app.get('/api/community/discussions/:id', (req, res) => {
    const post = communityPosts.find((p) => p.id === req.params.id || p._id === req.params.id);
    if (post) {
      res.json({ success: true, data: post });
      return;
    }
    const { contributions } = getCultureData('ALL');
    const cHit = contributions.find((c) => c.id === req.params.id);
    if (cHit) {
      res.json({
        success: true,
        data: {
          _id: cHit.id,
          id: cHit.id,
          title: `${cHit.phrase} (${cHit.languageCode})`,
          content: `${cHit.phrase} — ${cHit.englishMeaning}`,
          author: { username: cHit.contributorName },
          likesCount: 4,
          replies: [],
          createdAt: cHit.createdAt
        }
      });
      return;
    }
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
    const langCode = lang.startsWith('OGB') ? 'OGBIA' : 'IZON';
    const langLabel = langCode === 'OGBIA' ? 'Ogbia' : 'Izon';
    const vocabItems = getEnrichedVocabulary(langCode, 'all', '').slice(0, 160);
    const { proverbs, stories } = getCultureData(langCode);
    const wordOrderNote =
      langCode === 'OGBIA'
        ? 'Ogbia typically uses Subject · Verb · Object word order, much like English (e.g. "I drink water").'
        : 'Izon often places verbs and polite markers at the end of the phrase (Subject · Object · Verb).';
    const esc = (s: unknown) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Lorek Offline Phrasebook — ${esc(langLabel)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; max-width: 860px; margin: 2rem auto; padding: 0 1rem 3rem; color: #112219; background: #f7f9f7; line-height: 1.5; }
  h1 { color: #1a4c2e; margin-bottom: 0.25rem; }
  h2 { color: #1a4c2e; border-bottom: 2px solid #dce5df; padding-bottom: 0.3rem; margin-top: 1.75rem; }
  .meta { color: #4b5563; font-size: 0.92rem; margin-bottom: 1.25rem; }
  .card { background: #fff; border: 1px solid #dce5df; border-radius: 12px; padding: 14px 16px; margin-bottom: 10px; }
  .top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .word { font-size: 1.12rem; font-weight: 700; color: #112219; }
  .dialect { background: #e6f4ea; color: #1a4c2e; font-size: 0.78rem; font-weight: 600; padding: 2px 8px; border-radius: 99px; }
  .sound { color: #b45309; font-size: 0.9rem; margin-top: 2px; }
  .note { color: #374151; font-size: 0.88rem; margin-top: 4px; }
  .tip { background: #fffbeb; border: 1px solid #fcd34d; border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; }
  @media print { body { background: #fff; } .card { break-inside: avoid; } }
</style>
</head>
<body>
  <h1>Lorek Offline Phrasebook — ${esc(langLabel)}</h1>
  <p class="meta">Offline-ready Niger Delta heritage guide. Save this file, print it, or share it via WhatsApp — no internet required.</p>

  <h2>Plain-English Pronunciation Guide (gb, kp, Vowels &amp; Tones)</h2>
  <div class="tip"><strong>Vowel Tones:</strong> ${esc(langLabel)} is tonal. Speak unmarked syllables softly and steadily; lift gently on accented syllables (´). Pronounce <strong>gb</strong> and <strong>kp</strong> as one unified beat, never two separate letters.</div>
  ${PRONUNCIATION_RULES.map(
    (r) =>
      `<div class="card"><div class="top"><span class="word">${esc(r.symbol)} — ${esc(r.name)}</span></div><div class="sound">${esc(r.soundsLike)}</div><div class="note">${esc(r.mouthTip)} Example: <strong>${esc(r.exampleWord)}</strong> (${esc(r.exampleSoundsLike)}) — ${esc(r.exampleMeaning)}</div></div>`
  ).join('\n')}

  <h2>Word Order &amp; Cultural Notes</h2>
  <div class="tip"><strong>Word Order Tip:</strong> ${esc(wordOrderNote)}</div>
  ${stories
    .map(
      (s) =>
        `<div class="card"><div class="word">${esc(s.title)}</div><div class="note"><strong>${esc(s.summary)}</strong> ${esc(s.details)}</div></div>`
    )
    .join('\n')}

  <h2>Proverbs &amp; Wisdom</h2>
  ${proverbs
    .map((p) => {
      const pDialect = cleanDialect((p as { dialect?: string }).dialect);
      return `<div class="card"><div class="top"><span class="word">“${esc(p.native)}”</span>${pDialect ? `<span class="dialect">${esc(pDialect)}</span>` : ''}</div><div class="sound">Say: ${esc(p.howItSounds)}</div><div class="note"><strong>Meaning:</strong> ${esc(p.meaning)}${p.whenToUse ? ` · <em>When to use:</em> ${esc(p.whenToUse)}` : ''}</div></div>`;
    })
    .join('\n')}

  <h2>Core Words &amp; Everyday Phrases (${vocabItems.length})</h2>
  ${vocabItems
    .map(
      (v) =>
        `<div class="card"><div class="top"><span class="word">${esc(v.word)} — ${esc(v.english)}</span>${v.dialect ? `<span class="dialect">${esc(v.dialect)}</span>` : ''}</div><div class="sound">Say: ${esc(v.howItSounds)}</div>${v.soundTip ? `<div class="note">Tip: ${esc(v.soundTip)}</div>` : ''}${v.example ? `<div class="note"><em>Example:</em> ${esc(v.example)} — ${esc(v.exampleEnglish || '')}</div>` : ''}</div>`
    )
    .join('\n')}
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="lorek-${langLabel.toLowerCase()}-phrasebook.html"`);
    res.send(html);
  });

  const handleTranslateRequest = (req: express.Request, res: express.Response) => {
    const src = req.method === 'GET' ? req.query : req.body || {};
    const text =
      typeof src.text === 'string'
        ? src.text
        : typeof src.sourceText === 'string'
          ? src.sourceText
          : typeof src.q === 'string'
            ? src.q
            : '';
    const from = String(src.from || src.sourceLang || 'EN');
    const to = String(src.to || src.targetLang || getRequestedLang(req));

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
  };

  app.post(['/api/translate', '/api/translator/translate'], handleTranslateRequest);
  app.get(['/api/translate', '/api/translator/translate'], handleTranslateRequest);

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
      dialect?: string;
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

    const langCode = String(body.languageCode || '').trim().toUpperCase();
    if (!langCode) {
      res.status(400).json({ error: 'Please specify the language.' });
      return;
    }
    const reqUser = getAuthUser(req);
    const saved = addContribution({
      languageCode: langCode,
      phrase: body.phrase.trim(),
      englishMeaning: body.englishMeaning.trim(),
      howItSounds: (body.howItSounds || '').trim(),
      contextNote: (body.contextNote || 'Shared by a community learner (pending moderation)').trim(),
      contributorName: String(reqUser?.username || body.contributorName || 'Heritage Learner').trim()
    });

    // Always route community contributions into ContentStudio moderation queue — not directly live in lessons/vocab
    const modId = `mod-contrib-${crypto.randomUUID()}`;
    const modEntry: ModerationItem = {
      _id: modId,
      id: modId,
      kind: 'phrase',
      status: 'pending',
      visibility: 'private',
      languageCode: langCode,
      dialect: cleanDialect(body.dialect),
      word: saved.phrase,
      english: saved.englishMeaning,
      howItSounds: saved.howItSounds,
      contextNote: saved.contextNote,
      permissionToPublish: true,
      contributorId: reqUser?.id,
      contributorName: saved.contributorName,
      createdAt: saved.createdAt
    };
    moderationQueue.unshift(modEntry);
    saveState();

    res.status(201).json({
      success: true,
      queued: true,
      status: 'pending',
      message: 'Submitted to Content Studio for moderation review.',
      contribution: saved,
      moderationItem: sanitizeModerationForContributor(modEntry)
    });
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

  app.post(['/api/culture/admin/content', '/api/culture/admin/proverbs', '/api/culture/admin/proverbs/:id/verify'], requireReviewer, (_req, res) => {
    res.json({ success: true, message: 'Created' });
  });

  app.put(['/api/culture/admin/content/:id', '/api/culture/admin/proverbs/:id'], requireReviewer, (_req, res) => {
    res.json({ success: true, message: 'Updated' });
  });

  app.delete('/api/culture/admin/proverbs/:id', requireAdmin, (_req, res) => {
    res.json({ success: true, message: 'Deleted' });
  });

  // Honest Biseni 100-slot preservation template (no invented words/pronunciations/audio)
  app.get('/api/preservation/biseni/template', (_req, res) => {
    const templatePath = path.resolve(rootDir, 'server', 'data', 'biseni_preservation_template.json');
    if (!fs.existsSync(templatePath)) {
      res.status(404).json({ success: false, message: 'Biseni template not found.' });
      return;
    }
    const raw = JSON.parse(fs.readFileSync(templatePath, 'utf8'));
    res.json({ success: true, data: raw });
  });

  app.get('/api/admin/dashboard', requireReviewer, (_req, res) => {
    const pendingCount = moderationQueue.filter((m) => m.status === 'pending').length;
    const izonPriority = buildPriorityAudioItems('IZON');
    const totalLessons =
      getCurriculum('IZON').flatMap((u) => u.lessons).length +
      getCurriculum('OGBIA').flatMap((u) => u.lessons).length +
      customLessons.length;
    res.json({
      success: true,
      data: {
        totalUsers: adminUsersStore.size,
        activeToday: adminUsersStore.size,
        totalLessons,
        languagesCount: LANGUAGES_META.length,
        pendingModeration: pendingCount,
        izonAudioCoverage: {
          total: izonPriority.length,
          recorded: izonPriority.filter((i) => i.audioAvailable).length,
          missing: izonPriority.filter((i) => !i.audioAvailable).length
        }
      }
    });
  });

  app.get(['/api/admin/content/pending', '/api/admin/contributions/pending'], requireReviewer, (_req, res) => {
    res.json({
      success: true,
      data: moderationQueue.filter((m) => m.status === 'pending').map(sanitizeModerationForReviewer)
    });
  });

  app.get('/api/admin/moderation/all', requireReviewer, (_req, res) => {
    res.json({
      success: true,
      data: moderationQueue.map(sanitizeModerationForReviewer)
    });
  });

  app.get('/api/admin/pending-audio', requireReviewer, (_req, res) => {
    res.json({
      success: true,
      data: moderationQueue.filter((m) => m.kind === 'audio' && m.status === 'pending').map(sanitizeModerationForReviewer)
    });
  });

  app.post('/api/admin/content/moderate/:id', requireReviewer, handleModeration);

  app.get('/api/admin/content/stats', requireReviewer, (_req, res) => {
    res.json({
      success: true,
      data: {
        pending: moderationQueue.filter((m) => m.status === 'pending').length,
        approved: moderationQueue.filter((m) => m.status === 'approved').length,
        rejected: moderationQueue.filter((m) => m.status === 'rejected').length,
        liveAudioCount: new Set(Array.from(audioRecordingsMap.values()).map((r) => r.clipId)).size,
        requestedAudioCount: audioRequestsMap.size
      }
    });
  });

  app.get('/api/admin/users', requireReviewer, (_req, res) => {
    res.json({ success: true, data: [...adminUsersStore.values()] });
  });

  app.get('/api/admin/users/contributors/top', requireReviewer, (_req, res) => {
    const counts = new Map<string, number>();
    for (const m of moderationQueue) {
      counts.set(m.contributorName, (counts.get(m.contributorName) || 0) + 1);
    }
    const top = [...counts.entries()]
      .map(([username, contributions]) => ({ username, contributions }))
      .sort((a, b) => b.contributions - a.contributions)
      .slice(0, 10);
    res.json({ success: true, data: top });
  });

  app.get('/api/admin/users/:id', requireReviewer, (req, res) => {
    const user = adminUsersStore.get(String(req.params.id));
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    res.json({ success: true, data: user });
  });

  app.put('/api/admin/users/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id);
    const user = adminUsersStore.get(id);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    const patch = (req.body || {}) as Record<string, unknown>;
    const allowedRoles = new Set(['user', 'reviewer', 'moderator', 'admin']);
    const updated = { ...user, id: user.id, _id: user._id };
    if (typeof patch.role === 'string' && allowedRoles.has(patch.role)) {
      updated.role = patch.role;
      const stored = usersById.get(id);
      if (stored) stored.role = patch.role as StoredUser['role'];
    }
    adminUsersStore.set(id, updated);
    saveState();
    res.json({ success: true, message: 'User updated', data: updated });
  });

  app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id);
    if (!adminUsersStore.has(id)) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    adminUsersStore.delete(id);
    const stored = usersById.get(id);
    if (stored) {
      usersByEmail.delete(stored.email.toLowerCase());
      usersById.delete(id);
    }
    saveState();
    res.json({ success: true, message: 'User deleted' });
  });

  for (const kind of ['courses', 'sections', 'units'] as const) {
    const singular = kind.slice(0, -1) as 'course' | 'section' | 'unit';
    app.post(`/api/admin/content/${kind}`, requireReviewer, (req, res) => {
      const title = String(req.body?.title || req.body?.name || '').trim();
      if (!title) {
        res.status(400).json({ success: false, message: `Title is required for ${singular}.` });
        return;
      }
      const node = {
        id: `${singular}-${Date.now()}`,
        kind: singular,
        title,
        parentId: typeof req.body?.parentId === 'string' ? req.body.parentId : undefined,
        lang: String(req.body?.lang || 'IZON').toUpperCase(),
        createdAt: new Date().toISOString()
      };
      contentHierarchyExtra.push(node);
      res.status(201).json({ success: true, message: `${singular} created`, data: node });
    });
  }

  app.get('/api/admin/knowledge', requireReviewer, (_req, res) => {
    res.json({ success: true, data: knowledgeItems });
  });

  app.post('/api/admin/knowledge', requireReviewer, (req, res) => {
    const text = String(req.body?.text || '').trim();
    if (!text) {
      res.status(400).json({ success: false, message: 'Knowledge text is required.' });
      return;
    }
    const id = `know-${Date.now()}`;
    const item = { _id: id, id, text, category: String(req.body?.category || 'grammar'), createdAt: new Date().toISOString() };
    knowledgeItems.unshift(item);
    res.status(201).json({ success: true, message: 'Knowledge entry saved', data: item });
  });

  app.put('/api/admin/knowledge/:id', requireReviewer, (req, res) => {
    const item = knowledgeItems.find((k) => k.id === req.params.id || k._id === req.params.id);
    if (!item) {
      res.status(404).json({ success: false, message: 'Knowledge entry not found' });
      return;
    }
    if (typeof req.body?.text === 'string') item.text = req.body.text.trim();
    if (typeof req.body?.category === 'string') item.category = req.body.category;
    item.updatedAt = new Date().toISOString();
    res.json({ success: true, message: 'Knowledge entry updated', data: item });
  });

  app.delete('/api/admin/knowledge/:id', requireAdmin, (req, res) => {
    const idx = knowledgeItems.findIndex((k) => k.id === req.params.id || k._id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ success: false, message: 'Knowledge entry not found' });
      return;
    }
    knowledgeItems.splice(idx, 1);
    res.json({ success: true, message: 'Knowledge entry deleted' });
  });

  app.get('/api/admin/analytics', requireReviewer, (_req, res) => {
    res.json({
      success: true,
      data: {
        period: 'week',
        usersCount: adminUsersStore.size,
        completedLessons: completedLessonsSet.size,
        pendingModeration: moderationQueue.filter((m) => m.status === 'pending').length,
        recordedAudio: new Set(Array.from(audioRecordingsMap.values()).map((r) => r.clipId)).size,
        requestedAudio: audioRequestsMap.size
      }
    });
  });

  app.get('/api/admin/export/:type', requireAdmin, (req, res) => {
    const type = String(req.params.type || 'vocabulary').toLowerCase();
    let payload: unknown;
    if (type === 'lessons') payload = { IZON: getCurriculum('IZON'), OGBIA: getCurriculum('OGBIA'), custom: customLessons };
    else if (type === 'users') payload = [...adminUsersStore.values()];
    else if (type === 'contributions') payload = moderationQueue.map(sanitizeModerationForReviewer);
    else if (type === 'audio') payload = buildPriorityAudioItems('IZON');
    else payload = { IZON: getEnrichedVocabulary('IZON', 'all', ''), OGBIA: getEnrichedVocabulary('OGBIA', 'all', '') };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="lorek-export-${type.replace(/[^a-z0-9_-]/g, '')}.json"`);
    res.send(JSON.stringify({ exportedAt: new Date().toISOString(), type, data: payload }, null, 2));
  });

  app.post('/api/admin/version', requireAdmin, (req, res) => {
    const latest = String(req.body?.latestVersion || req.body?.version || '').trim();
    const minSup = String(req.body?.minSupportedVersion || '').trim();
    const updateUrl = String(req.body?.updateUrl || '').trim();
    if (latest) {
      appVersionConfig.latestVersion = latest;
      appVersionConfig.version = latest;
    }
    if (minSup) appVersionConfig.minSupportedVersion = minSup;
    if (updateUrl && (updateUrl.startsWith('/') || updateUrl.startsWith('https://') || updateUrl.startsWith('http://'))) {
      appVersionConfig.updateUrl = updateUrl;
    }
    res.json({ success: true, message: 'Version updated', data: { ...appVersionConfig } });
  });

  // Clean JSON 404 for unknown /api/* routes (never return HTML error pages to API clients)
  app.use('/api', (req, res) => {
    res.status(404).json({
      success: false,
      message: `API endpoint not found: ${req.method} ${req.originalUrl}`,
      status: 404
    });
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
    '/practice',
    '/vocabulary',
    '/games',
    '/translator',
    '/conversation',
    '/search',
    '/speaker-upload',
    '/admin',
    '/content-studio',
    '/terms',
    '/privacy'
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
