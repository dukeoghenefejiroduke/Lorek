import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  HelpCircle,
  RotateCcw,
  Volume2,
  XCircle
} from 'lucide-react';
import { ExerciseItem, LanguageCode, LessonData, UnitData } from '../types/lorek';
import { isLearnerAnswerCorrect, speakPhrase } from '../utils/speech';

interface LessonsViewProps {
  activeLang: LanguageCode;
  units: UnitData[];
  completedLessonIds: string[];
  activeLesson: LessonData | null;
  onSelectLesson: (lesson: LessonData | null) => void;
  onCompleteLesson: (lesson: LessonData, scorePercent: number) => void;
}

interface GradedResult {
  exercise: ExerciseItem;
  userAnswer: string;
  expectedAnswer: string;
  isCorrect: boolean;
}

const SPECIAL_CHARS = ['ẹ', 'ị', 'ọ', 'ụ', 'ạ', 'á', 'é', 'í', 'ó', 'ú'];

export const LessonsView: React.FC<LessonsViewProps> = ({
  activeLang,
  units,
  completedLessonIds,
  activeLesson,
  onSelectLesson,
  onCompleteLesson
}) => {
  const [stage, setStage] = useState<'learn' | 'practice' | 'summary'>('learn');
  const [exerciseIdx, setExerciseIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string>('');
  const [selectedTiles, setSelectedTiles] = useState<number[]>([]);
  const [typedAnswer, setTypedAnswer] = useState<string>('');
  const [matchedPairs, setMatchedPairs] = useState<Record<string, string>>({});
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [checkedState, setCheckedState] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [results, setResults] = useState<GradedResult[]>([]);
  const [showMistakes, setShowMistakes] = useState(false);

  const resetLessonRunner = (lesson: LessonData) => {
    setStage('learn');
    setExerciseIdx(0);
    setSelectedOption('');
    setSelectedTiles([]);
    setTypedAnswer('');
    setMatchedPairs({});
    setSelectedLeft(null);
    setCheckedState('idle');
    setResults([]);
    setShowMistakes(false);
    onSelectLesson(lesson);
  };

  const currentExercise = activeLesson?.exercises[exerciseIdx] || null;

  const shuffledRightOptions = useMemo(() => {
    if (!currentExercise?.pairs) return [];
    const items = currentExercise.pairs.map((p) => p.right);
    // Deterministic reorder based on exercise id so order isn't always aligned 1:1
    return [...items].sort((a, b) => a.localeCompare(b));
  }, [currentExercise]);

  if (!activeLesson) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
              {activeLang === 'OGBIA' ? 'Ogbia' : 'Izon'} Guided Lessons
            </h1>
            <p className="mt-1 text-sm text-[#52635A] dark:text-[#9BB0A3]">
              Short 4–6 minute steps · Unlimited mistake-friendly practice with no heart lockouts.
            </p>
          </div>
          <p className="font-mono-num text-sm font-medium text-[#1B5E3A] dark:text-[#34D399]">
            {units.reduce(
              (acc, u) => acc + u.lessons.filter((l) => completedLessonIds.includes(l.id)).length,
              0
            )}{' '}
            of {units.reduce((acc, u) => acc + u.lessons.length, 0)} lessons completed
          </p>
        </div>

        <div className="space-y-6">
          {units.map((unit) => {
            const doneCount = unit.lessons.filter((l) => completedLessonIds.includes(l.id)).length;
            return (
              <section
                key={unit.id}
                className="rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-5 sm:p-6 dark:border-[#24382D] dark:bg-[#14221B]"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EDF2EE] pb-4 dark:border-[#24382D]">
                  <div>
                    <h2 className="font-display text-xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
                      {unit.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#52635A] dark:text-[#9BB0A3]">
                      {unit.summary}
                    </p>
                  </div>
                  <span className="font-mono-num text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">
                    {doneCount}/{unit.lessons.length} done
                  </span>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {unit.lessons.map((lesson) => {
                    const isDone = completedLessonIds.includes(lesson.id);
                    return (
                      <button
                        key={lesson.id}
                        type="button"
                        onClick={() => resetLessonRunner(lesson)}
                        className="group flex items-center justify-between gap-4 rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-4 text-left transition-colors hover:border-[#1B5E3A] hover:bg-[#FFFFFF] dark:border-[#24382D] dark:bg-[#0D1612] dark:hover:border-[#34D399] dark:hover:bg-[#182920]"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">
                            Lesson {lesson.order} · {lesson.estimatedMinutes} min · {lesson.vocabulary.length} words
                          </p>
                          <p className="mt-1 truncate text-base font-semibold text-[#112219] group-hover:text-[#1B5E3A] dark:text-[#EDF4EF] dark:group-hover:text-[#34D399]">
                            {lesson.title}
                          </p>
                        </div>

                        {isDone ? (
                          <CheckCircle2 className="h-5 w-5 shrink-0 text-[#1B5E3A] dark:text-[#34D399]" />
                        ) : (
                          <ArrowRight className="h-4 w-4 shrink-0 text-[#52635A] transition-transform group-hover:translate-x-0.5 dark:text-[#9BB0A3]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    );
  }

  // Interactive Lesson Player
  const handleCheckAnswer = () => {
    if (!currentExercise) return;

    let isCorrect = false;
    let userAnsText = '';
    let expectedAnsText = currentExercise.correctAnswer || '';

    if (currentExercise.type === 'multiple-choice' || currentExercise.type === 'dialogue') {
      const chosen = currentExercise.options?.find((o) => o.id === selectedOption);
      const rightOpt = currentExercise.options?.find((o) => o.isCorrect);
      userAnsText = chosen?.text || '';
      expectedAnsText = rightOpt?.text || '';
      isCorrect = Boolean(chosen?.isCorrect);
    } else if (currentExercise.type === 'sentence-builder' && currentExercise.wordTiles) {
      userAnsText = selectedTiles.map((idx: number) => currentExercise.wordTiles![idx]).join(' ').trim();
      expectedAnsText = currentExercise.correctAnswer || '';
      isCorrect = isLearnerAnswerCorrect(
        userAnsText,
        expectedAnsText,
        currentExercise.acceptableAnswers || []
      );
    } else if (currentExercise.type === 'matching' && currentExercise.pairs) {
      isCorrect = currentExercise.pairs.every((p) => matchedPairs[p.left] === p.right);
      userAnsText = currentExercise.pairs.map((p) => `${p.left} = ${matchedPairs[p.left] || '?'}`).join(', ');
      expectedAnsText = currentExercise.pairs.map((p) => `${p.left} = ${p.right}`).join(', ');
    } else {
      userAnsText = typedAnswer.trim();
      expectedAnsText = currentExercise.correctAnswer || '';
      isCorrect = isLearnerAnswerCorrect(
        userAnsText,
        expectedAnsText,
        currentExercise.acceptableAnswers || []
      );
    }

    setCheckedState(isCorrect ? 'correct' : 'wrong');
    setResults((prev) => [
      ...prev,
      {
        exercise: currentExercise,
        userAnswer: userAnsText,
        expectedAnswer: expectedAnsText,
        isCorrect
      }
    ]);
  };

  const handleNextExercise = () => {
    if (!activeLesson) return;
    if (exerciseIdx + 1 < activeLesson.exercises.length) {
      setExerciseIdx((prev) => prev + 1);
      setSelectedOption('');
      setSelectedTiles([]);
      setTypedAnswer('');
      setMatchedPairs({});
      setSelectedLeft(null);
      setCheckedState('idle');
    } else {
      const correctCount = results.filter((r) => r.isCorrect).length;
      const total = Math.max(1, activeLesson.exercises.length);
      const pct = Math.round((correctCount / total) * 100);
      onCompleteLesson(activeLesson, pct);
      setStage('summary');
    }
  };

  const handlePairTap = (side: 'left' | 'right', value: string) => {
    if (checkedState !== 'idle') return;
    if (side === 'left') {
      setSelectedLeft(value);
    } else if (selectedLeft) {
      setMatchedPairs((prev) => ({ ...prev, [selectedLeft]: value }));
      setSelectedLeft(null);
    }
  };

  const handleAddTile = (tileIndex: number) => {
    if (checkedState !== 'idle') return;
    if (selectedTiles.includes(tileIndex)) return;
    setSelectedTiles((prev) => [...prev, tileIndex]);
  };

  const handleRemoveTile = (tileIndex: number) => {
    if (checkedState !== 'idle') return;
    setSelectedTiles((prev) => prev.filter((idx: number) => idx !== tileIndex));
  };

  const canCheck =
    currentExercise?.type === 'multiple-choice' || currentExercise?.type === 'dialogue'
      ? Boolean(selectedOption)
      : currentExercise?.type === 'sentence-builder'
        ? selectedTiles.length > 0
        : currentExercise?.type === 'matching'
          ? Object.keys(matchedPairs).length === (currentExercise.pairs?.length || 0)
          : typedAnswer.trim().length > 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onSelectLesson(null)}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#52635A] hover:text-[#112219] dark:text-[#9BB0A3] dark:hover:text-[#EDF4EF]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Lessons
        </button>

        <span className="font-mono-num text-xs text-[#52635A] dark:text-[#9BB0A3]">
          {stage === 'learn'
            ? 'Step 1 of 2 · Learn the Words'
            : stage === 'practice'
              ? `Step 2 of 2 · Question ${exerciseIdx + 1} of ${activeLesson.exercises.length}`
              : 'Lesson Complete'}
        </span>
      </div>

      {/* Stage 1: Vocabulary & Word Order Briefing */}
      {stage === 'learn' && (
        <div className="space-y-6 rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-6 sm:p-8 dark:border-[#24382D] dark:bg-[#14221B]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#B45309] dark:text-[#FBBF24]">
              {activeLesson.unitTitle}
            </p>
            <h1 className="mt-1 font-display text-3xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
              {activeLesson.title}
            </h1>
            <p className="mt-2 text-base text-[#52635A] dark:text-[#9BB0A3]">
              {activeLesson.introduction}
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-[#52635A] dark:text-[#9BB0A3]">
              Key Words & How They Sound
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {activeLesson.vocabulary.map((item) => (
                <div
                  key={`${item.word}-${item.english}`}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-4 dark:border-[#24382D] dark:bg-[#0D1612]"
                >
                  <div>
                    <p className="text-lg font-semibold text-[#112219] dark:text-[#EDF4EF]">
                      {item.word}
                    </p>
                    <p className="text-sm font-medium text-[#1B5E3A] dark:text-[#34D399]">
                      {item.english}
                    </p>
                    <p className="mt-1 text-xs text-[#52635A] dark:text-[#9BB0A3]">
                      Say: {item.howItSounds}
                    </p>
                    {item.soundTip && (
                      <p className="mt-1 text-xs text-[#B45309] dark:text-[#FBBF24]">
                        {item.soundTip}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => speakPhrase(item.word, item.howItSounds)}
                    aria-label={`Listen to ${item.word}`}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#DCE5DF] bg-[#FFFFFF] text-[#1B5E3A] hover:bg-[#EEF4F0] dark:border-[#24382D] dark:bg-[#14221B] dark:text-[#34D399]"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {activeLesson.grammarTips.length > 0 && (
            <div className="rounded-xl border border-[#DCE5DF] bg-[#EEF4F0]/70 p-4 dark:border-[#24382D] dark:bg-[#1B2D24]">
              {activeLesson.grammarTips.map((tip) => (
                <div key={tip.title}>
                  <p className="text-sm font-semibold text-[#112219] dark:text-[#EDF4EF]">
                    {tip.title}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-[#52635A] dark:text-[#9BB0A3]">
                    {tip.explanation}
                  </p>
                </div>
              ))}
            </div>
          )}

          {activeLesson.culturalNotes.length > 0 && (
            <div className="rounded-xl border border-[#F3DFC1] bg-[#FEF9EE] p-4 dark:border-[#4A381D] dark:bg-[#231B0E]">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#B45309] dark:text-[#FBBF24]">
                Respect & Cultural Context
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[#5C4421] dark:text-[#E5D3B3]">
                {activeLesson.culturalNotes[0]}
              </p>
            </div>
          )}

          <div className="flex justify-end pt-2">
            {activeLesson.exercises.length > 0 ? (
              <button
                type="button"
                onClick={() => setStage('practice')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1B5E3A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#154A2E]"
              >
                Start Quick Quiz ({activeLesson.exercises.length} questions)
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onCompleteLesson(activeLesson, 100);
                  setStage('summary');
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1B5E3A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#154A2E]"
              >
                Mark Lesson Complete
              </button>
            )}
          </div>
        </div>
      )}

      {/* Stage 2: Practice Questions */}
      {stage === 'practice' && currentExercise && (
        <div className="space-y-6 rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-6 sm:p-8 dark:border-[#24382D] dark:bg-[#14221B]">
          {/* Progress Bar */}
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#EDF2EE] dark:bg-[#1E3026]">
            <div
              className="h-full bg-[#1B5E3A] transition-all duration-300 dark:bg-[#34D399]"
              style={{
                width: `${Math.round(((exerciseIdx + (checkedState !== 'idle' ? 1 : 0)) / Math.max(1, activeLesson.exercises.length)) * 100)}%`
              }}
            />
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#B45309] dark:text-[#FBBF24]">
              {currentExercise.type.replace('-', ' ')} · {currentExercise.points} pts
            </p>
            <h2 className="mt-2 font-display text-2xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
              {currentExercise.prompt}
            </h2>
          </div>

          {/* Elder / Family Dialogue Roleplay */}
          {currentExercise.type === 'dialogue' && currentExercise.options && (
            <div className="space-y-4">
              {currentExercise.speakerLine && (
                <div className="rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-4 dark:border-[#24382D] dark:bg-[#0D1612]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#1B5E3A] dark:text-[#34D399]">
                        {currentExercise.speakerLabel || 'Family Member'}
                      </p>
                      <p className="mt-1 font-display text-xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
                        “{currentExercise.speakerLine}”
                      </p>
                      {currentExercise.speakerSoundsLike && (
                        <p className="mt-0.5 text-xs text-[#52635A] dark:text-[#9BB0A3]">
                          Say: {currentExercise.speakerSoundsLike}
                        </p>
                      )}
                      {currentExercise.speakerEnglish && (
                        <p className="mt-1.5 text-sm text-[#52635A] dark:text-[#9BB0A3]">
                          Meaning: {currentExercise.speakerEnglish}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        speakPhrase(
                          currentExercise.speakerLine || '',
                          currentExercise.speakerSoundsLike
                        )
                      }
                      aria-label="Listen to speaker"
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#DCE5DF] bg-[#FFFFFF] text-[#1B5E3A] hover:bg-[#EEF4F0] dark:border-[#24382D] dark:bg-[#14221B] dark:text-[#34D399]"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {currentExercise.options.map((opt) => {
                  const isSelected = selectedOption === opt.id;
                  let borderStyle =
                    'border-[#DCE5DF] bg-[#F7F9F7] dark:border-[#24382D] dark:bg-[#0D1612]';
                  if (checkedState !== 'idle') {
                    if (opt.isCorrect) {
                      borderStyle =
                        'border-[#1B5E3A] bg-[#EEF4F0] dark:border-[#34D399] dark:bg-[#1B2D24]';
                    } else if (isSelected && !opt.isCorrect) {
                      borderStyle =
                        'border-[#DC2626] bg-[#FEF2F2] dark:border-[#F87171] dark:bg-[#2A1515]';
                    }
                  } else if (isSelected) {
                    borderStyle =
                      'border-[#1B5E3A] bg-[#EEF4F0] dark:border-[#34D399] dark:bg-[#1B2D24]';
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={checkedState !== 'idle'}
                      onClick={() => setSelectedOption(opt.id)}
                      className={`flex w-full items-start justify-between gap-3 rounded-xl border p-4 text-left transition-colors ${borderStyle}`}
                    >
                      <div>
                        <p className="text-base font-medium text-[#112219] dark:text-[#EDF4EF]">
                          {opt.text}
                        </p>
                        {opt.howItSounds && (
                          <p className="mt-0.5 text-xs text-[#52635A] dark:text-[#9BB0A3]">
                            Say: {opt.howItSounds}
                          </p>
                        )}
                        {checkedState !== 'idle' && opt.tip && (isSelected || opt.isCorrect) && (
                          <p className="mt-1.5 text-xs font-medium text-[#B45309] dark:text-[#FBBF24]">
                            {opt.tip}
                          </p>
                        )}
                      </div>
                      {checkedState !== 'idle' && opt.isCorrect && (
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#1B5E3A] dark:text-[#34D399]" />
                      )}
                      {checkedState !== 'idle' && isSelected && !opt.isCorrect && (
                        <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626] dark:text-[#F87171]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tap-to-Order Sentence Builder */}
          {currentExercise.type === 'sentence-builder' && currentExercise.wordTiles && (
            <div className="space-y-4">
              <div className="min-h-[68px] rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-3.5 dark:border-[#24382D] dark:bg-[#0D1612]">
                {selectedTiles.length === 0 ? (
                  <p className="py-2 text-sm text-[#52635A] dark:text-[#9BB0A3]">
                    Tap the word tiles below in the right order...
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {selectedTiles.map((tileIdx: number) => (
                      <button
                        key={`sel-${tileIdx}`}
                        type="button"
                        disabled={checkedState !== 'idle'}
                        onClick={() => handleRemoveTile(tileIdx)}
                        className="rounded-lg border border-[#1B5E3A] bg-[#FFFFFF] px-3.5 py-2 text-sm font-semibold text-[#112219] transition-colors hover:bg-[#EEF4F0] disabled:cursor-default dark:border-[#34D399] dark:bg-[#14221B] dark:text-[#EDF4EF]"
                      >
                        {currentExercise.wordTiles![tileIdx]}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {currentExercise.wordTiles.map((word: string, idx: number) => {
                  const used = selectedTiles.includes(idx);
                  return (
                    <button
                      key={`bank-${idx}-${word}`}
                      type="button"
                      disabled={checkedState !== 'idle' || used}
                      onClick={() => handleAddTile(idx)}
                      className={`rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors ${
                        used
                          ? 'border-[#DCE5DF] bg-[#EDF2EE] text-transparent select-none dark:border-[#24382D] dark:bg-[#1E3026]'
                          : 'border-[#DCE5DF] bg-[#FFFFFF] text-[#112219] hover:border-[#1B5E3A] hover:bg-[#EEF4F0] dark:border-[#24382D] dark:bg-[#14221B] dark:text-[#EDF4EF] dark:hover:border-[#34D399]'
                      }`}
                    >
                      {word}
                    </button>
                  );
                })}
              </div>

              {checkedState !== 'idle' && currentExercise.correctAnswer && (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-[#DCE5DF] bg-[#F7F9F7] px-3.5 py-2.5 text-xs dark:border-[#24382D] dark:bg-[#0D1612]">
                  <span className="text-[#52635A] dark:text-[#9BB0A3]">
                    How it sounds: <strong className="text-[#112219] dark:text-[#EDF4EF]">{currentExercise.howItSounds || currentExercise.correctAnswer}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      speakPhrase(currentExercise.correctAnswer || '', currentExercise.howItSounds)
                    }
                    className="inline-flex items-center gap-1 font-semibold text-[#1B5E3A] dark:text-[#34D399]"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Listen
                  </button>
                </div>
              )}

              {currentExercise.hint && (
                <p className="inline-flex items-center gap-1.5 text-xs text-[#52635A] dark:text-[#9BB0A3]">
                  <HelpCircle className="h-3.5 w-3.5 shrink-0" />
                  {currentExercise.hint}
                </p>
              )}
            </div>
          )}

          {/* Multiple Choice */}
          {currentExercise.type === 'multiple-choice' && currentExercise.options && (
            <div className="space-y-3">
              {currentExercise.options.map((opt) => {
                const isSelected = selectedOption === opt.id;
                let borderStyle = 'border-[#DCE5DF] bg-[#F7F9F7] dark:border-[#24382D] dark:bg-[#0D1612]';
                if (checkedState !== 'idle') {
                  if (opt.isCorrect) {
                    borderStyle = 'border-[#1B5E3A] bg-[#EEF4F0] dark:border-[#34D399] dark:bg-[#1B2D24]';
                  } else if (isSelected && !opt.isCorrect) {
                    borderStyle = 'border-[#DC2626] bg-[#FEF2F2] dark:border-[#F87171] dark:bg-[#2A1515]';
                  }
                } else if (isSelected) {
                  borderStyle = 'border-[#1B5E3A] bg-[#EEF4F0] dark:border-[#34D399] dark:bg-[#1B2D24]';
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={checkedState !== 'idle'}
                    onClick={() => setSelectedOption(opt.id)}
                    className={`flex w-full items-center justify-between rounded-xl border p-4 text-left text-base font-medium text-[#112219] transition-colors dark:text-[#EDF4EF] ${borderStyle}`}
                  >
                    <span>{opt.text}</span>
                    {checkedState !== 'idle' && opt.isCorrect && (
                      <CheckCircle2 className="h-5 w-5 text-[#1B5E3A] dark:text-[#34D399]" />
                    )}
                    {checkedState !== 'idle' && isSelected && !opt.isCorrect && (
                      <XCircle className="h-5 w-5 text-[#DC2626] dark:text-[#F87171]" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Typed Translation / Fill-in-Blank */}
          {(currentExercise.type === 'translation' || currentExercise.type === 'fill-blank') && (
            <div className="space-y-3">
              <input
                type="text"
                disabled={checkedState !== 'idle'}
                value={typedAnswer}
                onChange={(e) => setTypedAnswer(e.target.value)}
                placeholder="Type your answer here..."
                className="w-full rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] px-4 py-3 text-base text-[#112219] focus:border-[#1B5E3A] focus:outline-none dark:border-[#24382D] dark:bg-[#0D1612] dark:text-[#EDF4EF]"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-[#52635A] dark:text-[#9BB0A3]">
                  Quick letters (optional):
                </span>
                {SPECIAL_CHARS.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    disabled={checkedState !== 'idle'}
                    onClick={() => setTypedAnswer((prev) => prev + ch)}
                    className="rounded-md border border-[#DCE5DF] bg-[#F7F9F7] px-2.5 py-1 text-sm font-medium text-[#112219] hover:border-[#1B5E3A] dark:border-[#24382D] dark:bg-[#0D1612] dark:text-[#EDF4EF]"
                  >
                    {ch}
                  </button>
                ))}
              </div>
              {currentExercise.hint && (
                <p className="inline-flex items-center gap-1.5 text-xs text-[#52635A] dark:text-[#9BB0A3]">
                  <HelpCircle className="h-3.5 w-3.5" />
                  {currentExercise.hint}
                </p>
              )}
            </div>
          )}

          {/* Matching */}
          {currentExercise.type === 'matching' && currentExercise.pairs && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2.5">
                <p className="text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">
                  1. Tap a word
                </p>
                {currentExercise.pairs.map((p) => {
                  const chosenRight = matchedPairs[p.left];
                  const active = selectedLeft === p.left;
                  return (
                    <button
                      key={p.left}
                      type="button"
                      disabled={checkedState !== 'idle'}
                      onClick={() => handlePairTap('left', p.left)}
                      className={`flex w-full items-center justify-between rounded-xl border p-3.5 text-left text-sm font-semibold ${
                        active
                          ? 'border-[#1B5E3A] bg-[#EEF4F0] text-[#1B5E3A] dark:border-[#34D399] dark:bg-[#1B2D24] dark:text-[#34D399]'
                          : chosenRight
                            ? 'border-[#B45309]/50 bg-[#FEF9EE] text-[#112219] dark:border-[#FBBF24]/50 dark:bg-[#231B0E] dark:text-[#EDF4EF]'
                            : 'border-[#DCE5DF] bg-[#F7F9F7] text-[#112219] dark:border-[#24382D] dark:bg-[#0D1612] dark:text-[#EDF4EF]'
                      }`}
                    >
                      <span>{p.left}</span>
                      {chosenRight && (
                        <span className="text-xs font-normal text-[#52635A] dark:text-[#9BB0A3]">
                          → {chosenRight}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-medium text-[#52635A] dark:text-[#9BB0A3]">
                  2. Tap its meaning
                </p>
                {shuffledRightOptions.map((rightText) => {
                  const isAssigned = Object.values(matchedPairs).includes(rightText);
                  return (
                    <button
                      key={rightText}
                      type="button"
                      disabled={checkedState !== 'idle' || !selectedLeft}
                      onClick={() => handlePairTap('right', rightText)}
                      className={`w-full rounded-xl border p-3.5 text-left text-sm font-medium transition-colors ${
                        isAssigned
                          ? 'border-[#1B5E3A] bg-[#EEF4F0] text-[#1B5E3A] dark:border-[#34D399] dark:bg-[#1B2D24] dark:text-[#34D399]'
                          : selectedLeft
                            ? 'border-[#1B5E3A]/60 bg-[#FFFFFF] text-[#112219] hover:bg-[#EEF4F0] dark:border-[#34D399]/50 dark:bg-[#14221B] dark:text-[#EDF4EF]'
                            : 'border-[#DCE5DF] bg-[#F7F9F7] text-[#52635A] dark:border-[#24382D] dark:bg-[#0D1612] dark:text-[#9BB0A3]'
                      }`}
                    >
                      {rightText}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Feedback Banner */}
          {checkedState !== 'idle' && (
            <div
              className={`rounded-xl border p-4 ${
                checkedState === 'correct'
                  ? 'border-[#1B5E3A]/30 bg-[#EEF4F0] text-[#112219] dark:border-[#34D399]/30 dark:bg-[#1B2D24] dark:text-[#EDF4EF]'
                  : 'border-[#DC2626]/30 bg-[#FEF2F2] text-[#7F1D1D] dark:border-[#F87171]/30 dark:bg-[#2A1515] dark:text-[#FECACA]'
              }`}
            >
              <p className="text-sm font-semibold">
                {checkedState === 'correct'
                  ? 'Well done — Nua!'
                  : `Good try! Expected: ${results[results.length - 1]?.expectedAnswer}`}
              </p>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            {checkedState === 'idle' ? (
              <button
                type="button"
                disabled={!canCheck}
                onClick={handleCheckAnswer}
                className="rounded-lg bg-[#1B5E3A] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#154A2E] disabled:cursor-not-allowed disabled:opacity-45"
              >
                Check Answer
              </button>
            ) : (
              <button
                type="button"
                onClick={handleNextExercise}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1B5E3A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#154A2E]"
              >
                {exerciseIdx + 1 < activeLesson.exercises.length ? 'Next Question' : 'See Summary'}
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Stage 3: Summary & Review Mistakes */}
      {stage === 'summary' && (
        <div className="space-y-6 rounded-2xl border border-[#DCE5DF] bg-[#FFFFFF] p-6 sm:p-8 dark:border-[#24382D] dark:bg-[#14221B]">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#EEF4F0] text-[#1B5E3A] dark:bg-[#1B2D24] dark:text-[#34D399]">
                <Award className="h-6 w-6" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#112219] dark:text-[#EDF4EF]">
                  Nua! Lesson Complete
                </h2>
                <p className="text-sm text-[#52635A] dark:text-[#9BB0A3]">
                  {activeLesson.title} · {results.filter((r) => r.isCorrect).length} of{' '}
                  {Math.max(1, results.length)} answered right
                </p>
              </div>
            </div>

            <div className="font-mono-num text-3xl font-semibold text-[#1B5E3A] dark:text-[#34D399]">
              {results.length > 0
                ? `${Math.round((results.filter((r) => r.isCorrect).length / results.length) * 100)}%`
                : '100%'}
            </div>
          </div>

          {results.some((r) => !r.isCorrect) && (
            <div className="border-t border-[#DCE5DF] pt-4 dark:border-[#24382D]">
              <button
                type="button"
                onClick={() => setShowMistakes((prev) => !prev)}
                className="text-sm font-semibold text-[#B45309] underline underline-offset-4 dark:text-[#FBBF24]"
              >
                {showMistakes ? 'Hide Mistake Review' : 'Review Questions You Missed'}
              </button>

              {showMistakes && (
                <div className="mt-4 space-y-3">
                  {results
                    .filter((r) => !r.isCorrect)
                    .map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] p-4 text-sm dark:border-[#24382D] dark:bg-[#0D1612]"
                      >
                        <p className="font-semibold text-[#112219] dark:text-[#EDF4EF]">
                          {item.exercise.prompt}
                        </p>
                        <p className="mt-1 text-[#DC2626] dark:text-[#F87171]">
                          Your answer: {item.userAnswer || '—'}
                        </p>
                        <p className="mt-0.5 font-medium text-[#1B5E3A] dark:text-[#34D399]">
                          Natural answer: {item.expectedAnswer}
                        </p>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => resetLessonRunner(activeLesson)}
              className="inline-flex items-center gap-2 rounded-lg border border-[#DCE5DF] px-4 py-2.5 text-sm font-medium text-[#112219] hover:bg-[#F7F9F7] dark:border-[#24382D] dark:text-[#EDF4EF] dark:hover:bg-[#1B2D24]"
            >
              <RotateCcw className="h-4 w-4" />
              Practice Again
            </button>
            <button
              type="button"
              onClick={() => onSelectLesson(null)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1B5E3A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#154A2E]"
            >
              Return to All Lessons
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
