export type LanguageCode = 'IZON' | 'OGBIA';

export type NavTab = 'today' | 'lessons' | 'phrasebook' | 'translator' | 'culture';

export type LearnerGoal = 'elders' | 'everyday' | 'proverbs';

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
  lang: LanguageCode;
}

export interface ExerciseItem {
  id: string;
  type: 'multiple-choice' | 'translation' | 'fill-blank' | 'matching' | 'sentence-builder' | 'dialogue';
  difficulty: string;
  prompt: string;
  options?: Array<{ id: string; text: string; isCorrect: boolean; howItSounds?: string; tip?: string }>;
  correctAnswer?: string;
  acceptableAnswers?: string[];
  pairs?: Array<{ left: string; right: string }>;
  wordTiles?: string[];
  howItSounds?: string;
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
  lang: LanguageCode;
  native: string;
  howItSounds: string;
  literal: string;
  meaning: string;
  whenToUse: string;
  category: string;
}

export interface CultureStory {
  id: string;
  lang: LanguageCode | 'ALL';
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

export interface TranslationResponse {
  translated: string;
  howItSounds: string;
  alternatives: string[];
  wordBreakdown: Array<{ source: string; target: string; note: string }>;
  wordOrderTip: string;
  unknownWords: string[];
}

export interface SavedTranslation {
  id: string;
  source: string;
  translated: string;
  howItSounds: string;
  from: string;
  to: string;
  savedAt: string;
}

export interface LearnerProgress {
  completedLessonIds: string[];
  learnedWords: string[];
  bookmarkedWordIds: string[];
  streakDays: number;
  minutesToday: number;
  xp: number;
  dailyGoalMinutes: 5 | 10 | 15;
  goal: LearnerGoal;
  learnerName: string;
  lastActiveDate: string;
}
