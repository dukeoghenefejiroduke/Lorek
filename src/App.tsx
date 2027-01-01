import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, ShieldCheck, WifiOff, X } from 'lucide-react';
import { CultureView } from './components/CultureView';
import { LessonsView } from './components/LessonsView';
import { PhrasebookView } from './components/PhrasebookView';
import { TodayView } from './components/TodayView';
import { TopNav } from './components/TopNav';
import { TranslatorView } from './components/TranslatorView';
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  ContributionEntry,
  CultureStory,
  LanguageCode,
  LanguageMeta,
  LearnerGoal,
  LearnerProgress,
  LessonData,
  NavTab,
  PronunciationRule,
  ProverbItem,
  SavedTranslation,
  UnitData,
  VocabItem
} from './types/lorek';

const PROGRESS_KEY = 'lorek_learner_progress_v1';
const HISTORY_KEY = 'lorek_saved_translations_v1';
const LANG_KEY = 'lorek_active_lang_v1';
const THEME_KEY = 'lorek_dark_mode_v1';
const CACHE_PREFIX = 'lorek_workspace_cache_v1_';

interface CachedWorkspace {
  units: UnitData[];
  vocab: VocabItem[];
  pronunciationRules: PronunciationRule[];
  proverbs: ProverbItem[];
  stories: CultureStory[];
  contributions: ContributionEntry[];
  languages: LanguageMeta[];
  savedAt: string;
}

function readCachedWorkspace(lang: LanguageCode): CachedWorkspace | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${lang}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedWorkspace;
    if (Array.isArray(parsed.vocab) && Array.isArray(parsed.units)) return parsed;
  } catch {
    // Ignore storage read failure
  }
  return null;
}

function writeCachedWorkspace(lang: LanguageCode, payload: CachedWorkspace): void {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${lang}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota failure
  }
}

const DEFAULT_PROGRESS: LearnerProgress = {
  completedLessonIds: [],
  learnedWords: ['Ibasa', 'Seridou', 'Nua'],
  bookmarkedWordIds: [],
  streakDays: 1,
  minutesToday: 0,
  xp: 0,
  dailyGoalMinutes: 5,
  goal: 'elders',
  learnerName: 'Friend',
  lastActiveDate: new Date().toISOString().slice(0, 10)
};

export default function App() {
  const isOnline = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [activeLang, setActiveLang] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem(LANG_KEY);
    return saved === 'OGBIA' ? 'OGBIA' : 'IZON';
  });
  const [isDark, setIsDark] = useState<boolean>(() => localStorage.getItem(THEME_KEY) === 'true');

  const [progress, setProgress] = useState<LearnerProgress>(() => {
    try {
      const raw = localStorage.getItem(PROGRESS_KEY);
      if (raw) return { ...DEFAULT_PROGRESS, ...(JSON.parse(raw) as Partial<LearnerProgress>) };
    } catch {
      // Ignore storage parse failure
    }
    return DEFAULT_PROGRESS;
  });

  const [savedHistory, setSavedHistory] = useState<SavedTranslation[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) return JSON.parse(raw) as SavedTranslation[];
    } catch {
      // Ignore
    }
    return [];
  });

  const [languages, setLanguages] = useState<LanguageMeta[]>([]);
  const [contribLang, setContribLang] = useState<string>('EPIE');
  const [legalOpen, setLegalOpen] = useState<boolean>(false);
  const [units, setUnits] = useState<UnitData[]>([]);
  const [vocab, setVocab] = useState<VocabItem[]>([]);
  const [pronunciationRules, setPronunciationRules] = useState<PronunciationRule[]>([]);
  const [proverbs, setProverbs] = useState<ProverbItem[]>([]);
  const [stories, setStories] = useState<CultureStory[]>([]);
  const [contributions, setContributions] = useState<ContributionEntry[]>([]);
  const [selectedLesson, setSelectedLesson] = useState<LessonData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string>('');

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem(THEME_KEY, String(isDark));
  }, [isDark]);

  useEffect(() => {
    localStorage.setItem(LANG_KEY, activeLang);
    setSelectedLesson(null);
  }, [activeLang]);

  useEffect(() => {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  }, [progress]);

  useEffect(() => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(savedHistory));
  }, [savedHistory]);

  const [usingCacheNotice, setUsingCacheNotice] = useState<boolean>(false);
  const requestSeqRef = useRef<number>(0);

  const loadWorkspaceData = useCallback(async (lang: LanguageCode) => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setLoadError('');
    setUsingCacheNotice(false);
    try {
      const [currRes, vocabRes, rulesRes, cultureRes, langsRes] = await Promise.all([
        fetch(`/api/curriculum?lang=${lang}`),
        fetch(`/api/vocabulary?lang=${lang}`),
        fetch('/api/pronunciation-guide'),
        fetch('/api/culture?lang=ALL'),
        fetch('/api/languages')
      ]);

      if (!currRes.ok || !vocabRes.ok) {
        throw new Error('Failed to load language data');
      }

      const [currData, vocabData, rulesData, cultureData, langsData] = await Promise.all([
        currRes.json(),
        vocabRes.json(),
        rulesRes.json(),
        cultureRes.json(),
        langsRes.ok ? langsRes.json() : Promise.resolve({ languages: [] })
      ]);

      if (seq !== requestSeqRef.current) return;

      const nextPayload: CachedWorkspace = {
        units: currData.units || [],
        vocab: vocabData.items || [],
        pronunciationRules: rulesData.rules || [],
        proverbs: cultureData.proverbs || [],
        stories: cultureData.stories || [],
        contributions: cultureData.contributions || [],
        languages: Array.isArray(langsData.languages) ? langsData.languages : [],
        savedAt: new Date().toISOString()
      };

      setUnits(nextPayload.units);
      setVocab(nextPayload.vocab);
      setPronunciationRules(nextPayload.pronunciationRules);
      setProverbs(nextPayload.proverbs);
      setStories(nextPayload.stories);
      setContributions(nextPayload.contributions);
      if (nextPayload.languages.length > 0) {
        setLanguages(nextPayload.languages);
      }
      writeCachedWorkspace(lang, nextPayload);
    } catch {
      if (seq !== requestSeqRef.current) return;
      const cached = readCachedWorkspace(lang);
      if (cached) {
        setUnits(cached.units);
        setVocab(cached.vocab);
        setPronunciationRules(cached.pronunciationRules || []);
        setProverbs(cached.proverbs || []);
        setStories(cached.stories || []);
        setContributions(cached.contributions || []);
        if (cached.languages?.length) setLanguages(cached.languages);
        setUsingCacheNotice(true);
      } else {
        setLoadError('Could not load language lessons right now. Please check your connection and try again.');
      }
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaceData(activeLang);
  }, [activeLang, loadWorkspaceData]);

  const handleOpenLesson = (lesson: LessonData) => {
    setSelectedLesson(lesson);
    setActiveTab('lessons');
  };

  const handleStartPractice = () => {
    const allLessons = units.flatMap((u) => u.lessons);
    const next = allLessons.find((l) => !progress.completedLessonIds.includes(l.id)) || allLessons[0];
    if (next) {
      setSelectedLesson(next);
    }
    setActiveTab('lessons');
  };

  const handleCompleteLesson = (lesson: LessonData, scorePercent: number) => {
    const today = new Date().toISOString().slice(0, 10);
    setProgress((prev) => {
      const completedLessonIds = prev.completedLessonIds.includes(lesson.id)
        ? prev.completedLessonIds
        : [...prev.completedLessonIds, lesson.id];

      const newWords = lesson.vocabulary.map((v) => v.word);
      const learnedWords = Array.from(new Set([...prev.learnedWords, ...newWords]));
      const earnedXp = Math.max(15, Math.round(scorePercent * 0.5));
      const streakDays =
        prev.lastActiveDate === today ? Math.max(1, prev.streakDays) : prev.streakDays + 1;

      return {
        ...prev,
        completedLessonIds,
        learnedWords,
        minutesToday: prev.minutesToday + lesson.estimatedMinutes,
        xp: prev.xp + earnedXp,
        streakDays,
        lastActiveDate: today
      };
    });
  };

  const handleMarkWordReviewed = (word: string, knewIt: boolean) => {
    const today = new Date().toISOString().slice(0, 10);
    setProgress((prev) => {
      const learnedWords =
        knewIt && !prev.learnedWords.includes(word)
          ? [...prev.learnedWords, word]
          : prev.learnedWords;
      return {
        ...prev,
        learnedWords,
        minutesToday: prev.minutesToday + (knewIt ? 1 : 0),
        xp: prev.xp + (knewIt ? 5 : 2),
        lastActiveDate: today
      };
    });
  };

  const handleToggleBookmark = (wordId: string) => {
    setProgress((prev) => {
      const exists = prev.bookmarkedWordIds.includes(wordId);
      return {
        ...prev,
        bookmarkedWordIds: exists
          ? prev.bookmarkedWordIds.filter((id) => id !== wordId)
          : [...prev.bookmarkedWordIds, wordId]
      };
    });
  };

  const handleSaveTranslation = (entry: SavedTranslation) => {
    setSavedHistory((prev) => {
      const filtered = prev.filter(
        (item) => !(item.source.toLowerCase() === entry.source.toLowerCase() && item.to === entry.to)
      );
      return [entry, ...filtered].slice(0, 12);
    });
  };

  const handleContributionAdded = (entry: ContributionEntry) => {
    setContributions((prev) => [entry, ...prev]);
  };

  const prioritizedProverbs = [
    ...proverbs.filter((p) => p.lang === activeLang),
    ...proverbs.filter((p) => p.lang !== activeLang)
  ];

  const handleOpenDownloadHub = () => {
    setActiveTab('today');
    setSelectedLesson(null);
    setTimeout(() => {
      document.getElementById('download-app')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleSelectCourseLang = (lang: LanguageCode) => {
    setActiveLang(lang);
    setSelectedLesson(null);
    setActiveTab('lessons');
  };

  const handleHelpPreserveLang = (langCode: string) => {
    setContribLang(langCode);
    setActiveTab('culture');
    setTimeout(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 40);
  };

  return (
    <div className="min-h-screen bg-[#F7F9F7] text-[#112219] dark:bg-[#0D1612] dark:text-[#EDF4EF]">
      <TopNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== 'lessons') setSelectedLesson(null);
        }}
        onStartPractice={handleStartPractice}
        onOpenDownloadHub={handleOpenDownloadHub}
        activeLang={activeLang}
        onChangeLang={setActiveLang}
        goal={progress.goal}
        onChangeGoal={(goal: LearnerGoal) => setProgress((prev) => ({ ...prev, goal }))}
        isDark={isDark}
        onToggleDark={() => setIsDark((prev) => !prev)}
      />

      {(!isOnline || usingCacheNotice) && (
        <div className="border-b border-[#F3DFC1] bg-[#FEF9EE] px-4 py-2 text-center text-xs font-medium text-[#92400E] dark:border-[#4A381D] dark:bg-[#231B0E] dark:text-[#FBBF24]">
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5" />
            Offline mode — showing saved lessons and phrasebook from this device.
          </span>
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {loading ? (
          <div className="space-y-4 rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-8 dark:border-[#24382D] dark:bg-[#14221B]">
            <div className="h-6 w-48 animate-pulse rounded bg-[#EDF2EE] dark:bg-[#1E3026]" />
            <div className="h-4 w-80 animate-pulse rounded bg-[#EDF2EE] dark:bg-[#1E3026]" />
          </div>
        ) : loadError ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DC2626]/30 bg-[#FEF2F2] p-6 text-sm text-[#7F1D1D] dark:border-[#F87171]/30 dark:bg-[#2A1515] dark:text-[#FECACA]">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadWorkspaceData(activeLang)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#154A2E]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'today' && (
              <TodayView
                activeLang={activeLang}
                languages={languages}
                units={units}
                vocab={vocab}
                proverbs={prioritizedProverbs}
                pronunciationRules={pronunciationRules}
                progress={progress}
                onOpenLesson={handleOpenLesson}
                onNavigateTab={setActiveTab}
                onSelectCourseLang={handleSelectCourseLang}
                onHelpPreserveLang={handleHelpPreserveLang}
                onMarkWordReviewed={handleMarkWordReviewed}
                onUpdateProfileName={(learnerName) =>
                  setProgress((prev) => ({ ...prev, learnerName }))
                }
                onChangeDailyGoal={(dailyGoalMinutes) =>
                  setProgress((prev) => ({ ...prev, dailyGoalMinutes }))
                }
              />
            )}

            {activeTab === 'lessons' && (
              <LessonsView
                activeLang={activeLang}
                units={units}
                completedLessonIds={progress.completedLessonIds}
                activeLesson={selectedLesson}
                onSelectLesson={setSelectedLesson}
                onCompleteLesson={handleCompleteLesson}
              />
            )}

            {activeTab === 'phrasebook' && (
              <PhrasebookView
                activeLang={activeLang}
                vocab={vocab}
                pronunciationRules={pronunciationRules}
                bookmarkedWordIds={progress.bookmarkedWordIds}
                onToggleBookmark={handleToggleBookmark}
              />
            )}

            {activeTab === 'translator' && (
              <TranslatorView
                activeLang={activeLang}
                vocab={vocab}
                savedHistory={savedHistory}
                onSaveTranslation={handleSaveTranslation}
              />
            )}

            {activeTab === 'culture' && (
              <CultureView
                activeLang={activeLang}
                initialContribLang={contribLang}
                proverbs={prioritizedProverbs}
                stories={stories}
                contributions={contributions}
                onContributionAdded={handleContributionAdded}
              />
            )}
          </>
        )}
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-[#DCE5DF] px-4 py-6 text-xs text-[#52635A] sm:px-6 dark:border-[#24382D] dark:text-[#9BB0A3]">
        <p>© 2026 Lorek · Nigerian Heritage Language Curriculum · Independent & Open Community Learning</p>
        <button
          type="button"
          onClick={() => setLegalOpen(true)}
          className="inline-flex items-center gap-1.5 font-medium text-[#1B5E3A] underline underline-offset-4 hover:text-[#112219] dark:text-[#34D399] dark:hover:text-[#EDF4EF]"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          Sources & Legal Independence
        </button>
      </footer>

      {legalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-6 shadow-xl dark:border-[#24382D] dark:bg-[#14221B]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#1B5E3A] dark:text-[#34D399]">
                  Original Content & Attribution
                </p>
                <h2 className="mt-1 font-display text-2xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
                  Sources & Legal Independence
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setLegalOpen(false)}
                aria-label="Close legal notice"
                className="rounded-lg p-1.5 text-[#52635A] hover:bg-[#F7F9F7] dark:text-[#9BB0A3] dark:hover:bg-[#1E3026]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm leading-relaxed text-[#52635A] dark:text-[#9BB0A3]">
              <p>
                <strong className="text-[#112219] dark:text-[#EDF4EF]">100% Independent Brand & Codebase:</strong>{' '}
                Lorek is an independent community project built for Nigerian heritage languages absent from mainstream translators—starting with Niger Delta communities and open to languages across Nigeria. All application code, interface design, illustrations, lesson sequencing, and pronunciation guides are original works and contain no third-party trademarks, mascots, audio, or copyrighted course material.
              </p>
              <p>
                <strong className="text-[#112219] dark:text-[#EDF4EF]">Linguistic & Academic References:</strong>{' '}
                Grammar rules and lexical notes draw from published linguistic research on Izon and Ogbia (Agholo), including{' '}
                <em>Kay Williamson (1965) A Grammar of the Kolokuma Dialect of Ijo</em>,{' '}
                <em>Caroline Isukul — Agholo (Ogbia) Grammar</em>,{' '}
                <em>Ida Lawson-Ikuru (2018)</em>,{' '}
                <em>U. Okunrinmeta (2013)</em>,{' '}
                <em>T. S. Okotori (2022)</em>, and{' '}
                <em>O. Evulewuru & C. Uwasomba (2025)</em>, alongside community elder contributions.
              </p>
              <p>
                <strong className="text-[#112219] dark:text-[#EDF4EF]">Standard Educational Mechanics:</strong>{' '}
                Interactive flashcards, tap-to-order sentence tiles, and dialogue exercises follow common open educational practice; no proprietary characters or trademarks are imitated.
              </p>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalOpen(false)}
                className="rounded-lg bg-[#1B5E3A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#154A2E]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
