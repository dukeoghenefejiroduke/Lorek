import React, { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Check, RotateCcw, Sparkles, Volume2 } from 'lucide-react';
import heroRiverImg from '../assets/images/hero_niger_delta_river_1797416583400.jpg';
import {
  LanguageCode,
  LanguageMeta,
  LearnerProgress,
  LessonData,
  NavTab,
  PronunciationRule,
  ProverbItem,
  UnitData,
  VocabItem
} from '../types/lorek';
import { speakPhrase } from '../utils/speech';
import { DeviceDownloadSection } from './DeviceDownloadSection';
import { LanguageDirectorySection } from './LanguageDirectorySection';

interface TodayViewProps {
  activeLang: LanguageCode;
  languages: LanguageMeta[];
  units: UnitData[];
  vocab: VocabItem[];
  proverbs: ProverbItem[];
  pronunciationRules?: PronunciationRule[];
  progress: LearnerProgress;
  onOpenLesson: (lesson: LessonData) => void;
  onNavigateTab: (tab: NavTab) => void;
  onSelectCourseLang: (lang: LanguageCode) => void;
  onHelpPreserveLang: (langCode: string) => void;
  onMarkWordReviewed: (word: string, knewIt: boolean) => void;
  onUpdateProfileName: (name: string) => void;
  onChangeDailyGoal: (mins: 5 | 10 | 15) => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  activeLang,
  languages,
  units,
  vocab,
  proverbs,
  pronunciationRules = [],
  progress,
  onOpenLesson,
  onNavigateTab,
  onSelectCourseLang,
  onHelpPreserveLang,
  onMarkWordReviewed,
  onUpdateProfileName,
  onChangeDailyGoal
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(progress.learnerName);
  const [flashIndex, setFlashIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  const allLessons = useMemo(() => units.flatMap((u) => u.lessons), [units]);

  const nextLesson = useMemo(() => {
    const incomplete = allLessons.find((l) => !progress.completedLessonIds.includes(l.id));
    return incomplete || allLessons[0] || null;
  }, [allLessons, progress.completedLessonIds]);

  const completedInLang = useMemo(
    () => allLessons.filter((l) => progress.completedLessonIds.includes(l.id)).length,
    [allLessons, progress.completedLessonIds]
  );

  const reviewCards = useMemo(() => vocab.slice(0, 12), [vocab]);
  const currentCard = reviewCards[flashIndex % Math.max(1, reviewCards.length)] || null;
  const featuredProverb = proverbs[0] || null;

  const greetingNative = activeLang === 'OGBIA' ? 'Nua' : 'Seridou';
  const greetingEnglish = activeLang === 'OGBIA' ? 'Warm greetings' : 'Good morning';
  const greetingSound = activeLang === 'OGBIA' ? 'Noo-ah' : 'Seh-ree-doh';

  const goalSubline =
    progress.goal === 'elders'
      ? 'Practicing respectful greetings and everyday phrases to speak warmly with elders.'
      : progress.goal === 'proverbs'
        ? 'Building everyday vocabulary to appreciate stories, sayings, and family wisdom.'
        : 'Short daily sessions designed for busy schedules — no grammar jargon required.';

  const saveName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftName.trim();
    if (cleaned) {
      onUpdateProfileName(cleaned);
    }
    setEditingName(false);
  };

  const handleCardDecision = (knewIt: boolean) => {
    if (!currentCard) return;
    onMarkWordReviewed(currentCard.word, knewIt);
    setShowAnswer(false);
    setFlashIndex((prev) => (prev + 1) % Math.max(1, reviewCards.length));
  };

  return (
    <div className="space-y-8">
      {/* Split Hero Card */}
      <section className="overflow-hidden rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] dark:border-[#24382D] dark:bg-[#14221B]">
        <div className="grid items-stretch lg:grid-cols-12">
          <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#B45309] dark:text-[#FBBF24]">
                {activeLang === 'OGBIA' ? 'Ogbia · Agholo & Oloibiri' : 'Izon · Kolokuma Dialect'} ·{' '}
                {progress.dailyGoalMinutes}-min daily pace
              </p>

              <div className="mt-3 flex flex-wrap items-baseline gap-3">
                <h1 className="font-display text-3xl font-semibold tracking-tight text-[#112219] sm:text-4xl dark:text-[#EDF4EF]">
                  {greetingNative}, {progress.learnerName}
                </h1>
                <button
                  type="button"
                  onClick={() => speakPhrase(greetingNative, greetingSound)}
                  aria-label={`Listen to ${greetingNative}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE5DF] px-2.5 py-1 text-xs font-medium text-[#1B5E3A] transition-colors hover:bg-[#EEF4F0] dark:border-[#24382D] dark:text-[#34D399] dark:hover:bg-[#1B2D24]"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  {greetingSound}
                </button>
              </div>

              <p className="mt-2 text-base leading-relaxed text-[#52635A] dark:text-[#9BB0A3]">
                “{greetingNative}” means <span className="font-semibold text-[#112219] dark:text-[#EDF4EF]">{greetingEnglish}</span>.{' '}
                {goalSubline}
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-[#52635A] dark:text-[#9BB0A3]">
                {!editingName ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftName(progress.learnerName);
                      setEditingName(true);
                    }}
                    className="underline decoration-[#DCE5DF] underline-offset-4 hover:text-[#112219] dark:decoration-[#24382D] dark:hover:text-[#EDF4EF]"
                  >
                    Personalize name
                  </button>
                ) : (
                  <form onSubmit={saveName} className="inline-flex items-center gap-2">
                    <input
                      type="text"
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="Your name (e.g. Pere)"
                      className="rounded-md border border-[#DCE5DF] bg-[#F7F9F7] px-2.5 py-1 text-xs text-[#112219] focus:border-[#1B5E3A] focus:outline-none dark:border-[#24382D] dark:bg-[#0D1612] dark:text-[#EDF4EF]"
                    />
                    <button
                      type="submit"
                      className="rounded-md bg-[#1B5E3A] px-2.5 py-1 text-xs font-semibold text-white"
                    >
                      Save
                    </button>
                  </form>
                )}

                <span>·</span>

                <div className="inline-flex items-center gap-1.5">
                  <span>Daily goal:</span>
                  {([5, 10, 15] as const).map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => onChangeDailyGoal(mins)}
                      className={`rounded px-2 py-0.5 font-mono-num text-xs font-medium ${
                        progress.dailyGoalMinutes === mins
                          ? 'bg-[#1B5E3A] text-white'
                          : 'bg-[#EEF4F0] text-[#52635A] hover:text-[#112219] dark:bg-[#1B2D24] dark:text-[#9BB0A3]'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {nextLesson && (
              <div className="mt-6 flex flex-col gap-4 rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#24382D] dark:bg-[#0D1612]">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#1B5E3A] dark:text-[#34D399]">
                    Up Next · {nextLesson.estimatedMinutes} min
                  </p>
                  <h2 className="mt-0.5 text-lg font-semibold text-[#112219] dark:text-[#EDF4EF]">
                    {nextLesson.title}
                  </h2>
                  <p className="text-sm text-[#52635A] dark:text-[#9BB0A3]">
                    {nextLesson.unitTitle} · {nextLesson.vocabulary.length} key phrases
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenLesson(nextLesson)}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#1B5E3A] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#154A2E]"
                >
                  Continue Lesson
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Right: Niger Delta River Visual */}
          <div className="relative min-h-[220px] bg-[#183828] lg:col-span-5">
            {!heroImgFailed ? (
              <img
                src={heroRiverImg}
                alt="Golden-hour canoe along a quiet Niger Delta river creek in Bayelsa"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full min-h-[220px] flex-col justify-end bg-gradient-to-br from-[#1B5E3A] to-[#0D2B1D] p-6 text-white">
                <p className="font-display text-xl font-semibold">Bayelsa River Heritage</p>
                <p className="mt-1 text-sm text-white/80">Izon · Ogbia · Epie</p>
              </div>
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent p-5 text-white">
              <p className="text-xs font-medium text-white/85">Bayelsa & Niger Delta</p>
              <p className="font-display text-base font-medium">
                Keep the words of home alive in everyday conversation.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column Flat Metric Strip */}
      <section className="grid grid-cols-2 overflow-hidden rounded-xl border border-[#DCE5DF] bg-[#FFFFFF] sm:grid-cols-4 dark:border-[#24382D] dark:bg-[#14221B]">
        <div className="border-b border-r border-[#DCE5DF] p-4 sm:border-b-0 sm:p-5 dark:border-[#24382D]">
          <p className="text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">Words Practiced</p>
          <p className="mt-1 font-mono-num text-2xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
            {progress.learnedWords.length}
          </p>
        </div>
        <div className="border-b border-[#DCE5DF] p-4 sm:border-b-0 sm:border-r sm:p-5 dark:border-[#24382D]">
          <p className="text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">
            Lessons Done ({activeLang === 'OGBIA' ? 'Ogbia' : 'Izon'})
          </p>
          <p className="mt-1 font-mono-num text-2xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
            {completedInLang} / {allLessons.length}
          </p>
        </div>
        <div className="border-r border-[#DCE5DF] p-4 sm:p-5 dark:border-[#24382D]">
          <p className="text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">Daily Streak</p>
          <p className="mt-1 font-mono-num text-2xl font-semibold text-[#1B5E3A] dark:text-[#34D399]">
            {progress.streakDays} {progress.streakDays === 1 ? 'day' : 'days'}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">Minutes Today</p>
          <p className="mt-1 font-mono-num text-2xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
            {progress.minutesToday} / {progress.dailyGoalMinutes}m
          </p>
        </div>
      </section>

      {/* Two-Column Practice + Proverb Row */}
      <section className="grid gap-6 lg:grid-cols-12">
        {/* Daily 5-Minute Memory Refresh */}
        <div className="rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-6 lg:col-span-7 dark:border-[#24382D] dark:bg-[#14221B]">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
                Daily 5-Minute Refresh
              </h2>
              <p className="text-sm text-[#52635A] dark:text-[#9BB0A3]">
                Tap to reveal the meaning and hear how it sounds aloud.
              </p>
            </div>
            <span className="font-mono-num text-xs text-[#52635A] dark:text-[#9BB0A3]">
              {(flashIndex % Math.max(1, reviewCards.length)) + 1} / {reviewCards.length}
            </span>
          </div>

          {currentCard ? (
            <div className="mt-5 rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-6 dark:border-[#24382D] dark:bg-[#0D1612]">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-[#B45309] dark:text-[#FBBF24]">
                    {currentCard.dialect ? `${currentCard.category} · ${currentCard.dialect}` : currentCard.category}
                  </p>
                  <p className="mt-2 font-display text-3xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
                    {currentCard.word}
                  </p>
                  <p className="mt-1 text-sm text-[#52635A] dark:text-[#9BB0A3]">
                    How it sounds: <span className="font-medium text-[#112219] dark:text-[#EDF4EF]">{currentCard.howItSounds}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => speakPhrase(currentCard.word, currentCard.howItSounds)}
                  aria-label={`Hear ${currentCard.word}`}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#DCE5DF] bg-[#FFFFFF] text-[#1B5E3A] transition-colors hover:bg-[#EEF4F0] dark:border-[#24382D] dark:bg-[#14221B] dark:text-[#34D399]"
                >
                  <Volume2 className="h-5 w-5" />
                </button>
              </div>

              {showAnswer ? (
                <div className="mt-5 border-t border-[#DCE5DF] pt-4 dark:border-[#24382D]">
                  <p className="text-xs font-medium uppercase tracking-wide text-[#52635A] dark:text-[#9BB0A3]">
                    English meaning
                  </p>
                  <p className="mt-1 text-xl font-semibold text-[#1B5E3A] dark:text-[#34D399]">
                    {currentCard.english}
                  </p>
                  {currentCard.soundTip && (
                    <p className="mt-2 text-xs text-[#52635A] dark:text-[#9BB0A3]">
                      Tip: {currentCard.soundTip}
                    </p>
                  )}

                  <div className="mt-5 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => handleCardDecision(false)}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-[#DCE5DF] bg-[#FFFFFF] px-4 py-2.5 text-sm font-medium text-[#52635A] hover:text-[#112219] dark:border-[#24382D] dark:bg-[#14221B] dark:text-[#9BB0A3]"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Practice Again
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCardDecision(true)}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#1B5E3A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#154A2E]"
                    >
                      <Check className="h-4 w-4" />
                      I Remember This
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAnswer(true)}
                  className="mt-5 w-full rounded-lg border border-[#1B5E3A] px-4 py-2.5 text-sm font-semibold text-[#1B5E3A] transition-colors hover:bg-[#1B5E3A] hover:text-white dark:border-[#34D399] dark:text-[#34D399] dark:hover:bg-[#1B5E3A] dark:hover:text-white"
                >
                  Reveal English Meaning
                </button>
              )}
            </div>
          ) : null}
        </div>

        {/* Elder Saying & Quick Shortcuts */}
        <div className="flex flex-col justify-between gap-6 rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-6 lg:col-span-5 dark:border-[#24382D] dark:bg-[#14221B]">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#B45309] dark:text-[#FBBF24]">
                <Sparkles className="h-3.5 w-3.5" />
                Proverb of the Day
              </span>
              {featuredProverb && (
                <button
                  type="button"
                  onClick={() => speakPhrase(featuredProverb.native, featuredProverb.howItSounds)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1B5E3A] dark:text-[#34D399]"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Listen
                </button>
              )}
            </div>

            {featuredProverb && (
              <div className="mt-4">
                <p className="font-display text-2xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
                  “{featuredProverb.native}”
                </p>
                <p className="mt-1 text-xs text-[#52635A] dark:text-[#9BB0A3]">
                  How it sounds: {featuredProverb.howItSounds}
                </p>
                <p className="mt-3 text-sm font-medium text-[#112219] dark:text-[#EDF4EF]">
                  Literally: {featuredProverb.literal}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-[#52635A] dark:text-[#9BB0A3]">
                  {featuredProverb.meaning}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-2 border-t border-[#DCE5DF] pt-4 dark:border-[#24382D]">
            <button
              type="button"
              onClick={() => onNavigateTab('phrasebook')}
              className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-medium text-[#112219] transition-colors hover:bg-[#F7F9F7] dark:text-[#EDF4EF] dark:hover:bg-[#1B2D24]"
            >
              <span className="inline-flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#1B5E3A] dark:text-[#34D399]" />
                Browse {activeLang === 'OGBIA' ? 'Ogbia' : 'Izon'} Phrasebook & Sound Guide
              </span>
              <ArrowRight className="h-4 w-4 text-[#52635A]" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('culture')}
              className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-medium text-[#112219] transition-colors hover:bg-[#F7F9F7] dark:text-[#EDF4EF] dark:hover:bg-[#1B2D24]"
            >
              <span>Read Elder Etiquette & More Proverbs</span>
              <ArrowRight className="h-4 w-4 text-[#52635A]" />
            </button>
          </div>
        </div>
      </section>

      {/* 8 Regional Languages Beyond Google Translate */}
      <LanguageDirectorySection
        languages={languages}
        activeLang={activeLang}
        onOpenCourse={onSelectCourseLang}
        onHelpPreserve={onHelpPreserveLang}
      />

      {/* Download & Install for All Devices */}
      <DeviceDownloadSection
        activeLang={activeLang}
        vocab={vocab}
        proverbs={proverbs}
        pronunciationRules={pronunciationRules}
      />
    </div>
  );
};
