import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { MaterialIcons as Icon } from '@expo/vector-icons';
import { useExerciseEngine } from '../../context/ExerciseEngineContext';
import { useAudioRecorder } from '../../hooks/useAudioRecorder';
import MultipleChoiceRenderer from './renderers/MultipleChoiceRenderer';
import FillBlank from './FillBlank';
import Reorder from './Reorder';
import Translation from './Translation';
import Matching from './Matching';
import AudioPlayer from '../AudioPlayer';
import PronunciationGuideModal from '../PronunciationGuideModal';
import { toText, toOptionLabel, normalizeAnswer, normalizeDialect } from '../../utils/localizedText';

const checkTextMatch = (userVal, correctVal) => {
  const u = normalizeAnswer(Array.isArray(userVal) ? userVal.join(' ') : userVal);
  const c = normalizeAnswer(Array.isArray(correctVal) ? correctVal.join(' ') : correctVal);
  if (!u || !c) return false;
  return u === c;
};

const AudioFallbackControls = ({ exercise, onGuidePress, onUploadPress, onRequestPress }) => {
  const hasAudio = Boolean(exercise?.audioUrl && String(exercise.audioUrl).trim());
  const dialect = normalizeDialect(exercise?.dialect);

  return (
    <View style={styles.audioBox}>
      <AudioPlayer
        audioUrl={hasAudio ? exercise.audioUrl : null}
        word={toText(exercise?.word || exercise?.targetWord || exercise?.correctAnswer || '')}
        pronunciation={toText(exercise?.howItSounds || exercise?.pronunciation || '')}
        dialect={dialect}
        onGuidePress={onGuidePress}
        onUploadPress={onUploadPress}
        onRequestPress={onRequestPress}
        showControls={hasAudio}
      />
    </View>
  );
};

export const TranslationRenderer = ({ exercise, onComplete, disabled }) => (
  <Translation
    exercise={exercise}
    disabled={disabled}
    onSubmit={(val) => {
      const correct = checkTextMatch(val, exercise?.correctAnswer || exercise?.answer);
      onComplete(correct, val);
    }}
  />
);

export const FillBlankRenderer = ({ exercise, onComplete, disabled }) => (
  <FillBlank
    exercise={exercise}
    disabled={disabled}
    onSubmit={(val) => {
      const correct = checkTextMatch(val, exercise?.correctAnswer || exercise?.answer);
      onComplete(correct, val);
    }}
  />
);

export const ReorderRenderer = ({ exercise, onComplete, disabled }) => (
  <Reorder
    exercise={exercise}
    disabled={disabled}
    onSubmit={(selectedArr) => {
      const expected = exercise?.correctOrder
        ? exercise.correctOrder.join(' ')
        : toText(exercise?.correctAnswer || '');
      const correct = checkTextMatch(selectedArr, expected);
      onComplete(correct, selectedArr.join(' '));
    }}
  />
);

export const MatchingRenderer = ({ exercise, onComplete, disabled }) => (
  <Matching
    exercise={exercise}
    disabled={disabled}
    onSubmit={(pairsObj, isCorrect) => {
      onComplete(Boolean(isCorrect), pairsObj);
    }}
  />
);

export const ListeningRenderer = ({
  exercise,
  onComplete,
  disabled,
  onGuidePress,
  onUploadPress,
  onRequestPress,
}) => {
  const [selected, setSelected] = useState(null);
  const hasAudio = Boolean(exercise?.audioUrl && String(exercise.audioUrl).trim());
  const options = Array.isArray(exercise?.options) ? exercise.options : [];
  const exerciseKey = exercise?.id || exercise?._id || toText(exercise?.question);

  useEffect(() => {
    setSelected(null);
  }, [exerciseKey]);

  const handleChoose = (opt) => {
    if (disabled) return;
    setSelected(opt);
    const label = toOptionLabel(opt);
    const isCorrect =
      opt?.isCorrect === true || checkTextMatch(label, exercise?.correctAnswer || exercise?.answer);
    const scenarioDetail = toText(
      opt?.tip || exercise?.scenarioFeedback || exercise?.culturalNote || ''
    );
    onComplete(isCorrect, label, scenarioDetail);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{toText(exercise?.question || exercise?.prompt || 'Listen and choose:')}</Text>
      {exercise?.scenarioContext ? (
        <View style={styles.noAudioNotice}>
          <Icon name="place" size={16} color="#92400E" />
          <Text style={styles.noAudioText}>{toText(exercise.scenarioContext)}</Text>
        </View>
      ) : null}
      <AudioFallbackControls
        exercise={exercise}
        onGuidePress={onGuidePress}
        onUploadPress={onUploadPress}
        onRequestPress={onRequestPress}
      />

      {!hasAudio ? (
        <View style={styles.noAudioNotice}>
          <Icon name="info-outline" size={16} color="#92400E" />
          <Text style={styles.noAudioText}>
            Native audio is not approved yet for this greeting. You can still complete the text scenario below — no audio score is faked.
          </Text>
        </View>
      ) : null}

      {options.length > 0 ? (
        <View style={styles.optionsList}>
          {options.map((opt, idx) => {
            const label = toOptionLabel(opt);
            const active = selected === opt;
            return (
              <TouchableOpacity
                key={opt?.id || idx}
                style={[styles.optionCard, active && styles.optionCardActive]}
                onPress={() => handleChoose(opt)}
                disabled={disabled}
              >
                <Text style={styles.optionText}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : (
        <TouchableOpacity
          style={styles.skipPracticeBtn}
          onPress={() => onComplete(null, 'audio-missing-skipped')}
          disabled={disabled}
        >
          <Text style={styles.skipPracticeText}>Continue (audio pending recording)</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

export const SpeakingRenderer = ({
  exercise,
  onComplete,
  disabled,
  onGuidePress,
  onUploadPress,
  onRequestPress,
}) => {
  const { startRecording, stopRecording, isRecording } = useAudioRecorder();
  const [recordedUri, setRecordedUri] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const hasAudio = Boolean(exercise?.audioUrl && String(exercise.audioUrl).trim());
  const target = toText(exercise?.word || exercise?.targetWord || exercise?.correctAnswer || exercise?.question);

  const handleToggleRecord = async () => {
    try {
      setErrorMsg('');
      if (isRecording) {
        const uri = await stopRecording();
        setRecordedUri(uri || 'recorded');
      } else {
        await startRecording();
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Microphone unavailable on this device.');
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Speak this phrase aloud:</Text>
      <Text style={styles.targetPhrase}>{target}</Text>
      {exercise?.howItSounds ? (
        <Text style={styles.phonetic}>Say it like: “{toText(exercise.howItSounds)}”</Text>
      ) : null}

      <AudioFallbackControls
        exercise={exercise}
        onGuidePress={onGuidePress}
        onUploadPress={onUploadPress}
        onRequestPress={onRequestPress}
      />

      <TouchableOpacity
        style={[styles.recordBtn, isRecording && styles.recordBtnActive]}
        onPress={handleToggleRecord}
        disabled={disabled}
      >
        <Icon name={isRecording ? 'stop' : 'mic'} size={20} color="#fff" />
        <Text style={styles.recordBtnText}>
          {isRecording ? 'Stop Recording' : recordedUri ? 'Record Again' : 'Practice Speaking'}
        </Text>
      </TouchableOpacity>

      {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

      {!hasAudio ? (
        <View style={styles.noAudioNotice}>
          <Icon name="info-outline" size={16} color="#92400E" />
          <Text style={styles.noAudioText}>
            Native reference audio is not uploaded yet, so we do not fake automatic speaking grading. Use the Pronunciation Guide and submit a recording if you speak this language.
          </Text>
        </View>
      ) : null}

      <View style={styles.speakingFooter}>
        <TouchableOpacity
          style={styles.selfConfirmBtn}
          onPress={() => onComplete(null, recordedUri ? 'self-practiced-recorded' : 'self-practiced')}
          disabled={disabled}
        >
          <Text style={styles.selfConfirmText}>
            {recordedUri ? 'Done practicing (ungraded)' : 'Skip speaking (ungraded)'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

export const ImageSelectionRenderer = ({ exercise, onComplete, disabled }) => {
  const options = Array.isArray(exercise?.options) ? exercise.options : [];
  const dialect = normalizeDialect(exercise?.dialect);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>{toText(exercise?.question || exercise?.prompt || 'Select the matching item:')}</Text>
        {dialect ? (
          <View style={styles.dialectBadge}>
            <Text style={styles.dialectText}>{dialect}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.grid}>
        {options.map((opt, idx) => {
          const label = toOptionLabel(opt);
          const emoji = opt?.emoji || opt?.icon || '🌿';
          return (
            <TouchableOpacity
              key={opt?.id || idx}
              style={styles.gridCard}
              onPress={() => {
                if (disabled) return;
                const ok = opt?.isCorrect === true || checkTextMatch(label, exercise?.correctAnswer);
                onComplete(ok, label);
              }}
              disabled={disabled}
            >
              <Text style={styles.gridEmoji}>{emoji}</Text>
              <Text style={styles.gridLabel}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const SelectTranslationRenderer = ({ exercise, onComplete, disabled }) => (
  <MultipleChoiceRenderer exercise={exercise} onComplete={onComplete} disabled={disabled} />
);

const renderers = {
  'multiple-choice': MultipleChoiceRenderer,
  'dialogue': MultipleChoiceRenderer,
  'select-translation': SelectTranslationRenderer,
  'translation': TranslationRenderer,
  'type-translation': TranslationRenderer,
  'fill-blank': FillBlankRenderer,
  'word-bank': ReorderRenderer,
  'reorder': ReorderRenderer,
  'sentence-builder': ReorderRenderer,
  'matching': MatchingRenderer,
  'listening': ListeningRenderer,
  'speaking': SpeakingRenderer,
  'pronunciation': SpeakingRenderer,
  'image-selection': ImageSelectionRenderer,
};

export default function ExerciseDispatcher({ onUploadAudio, onRequestAudio }) {
  const { currentExercise, submitAnswer } = useExerciseEngine();
  const [guideVisible, setGuideVisible] = useState(false);

  if (!currentExercise) {
    return (
      <View style={styles.container}>
        <Text>Loading exercise...</Text>
      </View>
    );
  }

  const Renderer = renderers[currentExercise.type] || MultipleChoiceRenderer;

  return (
    <View style={styles.dispatcherWrap}>
      <Renderer
        exercise={currentExercise}
        onComplete={submitAnswer}
        onGuidePress={() => setGuideVisible(true)}
        onUploadPress={onUploadAudio ? () => onUploadAudio(currentExercise) : undefined}
        onRequestPress={onRequestAudio ? () => onRequestAudio(currentExercise) : undefined}
      />
      <PronunciationGuideModal
        visible={guideVisible}
        onClose={() => setGuideVisible(false)}
        highlightText={toText(currentExercise?.word || currentExercise?.correctAnswer || currentExercise?.question)}
        language={currentExercise?.lang || 'IZON'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  dispatcherWrap: { width: '100%' },
  container: { padding: 16, gap: 10 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  title: { fontSize: 19, fontWeight: '700', color: '#111827' },
  dialectBadge: { backgroundColor: '#E8F5E9', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  dialectText: { fontSize: 11, fontWeight: '700', color: '#1B5E20' },
  targetPhrase: { fontSize: 24, fontWeight: '800', color: '#1B5E20', textAlign: 'center', marginTop: 4 },
  phonetic: { fontSize: 14, color: '#B45309', textAlign: 'center', fontWeight: '600' },
  audioBox: { marginVertical: 4 },
  noAudioNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FCD34D', borderRadius: 10, padding: 10 },
  noAudioText: { flex: 1, fontSize: 12, color: '#78350F', lineHeight: 17 },
  optionsList: { gap: 8, marginTop: 4 },
  optionCard: { padding: 14, borderRadius: 12, borderWidth: 1.5, borderColor: '#D1D5DB', backgroundColor: '#fff' },
  optionCardActive: { borderColor: '#2E7D32', backgroundColor: '#E8F5E9' },
  optionText: { fontSize: 16, fontWeight: '600', color: '#111827' },
  recordBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FF9800', paddingVertical: 14, borderRadius: 12 },
  recordBtnActive: { backgroundColor: '#DC2626' },
  recordBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  errorText: { color: '#B91C1C', fontSize: 12, textAlign: 'center' },
  speakingFooter: { marginTop: 4 },
  selfConfirmBtn: { paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: '#2E7D32', alignItems: 'center', backgroundColor: '#F0FDF4' },
  selfConfirmText: { color: '#166534', fontWeight: '700', fontSize: 14 },
  skipPracticeBtn: { paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: '#2E7D32', alignItems: 'center', backgroundColor: '#F0FDF4' },
  skipPracticeText: { color: '#166534', fontWeight: '700', fontSize: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  gridCard: { width: '48%', backgroundColor: '#fff', borderWidth: 1.5, borderColor: '#D1D5DB', borderRadius: 14, padding: 16, alignItems: 'center', gap: 6 },
  gridEmoji: { fontSize: 32 },
  gridLabel: { fontSize: 14, fontWeight: '700', color: '#111827', textAlign: 'center' },
});
