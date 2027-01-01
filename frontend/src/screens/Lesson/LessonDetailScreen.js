import React, { useState, useEffect, useRef, useContext } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator,
  Animated, StatusBar,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons, FontAwesome5, Ionicons } from '@expo/vector-icons';
import haptics from '../../utils/haptics';
import { lessonAPI, audioAPI } from '../../services/api';
import { LanguageContext } from '../../context/LanguageContext';
import { HealthContext } from '../../context/HealthContext';
import { ThemeContext, lightTheme } from '../../context/ThemeContext';
import { useExerciseEngine } from '../../context/ExerciseEngineContext';
import KeyboardAvoidingWrapper from '../../components/KeyboardAvoidingWrapper';
import MultipleChoice from '../../components/exercise/MultipleChoice';
import Translation from '../../components/exercise/Translation';
import FillBlank from '../../components/exercise/FillBlank';
import Matching from '../../components/exercise/Matching';
import Reorder from '../../components/exercise/Reorder';
import {
  ListeningRenderer,
  SpeakingRenderer,
  ImageSelectionRenderer,
} from '../../components/exercise/ExerciseDispatcher';
import PronunciationGuideModal from '../../components/PronunciationGuideModal';
import { toText, toOptionLabel, normalizeAnswer, normalizeDialect } from '../../utils/localizedText';

const LessonDetailScreen = ({ route, navigation }) => {
  const { lessonId } = route?.params || {};
  const { health = 5, deduct } = useContext(HealthContext) || {};
  const { loadExercise } = useExerciseEngine();
  const { activeLanguage } = useContext(LanguageContext) || {};
  const { theme = lightTheme } = useContext(ThemeContext) || {};

  const [lesson, setLesson] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [syncError, setSyncError] = useState('');
  const [timeSpent, setTimeSpent] = useState(0);
  const [currentExerciseIndex, setCurrentExerciseIndex] = useState(0);
  const [userAnswers, setUserAnswers] = useState({});
  const userAnswersRef = useRef({});
  const [selectedOption, setSelectedOption] = useState(null);
  const [isLearningMode, setIsLearningMode] = useState(true);
  const [feedbackBanner, setFeedbackBanner] = useState(null); // { isCorrect, title, detail }
  const [guideVisible, setGuideVisible] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(30)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;
  const timerRef = useRef(null);
  const completingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchLesson();
    startTimer();
    userAnswersRef.current = {};
    return () => clearInterval(timerRef.current);
  }, [lessonId]);

  useEffect(() => {
    if (lesson?.exercises?.[currentExerciseIndex]) {
      loadExercise(lesson.exercises[currentExerciseIndex]);
    }
  }, [lesson, currentExerciseIndex]);

  const startTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setTimeSpent(0);
    timerRef.current = setInterval(() => setTimeSpent((t) => t + 1), 1000);
  };

  const fetchLesson = async () => {
    try {
      setLoading(true);
      setLoadError('');
      const response = await lessonAPI.getById(lessonId);
      const data = response?.data?.data || response?.data;
      if (!data) throw new Error('Invalid response format');
      setLesson(data);
      Animated.parallel([
        Animated.timing(fadeAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.spring(slideAnim, { toValue: 0, friction: 8, useNativeDriver: true }),
      ]).start();
    } catch (error) {
      setLoadError(error?.message || 'Failed to load lesson. Check your connection and retry.');
    } finally {
      setLoading(false);
    }
  };

  const getCorrectAnswerString = (exercise) => {
    if (!exercise) return '';
    if (Array.isArray(exercise.correctOrder) && exercise.correctOrder.length > 0) {
      return exercise.correctOrder.join(' ');
    }
    const correctOpt = exercise.options?.find((o) => o.isCorrect);
    if (correctOpt) return toOptionLabel(correctOpt);
    const ca = exercise.correctAnswer;
    if (!ca) return '';
    return toText(ca, '');
  };

  const recordAnswer = (answer, isCorrect, detailText = '') => {
    const exercise = lesson?.exercises?.[currentExerciseIndex];
    userAnswersRef.current[currentExerciseIndex] = { answer, correct: isCorrect };
    setUserAnswers({ ...userAnswersRef.current });

    if (isCorrect === true) {
      haptics.notificationSuccess();
      setFeedbackBanner({
        isCorrect: true,
        title: 'Correct!',
        detail: detailText || 'Great job — keep going!',
      });
    } else if (isCorrect === false) {
      haptics.notificationError();
      if (typeof deduct === 'function') deduct();
      const expected = getCorrectAnswerString(exercise);
      setFeedbackBanner({
        isCorrect: false,
        title: 'Not quite',
        detail: detailText || (expected ? `Correct answer: ${expected}` : 'Review this item after the lesson.'),
      });
    } else {
      // Ungraded self-practice (e.g. speaking/listening missing native audio)
      setFeedbackBanner({
        isCorrect: null,
        title: 'Practice logged (ungraded)',
        detail: detailText || 'Native audio is not recorded yet, so no grade was faked.',
      });
    }
  };

  const nextExercise = () => {
    setFeedbackBanner(null);
    const nextIndex = currentExerciseIndex + 1;
    if (lesson?.exercises && nextIndex < lesson.exercises.length) {
      setCurrentExerciseIndex(nextIndex);
      setSelectedOption(null);
      const newProgress = ((nextIndex + 1) / lesson.exercises.length) * 100;
      Animated.timing(progressAnim, { toValue: newProgress, duration: 350, useNativeDriver: false }).start();
    } else {
      completeLesson();
    }
  };

  const completeLesson = async () => {
    if (completingRef.current) return;
    completingRef.current = true;
    setSubmitting(true);
    const currentAnswers = userAnswersRef.current;
    const exercises = lesson?.exercises || [];
    const gradedIndices = exercises
      .map((ex, i) => ({ ex, i, ans: currentAnswers[i] }))
      .filter(({ ans }) => ans && ans.correct !== null && ans.correct !== undefined);
    const totalGraded = gradedIndices.length > 0 ? gradedIndices.length : Math.max(1, exercises.length);
    const totalCorrect = gradedIndices.filter(({ ans }) => ans.correct === true).length;
    const calculatedScore = Math.round((totalCorrect / totalGraded) * 100);

    const answersArray = exercises.map((_, i) => ({
      exerciseIndex: String(i),
      answer: currentAnswers[i]?.answer ?? null,
      correct: currentAnswers[i]?.correct === true,
    }));

    const mistakesArray = exercises
      .map((ex, i) => {
        const ans = currentAnswers[i];
        if (ans && ans.correct === false) {
          return {
            question: toText(ex.question || ex.prompt || ex.instruction, `Exercise ${i + 1}`),
            correctAnswer: getCorrectAnswerString(ex) || 'N/A',
            explanation: toText(ex.explanation || ex.wordOrderTip || ex.culturalNote, 'Review this word or grammar tip.'),
            dialect: normalizeDialect(ex.dialect || lesson?.dialect),
          };
        }
        return null;
      })
      .filter(Boolean);

    const payload = {
      score: calculatedScore,
      timeSpent,
      responses: answersArray,
      startedAt: new Date(Date.now() - timeSpent * 1000).toISOString(),
      completedAt: new Date().toISOString(),
    };

    try {
      setSyncError('');
      const response = await lessonAPI.complete(lessonId, payload);
      const resultData = response?.data?.data || response?.data || {};
      navigation.navigate('Result', {
        score: calculatedScore,
        rewards: resultData.rewards || { pointsEarned: 0, experienceEarned: 0 },
        statistics: resultData.statistics || { score: calculatedScore, timeSpent },
        feedback: resultData.feedback || ['Lesson completed!'],
        mistakes: mistakesArray,
        nextLesson: resultData.nextLesson || null,
        dialect: normalizeDialect(lesson?.dialect),
      });
    } catch (error) {
      setSyncError(`Your score was ${calculatedScore}%, but syncing failed: ${error?.message || 'Network error'}.`);
    } finally {
      completingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleOpenUpload = (exerciseOrVocab) => {
    navigation.navigate('SpeakerUpload', {
      wordId: exerciseOrVocab?.wordId || exerciseOrVocab?.id || '',
      word: toText(exerciseOrVocab?.word || exerciseOrVocab?.correctAnswer || ''),
      english: toText(exerciseOrVocab?.english || ''),
      lang: lesson?.lang || activeLanguage?.code || 'IZON',
      dialect: normalizeDialect(exerciseOrVocab?.dialect || lesson?.dialect) || '',
    });
  };

  const handleRequestAudio = async (exerciseOrVocab) => {
    await audioAPI.requestAudio({
      wordId: exerciseOrVocab?.wordId || exerciseOrVocab?.id || '',
      word: toText(exerciseOrVocab?.word || exerciseOrVocab?.correctAnswer || ''),
      lang: lesson?.lang || activeLanguage?.code || 'IZON',
    });
  };

  const handleMultipleChoice = (optionId) => {
    if (feedbackBanner) return;
    if (health <= 0) {
      setFeedbackBanner({
        isCorrect: false,
        title: 'Out of Hearts',
        detail: 'Visit Practice to regain hearts, or continue reviewing this lesson.',
      });
      return;
    }
    const exercise = lesson.exercises[currentExerciseIndex];
    const selectedOptionObj = exercise.options?.find((opt) => String(opt.id) === String(optionId));
    const isCorrect =
      selectedOptionObj?.isCorrect === true ||
      normalizeAnswer(toOptionLabel(selectedOptionObj)) === normalizeAnswer(getCorrectAnswerString(exercise));
    setSelectedOption(optionId);
    recordAnswer(optionId, isCorrect);
  };

  const handleTranslationInternal = (input) => {
    if (feedbackBanner) return;
    const exercise = lesson.exercises[currentExerciseIndex];
    const correctStr = getCorrectAnswerString(exercise);
    const isCorrect = normalizeAnswer(input) === normalizeAnswer(correctStr);
    recordAnswer(input, isCorrect);
  };

  const handleFillBlankInternal = (input) => {
    if (feedbackBanner) return;
    const exercise = lesson.exercises[currentExerciseIndex];
    const correctStr = getCorrectAnswerString(exercise);
    const isCorrect = normalizeAnswer(input) === normalizeAnswer(correctStr);
    recordAnswer(input, isCorrect);
  };

  const handleReorderInternal = (orderedWords) => {
    if (feedbackBanner) return;
    const exercise = lesson.exercises[currentExerciseIndex];
    const expected = getCorrectAnswerString(exercise);
    const submitted = Array.isArray(orderedWords) ? orderedWords.join(' ') : String(orderedWords || '');
    const isCorrect = normalizeAnswer(submitted) === normalizeAnswer(expected);
    recordAnswer(submitted, isCorrect);
  };

  const handleMatchingInternal = (matchesObj, isCorrectFlag) => {
    if (feedbackBanner) return;
    const exercise = lesson.exercises[currentExerciseIndex];
    let isCorrect = isCorrectFlag;
    if (typeof isCorrect !== 'boolean' && Array.isArray(exercise.matchingPairs)) {
      const count = exercise.matchingPairs.filter((p) => matchesObj?.[p.left.id] === p.right.id).length;
      isCorrect = count === exercise.matchingPairs.length;
    }
    recordAnswer(matchesObj, Boolean(isCorrect), isCorrect ? 'All pairs matched!' : 'Some pairs did not match.');
  };

  const getLevelColor = () => {
    switch (lesson?.level) {
      case 'beginner': return ['#4CAF50', '#2E7D32'];
      case 'intermediate': return ['#FF9800', '#F57C00'];
      case 'advanced': return ['#F44336', '#C62828'];
      default: return ['#2196F3', '#1565C0'];
    }
  };

  const lessonDialect = normalizeDialect(lesson?.dialect);
  const currentExercise = lesson?.exercises?.[currentExerciseIndex];
  const currentHighlight = toText(currentExercise?.word || currentExercise?.correctAnswer || lesson?.title || '');

  const renderLearningContent = () => {
    const content = lesson?.content || {};
    const proverb = content.proverb || lesson?.proverb;
    const wordOrderTip = content.wordOrderTip || lesson?.wordOrderTip;

    return (
      <KeyboardAvoidingWrapper style={styles.content}>
        <Animated.View style={[styles.exerciseWrapper, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
          <View style={styles.quickToolsRow}>
            {lessonDialect ? (
              <View style={styles.dialectPill}>
                <Text style={styles.dialectPillText}>Dialect: {lessonDialect}</Text>
              </View>
            ) : null}
            <TouchableOpacity style={styles.guidePill} onPress={() => setGuideVisible(true)}>
              <MaterialIcons name="menu-book" size={16} color="#1B5E20" />
              <Text style={styles.guidePillText}>Pronunciation Guide</Text>
            </TouchableOpacity>
          </View>

          {wordOrderTip ? (
            <View style={[styles.contentCard, styles.tipCard]}>
              <View style={styles.cardHeader}>
                <MaterialIcons name="lightbulb-outline" size={20} color="#B45309" />
                <Text style={styles.tipTitle}>Word Order Tip</Text>
              </View>
              <Text style={styles.tipBody}>{toText(wordOrderTip)}</Text>
            </View>
          ) : null}

          {content?.vocabulary?.length > 0 && (
            <View style={[styles.contentCard, { backgroundColor: theme.card }]}>
              <View style={styles.cardHeader}>
                <MaterialIcons name="list" size={20} color="#4CAF50" />
                <Text style={styles.cardTitle}>Vocabulary</Text>
              </View>
              {content.vocabulary.map((vocab, i) => {
                const word = vocab.wordId || vocab;
                const nativeText = toText(word.izonWord || word.word || word.izon);
                const englishText = toText(word.englishTranslation || word.english);
                const howItSounds = toText(word.howItSounds || word.pronunciation);
                const vDialect = normalizeDialect(word.dialect);
                if (!nativeText && !englishText) return null;
                return (
                  <View key={word.id || i} style={styles.exampleRow}>
                    <View style={styles.vocabTopRow}>
                      <Text style={styles.izonText}>{nativeText}</Text>
                      {vDialect ? (
                        <View style={styles.miniDialectBadge}>
                          <Text style={styles.miniDialectText}>{vDialect}</Text>
                        </View>
                      ) : null}
                      {!word.audioAvailable ? (
                        <TouchableOpacity
                          style={styles.uploadMiniBtn}
                          onPress={() => handleOpenUpload(word)}
                        >
                          <MaterialIcons name="mic" size={13} color="#1B5E20" />
                          <Text style={styles.uploadMiniText}>Record</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                    <Text style={[styles.englishText, { color: theme.subText }]}>{englishText}</Text>
                    {howItSounds ? <Text style={styles.soundHint}>Say: “{howItSounds}”</Text> : null}
                  </View>
                );
              })}
            </View>
          )}

          {proverb ? (
            <View style={[styles.contentCard, styles.proverbCard]}>
              <View style={styles.cardHeader}>
                <FontAwesome5 name="scroll" size={16} color="#1B5E20" />
                <Text style={styles.cardTitle}>Lesson Proverb</Text>
              </View>
              <Text style={styles.proverbNative}>“{toText(proverb.native)}”</Text>
              {proverb.howItSounds ? <Text style={styles.soundHint}>Say: {toText(proverb.howItSounds)}</Text> : null}
              <Text style={styles.cultureText}>{toText(proverb.meaning)}</Text>
            </View>
          ) : null}

          {content?.grammar?.length > 0 && content.grammar.map((item, i) => (
            <View key={i} style={[styles.contentCard, { backgroundColor: theme.card }]}>
              <View style={styles.cardHeader}>
                <Ionicons name="book" size={20} color="#4CAF50" />
                <Text style={styles.cardTitle}>{toText(item?.title)}</Text>
              </View>
              <Text style={styles.cardText}>{toText(item?.explanation)}</Text>
            </View>
          ))}

          {content?.examples?.length > 0 && (
            <View style={[styles.contentCard, { backgroundColor: theme.card }]}>
              <View style={styles.cardHeader}>
                <MaterialIcons name="translate" size={20} color="#2196F3" />
                <Text style={styles.cardTitle}>Sentence Examples</Text>
              </View>
              {content.examples.map((ex, i) => (
                <View key={i} style={styles.exampleRow}>
                  <Text style={styles.izonText}>{toText(ex?.izon || ex?.native)}</Text>
                  <Text style={[styles.englishText, { color: theme.subText }]}>{toText(ex?.english)}</Text>
                  {ex?.howItSounds ? <Text style={styles.soundHint}>Say: {toText(ex.howItSounds)}</Text> : null}
                </View>
              ))}
            </View>
          )}

          {content?.culturalNotes?.length > 0 && content.culturalNotes.map((note, i) => (
            <View key={i} style={[styles.contentCard, styles.cultureCard]}>
              <View style={styles.cardHeader}>
                <FontAwesome5 name="landmark" size={18} color="#FF9800" />
                <Text style={styles.cardTitle}>{toText(note?.title, 'Cultural Note')}</Text>
              </View>
              <Text style={styles.cultureText}>{toText(note?.content || note)}</Text>
            </View>
          ))}

          <TouchableOpacity
            style={styles.startQuizButton}
            onPress={() => {
              setIsLearningMode(false);
              setCurrentExerciseIndex(0);
              setFeedbackBanner(null);
            }}
          >
            <Text style={styles.startQuizText}>Ready to Practice? Start Quiz</Text>
            <MaterialIcons name="arrow-forward" size={20} color="#fff" />
          </TouchableOpacity>
        </Animated.View>
      </KeyboardAvoidingWrapper>
    );
  };

  const renderExercise = () => {
    if (!currentExercise) return null;
    const isDisabled = Boolean(feedbackBanner);

    switch (currentExercise.type) {
      case 'multiple-choice':
      case 'dialogue':
      case 'select-translation':
        return (
          <MultipleChoice
            exercise={currentExercise}
            onSelect={handleMultipleChoice}
            selectedOption={selectedOption}
            disabled={isDisabled}
          />
        );
      case 'translation':
      case 'type-translation':
        return (
          <Translation
            exercise={currentExercise}
            onSubmit={handleTranslationInternal}
            disabled={isDisabled}
          />
        );
      case 'fill-blank':
        return (
          <FillBlank
            exercise={currentExercise}
            onSubmit={handleFillBlankInternal}
            disabled={isDisabled}
          />
        );
      case 'matching':
        return (
          <Matching
            exercise={currentExercise}
            onSubmit={handleMatchingInternal}
            disabled={isDisabled}
          />
        );
      case 'reorder':
      case 'word-bank':
      case 'sentence-builder':
        return (
          <Reorder
            exercise={currentExercise}
            onSubmit={handleReorderInternal}
            disabled={isDisabled}
          />
        );
      case 'listening':
        return (
          <ListeningRenderer
            exercise={currentExercise}
            disabled={isDisabled}
            onGuidePress={() => setGuideVisible(true)}
            onUploadPress={() => handleOpenUpload(currentExercise)}
            onRequestPress={() => handleRequestAudio(currentExercise)}
            onComplete={(ok, val, detailText) => recordAnswer(val, ok, detailText)}
          />
        );
      case 'speaking':
      case 'pronunciation':
        return (
          <SpeakingRenderer
            exercise={currentExercise}
            disabled={isDisabled}
            onGuidePress={() => setGuideVisible(true)}
            onUploadPress={() => handleOpenUpload(currentExercise)}
            onRequestPress={() => handleRequestAudio(currentExercise)}
            onComplete={(ok, val) => recordAnswer(val, ok)}
          />
        );
      case 'image-selection':
        return (
          <ImageSelectionRenderer
            exercise={currentExercise}
            disabled={isDisabled}
            onComplete={(ok, val) => recordAnswer(val, ok)}
          />
        );
      default:
        return (
          <MultipleChoice
            exercise={currentExercise}
            onSelect={handleMultipleChoice}
            selectedOption={selectedOption}
            disabled={isDisabled}
          />
        );
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#4CAF50" />
      </View>
    );
  }

  if (!lesson) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.cardText}>{loadError || 'No lesson content is available yet.'}</Text>
        <TouchableOpacity onPress={fetchLesson} style={styles.retryBtn}>
          <Text style={styles.retryButtonText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle="light-content" />
      <LinearGradient colors={getLevelColor()} style={styles.header}>
        <View style={styles.headerTopRow}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <MaterialIcons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {isLearningMode ? 'Learn' : `Quiz ${currentExerciseIndex + 1}/${lesson.exercises?.length || 1}`}: {toText(lesson?.title)}
          </Text>
          <TouchableOpacity onPress={() => setGuideVisible(true)} style={styles.backBtn}>
            <MaterialIcons name="menu-book" size={22} color="#fff" />
          </TouchableOpacity>
        </View>
        {!isLearningMode && (
          <View style={styles.progressBarContainer}>
            <Animated.View
              style={[
                styles.progressBar,
                { width: progressAnim.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) },
              ]}
            />
          </View>
        )}
      </LinearGradient>

      {isLearningMode ? (
        renderLearningContent()
      ) : (
        <ScrollView contentContainerStyle={styles.quizScroll}>
          <View style={styles.quickToolsRow}>
            {normalizeDialect(currentExercise?.dialect || lessonDialect) ? (
              <View style={styles.dialectPill}>
                <Text style={styles.dialectPillText}>
                  {normalizeDialect(currentExercise?.dialect || lessonDialect)}
                </Text>
              </View>
            ) : null}
            <TouchableOpacity style={styles.guidePill} onPress={() => setGuideVisible(true)}>
              <MaterialIcons name="menu-book" size={15} color="#1B5E20" />
              <Text style={styles.guidePillText}>Pronunciation Guide</Text>
            </TouchableOpacity>
            {!currentExercise?.audioAvailable ? (
              <TouchableOpacity
                style={styles.uploadMiniBtn}
                onPress={() => handleOpenUpload(currentExercise)}
              >
                <MaterialIcons name="mic" size={14} color="#1B5E20" />
                <Text style={styles.uploadMiniText}>Upload Audio</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {renderExercise()}

          {currentExercise?.wordOrderTip && !feedbackBanner ? (
            <View style={styles.inlineTipCard}>
              <Text style={styles.inlineTipText}>💡 {toText(currentExercise.wordOrderTip)}</Text>
            </View>
          ) : null}

          {syncError ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{syncError}</Text>
              <TouchableOpacity onPress={completeLesson} style={styles.retryBtn}>
                <Text style={styles.retryButtonText}>Retry Save</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {feedbackBanner ? (
            <View
              style={[
                styles.feedbackBanner,
                feedbackBanner.isCorrect === true && styles.feedbackCorrect,
                feedbackBanner.isCorrect === false && styles.feedbackWrong,
                feedbackBanner.isCorrect === null && styles.feedbackNeutral,
              ]}
            >
              <Text style={styles.feedbackTitle}>{feedbackBanner.title}</Text>
              <Text style={styles.feedbackDetail}>{feedbackBanner.detail}</Text>
              <TouchableOpacity style={styles.continueBtn} onPress={nextExercise} disabled={submitting}>
                <Text style={styles.continueBtnText}>
                  {submitting
                    ? 'Saving...'
                    : currentExerciseIndex + 1 < (lesson.exercises?.length || 0)
                      ? 'Continue'
                      : 'Finish Lesson'}
                </Text>
                <MaterialIcons name="arrow-forward" size={18} color="#fff" />
              </TouchableOpacity>
            </View>
          ) : null}
        </ScrollView>
      )}

      <PronunciationGuideModal
        visible={guideVisible}
        onClose={() => setGuideVisible(false)}
        highlightText={currentHighlight}
        language={lesson?.lang || activeLanguage?.code || 'IZON'}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  header: { paddingTop: 46, paddingBottom: 16, paddingHorizontal: 14, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  headerTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  backBtn: { padding: 6 },
  headerTitle: { flex: 1, fontSize: 17, fontWeight: 'bold', color: '#fff', textAlign: 'center' },
  progressBarContainer: { height: 6, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 3, marginTop: 12 },
  progressBar: { height: '100%', backgroundColor: '#FFD700', borderRadius: 3 },
  content: { flex: 1 },
  exerciseWrapper: { padding: 16 },
  quizScroll: { padding: 14, paddingBottom: 40 },
  quickToolsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12, paddingHorizontal: 4 },
  dialectPill: { backgroundColor: '#E8F5E9', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  dialectPillText: { color: '#1B5E20', fontSize: 12, fontWeight: '700' },
  guidePill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F0FDF4', borderWidth: 1, borderColor: '#86EFAC', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  guidePillText: { color: '#1B5E20', fontSize: 12, fontWeight: '700' },
  uploadMiniBtn: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#FEF3C7', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10 },
  uploadMiniText: { color: '#92400E', fontSize: 11, fontWeight: '700' },
  contentCard: { borderRadius: 14, padding: 16, marginBottom: 14, elevation: 2 },
  tipCard: { backgroundColor: '#FFFBEB', borderLeftWidth: 4, borderLeftColor: '#F59E0B' },
  tipTitle: { fontSize: 15, fontWeight: '700', color: '#92400E' },
  tipBody: { fontSize: 14, color: '#78350F', lineHeight: 20 },
  proverbCard: { backgroundColor: '#F0FDF4', borderLeftWidth: 4, borderLeftColor: '#1B5E20' },
  proverbNative: { fontSize: 17, fontWeight: '700', color: '#14532D', marginBottom: 4 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, gap: 8 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: '#2E7D32' },
  cardText: { fontSize: 15, lineHeight: 22, color: '#444' },
  exampleRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  vocabTopRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  izonText: { fontSize: 17, fontWeight: 'bold', color: '#1a4c2e' },
  miniDialectBadge: { backgroundColor: '#E8F5E9', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 },
  miniDialectText: { fontSize: 10, fontWeight: '700', color: '#1B5E20' },
  englishText: { fontSize: 14, marginTop: 2 },
  soundHint: { fontSize: 12, color: '#B45309', marginTop: 2, fontWeight: '600' },
  cultureCard: { backgroundColor: '#FFF8E1', borderLeftWidth: 4, borderLeftColor: '#FF9800' },
  cultureText: { fontSize: 14, color: '#5D4037', lineHeight: 20 },
  startQuizButton: { backgroundColor: '#2E7D32', flexDirection: 'row', justifyContent: 'center', alignItems: 'center', padding: 16, borderRadius: 12, marginTop: 8, gap: 10 },
  startQuizText: { color: '#fff', fontSize: 17, fontWeight: 'bold' },
  inlineTipCard: { backgroundColor: '#FFFBEB', borderRadius: 10, padding: 12, marginTop: 8, marginHorizontal: 14 },
  inlineTipText: { fontSize: 13, color: '#78350F' },
  feedbackBanner: { marginTop: 14, marginHorizontal: 12, padding: 16, borderRadius: 14, borderWidth: 1.5, gap: 6 },
  feedbackCorrect: { backgroundColor: '#ECFDF5', borderColor: '#10B981' },
  feedbackWrong: { backgroundColor: '#FEF2F2', borderColor: '#EF4444' },
  feedbackNeutral: { backgroundColor: '#FFFBEB', borderColor: '#F59E0B' },
  feedbackTitle: { fontSize: 17, fontWeight: '800', color: '#111827' },
  feedbackDetail: { fontSize: 14, color: '#374151', lineHeight: 20 },
  continueBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#1B5E20', paddingVertical: 12, borderRadius: 10, marginTop: 6 },
  continueBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  errorBanner: { margin: 14, padding: 12, borderRadius: 10, backgroundColor: '#FEF2F2', gap: 8 },
  errorBannerText: { color: '#991B1B', fontSize: 13 },
  retryBtn: { backgroundColor: '#2E7D32', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, alignSelf: 'center', marginTop: 6 },
  retryButtonText: { color: '#fff', fontWeight: 'bold' },
});

export default LessonDetailScreen;
