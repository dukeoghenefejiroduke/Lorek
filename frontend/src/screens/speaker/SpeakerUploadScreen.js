import React, { useState, useEffect, useContext } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Audio } from 'expo-av';
import { MaterialIcons as Icon } from '@expo/vector-icons';
import { ThemeContext, lightTheme } from '../../context/ThemeContext';
import { LanguageContext } from '../../context/LanguageContext';
import SafeAreaContainer from '../../components/SafeAreaContainer';
import ScreenHeader from '../../components/ScreenHeader';
import PronunciationGuideModal from '../../components/PronunciationGuideModal';
import { audioAPI } from '../../services/api';
import { toText, normalizeDialect } from '../../utils/localizedText';

const LANGUAGES = [
  { code: 'IZON', name: 'Izon (Ịjọ)' },
  { code: 'OGBIA', name: 'Ogbia' },
  { code: 'EPIE', name: 'Epie-Atissa' },
  { code: 'BISENI', name: 'Biseni (Archive)' },
];

const DIALECT_OPTIONS = {
  IZON: ['Kolokuma', 'Mein', 'Tarakiri'],
  OGBIA: ['Agholo (Kolo)', 'Oloibiri', 'Anyama'],
  EPIE: ['Epie', 'Atissa'],
  BISENI: [],
};

async function uriToAudioDataUrl(uri) {
  if (!uri) return '';
  if (uri.startsWith('data:audio/')) return uri;
  const response = await fetch(uri);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result);
    };
    reader.onerror = () => reject(new Error('Could not read recorded audio data.'));
    reader.readAsDataURL(blob);
  });
}

export default function SpeakerUploadScreen({ navigation, route }) {
  const params = route?.params || {};
  const { theme = lightTheme } = useContext(ThemeContext) || {};
  const { activeLanguage } = useContext(LanguageContext) || {};

  const initialLang = String(params.lang || activeLanguage?.code || 'IZON').toUpperCase();
  const [selectedLang, setSelectedLang] = useState(
    LANGUAGES.some((l) => l.code === initialLang) ? initialLang : 'IZON'
  );
  const [selectedDialect, setSelectedDialect] = useState(normalizeDialect(params.dialect) || '');
  const [phraseText, setPhraseText] = useState(toText(params.word || ''));
  const [englishText, setEnglishText] = useState(toText(params.english || ''));
  const [permissionToPublish, setPermissionToPublish] = useState(false);

  const [words, setWords] = useState([]);
  const [coverage, setCoverage] = useState(null);
  const [loading, setLoading] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);

  const [recording, setRecording] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordedUri, setRecordedUri] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [guideVisible, setGuideVisible] = useState(false);

  useEffect(() => {
    fetchPriorityItems(selectedLang);
  }, [selectedLang]);

  useEffect(() => {
    const item = words[currentIndex];
    if (item) {
      setPhraseText(toText(item.word || item.izonWord || ''));
      setEnglishText(toText(item.english || item.englishTranslation || ''));
    }
  }, [currentIndex, words]);

  const fetchPriorityItems = async (langCode) => {
    try {
      setLoading(true);
      setRecordedUri(null);
      setErrorMsg('');
      if (langCode === 'BISENI') {
        const res = await audioAPI.getBiseniTemplate();
        const entries = res?.data?.data?.entries || [];
        const mapped = entries.map((e) => ({
          id: e.slotId,
          word: e.biseniSpelling || '',
          english: e.englishPrompt || '',
          howItSounds: e.plainPhonetics || '',
          dialect: e.dialectClan || '',
          audioAvailable: false,
          type: 'biseni-slot',
        }));
        setCoverage({ total: mapped.length, recorded: 0, missing: mapped.length });
        setWords(mapped);
        setCurrentIndex(0);
        return;
      }

      const res = await audioAPI.getCoverage();
      const data = res?.data?.data || res?.data || {};
      setCoverage(
        data.summary?.[langCode] || {
          total: data.total || 0,
          recorded: data.recorded || 0,
          missing: data.missing || 0,
        }
      );
      let list = Array.isArray(data.items) ? data.items : [];
      if (params.wordId || params.word) {
        const pinned = {
          id: params.wordId || `pin-${Date.now()}`,
          word: params.word || '',
          english: params.english || '',
          howItSounds: '',
          dialect: normalizeDialect(params.dialect),
          audioAvailable: false,
          type: 'pinned',
        };
        list = [pinned, ...list.filter((item) => item.id !== pinned.id)];
      }
      const missingFirst = [...list].sort(
        (a, b) => Number(a.audioAvailable) - Number(b.audioAvailable)
      );
      setWords(missingFirst);
      setCurrentIndex(0);
    } catch (error) {
      setErrorMsg(error?.message || 'Could not load priority words for recording.');
    } finally {
      setLoading(false);
    }
  };

  const startRecording = async () => {
    try {
      setErrorMsg('');
      setSuccessMsg('');
      const permission = await Audio.requestPermissionsAsync();
      if (!permission.granted) {
        setErrorMsg('Microphone permission is required to record audio.');
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const { recording: newRecording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      setRecording(newRecording);
      setIsRecording(true);
    } catch (err) {
      setErrorMsg(err?.message || 'Microphone unavailable on this browser/device.');
    }
  };

  const stopRecording = async () => {
    try {
      if (!recording) return;
      setIsRecording(false);
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      setRecordedUri(uri || '');
      setRecording(null);
    } catch (err) {
      setErrorMsg(err?.message || 'Could not stop recording cleanly.');
    }
  };

  const uploadRecording = async () => {
    const cleanDialect = selectedDialect.trim();
    const cleanPhrase = phraseText.trim();
    const cleanEnglish = englishText.trim();

    if (!recordedUri) {
      setErrorMsg('Please record a real voice clip before submitting.');
      return;
    }
    if (!cleanDialect) {
      setErrorMsg('Please enter or select your exact dialect / clan. We never guess a dialect.');
      return;
    }
    if (!cleanPhrase) {
      setErrorMsg('Please enter the phrase in the language.');
      return;
    }
    if (!cleanEnglish) {
      setErrorMsg('Please enter the English meaning.');
      return;
    }
    if (!permissionToPublish) {
      setErrorMsg('Please confirm permission to publish before submitting your recording.');
      return;
    }

    const currentWord = words[currentIndex];
    try {
      setUploading(true);
      setSuccessMsg('');
      setErrorMsg('');

      const audioDataUrl = await uriToAudioDataUrl(recordedUri);
      if (!audioDataUrl || !audioDataUrl.startsWith('data:audio/')) {
        setErrorMsg('Could not encode audio recording. Please record again on a supported device/browser.');
        return;
      }

      const res = await audioAPI.uploadAudio({
        wordId: currentWord?.id || currentWord?._id || undefined,
        word: cleanPhrase,
        english: cleanEnglish,
        howItSounds: toText(currentWord?.howItSounds || currentWord?.pronunciation || ''),
        languageCode: selectedLang,
        lang: selectedLang,
        dialect: cleanDialect,
        permissionToPublish: true,
        audioDataUrl,
      });

      if (res?.data?.success) {
        setSuccessMsg('Saved privately and submitted to Content Studio for reviewer approval. Learners cannot hear it until approved.');
        setRecordedUri(null);
        setPermissionToPublish(false);
      } else {
        setErrorMsg(res?.data?.message || 'Upload failed. Please try again.');
      }
    } catch (error) {
      setErrorMsg(error?.response?.data?.message || error?.message || 'Failed to submit recording.');
    } finally {
      setUploading(false);
    }
  };

  const currentWord = words[currentIndex];
  const dialectChoices = DIALECT_OPTIONS[selectedLang] || [];

  return (
    <SafeAreaContainer>
      <ScreenHeader title="Speaker Audio Studio" onBackPress={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.container}>
        {coverage ? (
          <View style={styles.coverageBanner}>
            <View style={styles.coverageTop}>
              <Icon name="lock" size={18} color="#1B5E20" />
              <Text style={styles.coverageTitle}>
                {selectedLang}: {coverage.recorded}/{coverage.total} recorded
              </Text>
            </View>
            <Text style={styles.coverageSub}>
              Recordings stay private in Content Studio until a reviewer listens and approves them. Only real native speaker audio is accepted.
            </Text>
          </View>
        ) : null}

        <Text style={[styles.sectionTitle, { color: theme.text }]}>1. Language (required)</Text>
        <View style={styles.langRow}>
          {LANGUAGES.map((lang) => (
            <TouchableOpacity
              key={lang.code}
              style={[styles.langButton, selectedLang === lang.code && styles.langButtonActive]}
              onPress={() => {
                setSelectedLang(lang.code);
                setSelectedDialect('');
                setSuccessMsg('');
                setErrorMsg('');
              }}
            >
              <Text style={[styles.langButtonText, selectedLang === lang.code && styles.langButtonTextActive]}>
                {lang.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={[styles.sectionTitle, { color: theme.text }]}>2. Exact Dialect / Clan (required — never guessed)</Text>
        {dialectChoices.length > 0 ? (
          <View style={styles.dialectRow}>
            {dialectChoices.map((d) => (
              <TouchableOpacity
                key={d}
                style={[styles.dialectChip, selectedDialect === d && styles.dialectChipActive]}
                onPress={() => setSelectedDialect(d)}
              >
                <Text style={[styles.dialectChipText, selectedDialect === d && styles.dialectChipTextActive]}>
                  {d}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        <TextInput
          style={[styles.textInput, { color: theme.text, backgroundColor: theme.card || '#fff' }]}
          value={selectedDialect}
          onChangeText={setSelectedDialect}
          placeholder="Type exact dialect or clan (e.g., Kolokuma, Oloibiri, Biseni clan)"
          placeholderTextColor="#9CA3AF"
        />

        {loading ? (
          <ActivityIndicator size="large" color="#10B981" style={styles.loader} />
        ) : words.length === 0 ? (
          <View style={styles.centerBox}>
            <Icon name="check-circle" size={56} color="#10B981" />
            <Text style={styles.emptyText}>No items loaded for {selectedLang}.</Text>
          </View>
        ) : (
          <View style={[styles.card, { backgroundColor: theme.card || '#fff' }]}>
            <View style={styles.cardTopRow}>
              <View style={styles.progressBadge}>
                <Text style={styles.progressText}>
                  Item {currentIndex + 1} of {words.length}
                </Text>
              </View>
              <TouchableOpacity style={styles.guideBtn} onPress={() => setGuideVisible(true)}>
                <Icon name="menu-book" size={14} color="#1B5E20" />
                <Text style={styles.guideBtnText}>Pronunciation Guide</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.fieldLabel}>3. Phrase in the language (required)</Text>
            <TextInput
              style={[styles.textInput, { color: theme.text, backgroundColor: '#F9FAFB' }]}
              value={phraseText}
              onChangeText={setPhraseText}
              placeholder={selectedLang === 'BISENI' ? 'Enter verified Biseni spelling (never guess)' : 'Phrase in native language'}
              placeholderTextColor="#9CA3AF"
            />

            <Text style={styles.fieldLabel}>4. English meaning (required)</Text>
            <TextInput
              style={[styles.textInput, { color: theme.text, backgroundColor: '#F9FAFB' }]}
              value={englishText}
              onChangeText={setEnglishText}
              placeholder="English meaning"
              placeholderTextColor="#9CA3AF"
            />

            {currentWord?.howItSounds ? (
              <Text style={styles.soundGuide}>Existing guide: “{toText(currentWord.howItSounds)}”</Text>
            ) : null}

            <View style={styles.recordContainer}>
              {isRecording ? (
                <TouchableOpacity style={[styles.recordBtn, styles.stopBtn]} onPress={stopRecording}>
                  <Icon name="stop" size={28} color="#fff" />
                  <Text style={styles.btnText}>Stop Recording</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.recordBtn} onPress={startRecording}>
                  <Icon name="mic" size={28} color="#fff" />
                  <Text style={styles.btnText}>{recordedUri ? 'Record Again' : 'Record Native Audio'}</Text>
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              style={styles.consentRow}
              onPress={() => setPermissionToPublish((prev) => !prev)}
            >
              <Icon
                name={permissionToPublish ? 'check-box' : 'check-box-outline-blank'}
                size={22}
                color={permissionToPublish ? '#1B5E20' : '#6B7280'}
              />
              <Text style={styles.consentText}>
                I confirm this is my real voice (or I have speaker consent) and grant explicit permission for Lorek to publish this recording after reviewer approval.
              </Text>
            </TouchableOpacity>

            {recordedUri && !isRecording ? (
              <View style={styles.previewBox}>
                <Text style={styles.recordedLabel}>Recording ready — stored privately until reviewed.</Text>
                <TouchableOpacity
                  style={[styles.uploadBtn, uploading && styles.disabledBtn]}
                  onPress={uploadRecording}
                  disabled={uploading}
                >
                  {uploading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <>
                      <Icon name="cloud-upload" size={20} color="#fff" />
                      <Text style={styles.uploadBtnText}>Submit Privately for Review</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            ) : null}

            {successMsg ? <Text style={styles.successText}>{successMsg}</Text> : null}
            {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

            <View style={styles.navRow}>
              <TouchableOpacity
                style={[styles.navButton, currentIndex === 0 && styles.disabledBtn]}
                disabled={currentIndex === 0}
                onPress={() => {
                  setCurrentIndex((prev) => prev - 1);
                  setRecordedUri(null);
                  setSuccessMsg('');
                  setErrorMsg('');
                }}
              >
                <Icon name="chevron-left" size={24} color={theme.text || '#333'} />
                <Text style={{ color: theme.text || '#333' }}>Previous</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.navButton, currentIndex === words.length - 1 && styles.disabledBtn]}
                disabled={currentIndex === words.length - 1}
                onPress={() => {
                  setCurrentIndex((prev) => prev + 1);
                  setRecordedUri(null);
                  setSuccessMsg('');
                  setErrorMsg('');
                }}
              >
                <Text style={{ color: theme.text || '#333' }}>Next</Text>
                <Icon name="chevron-right" size={24} color={theme.text || '#333'} />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>

      <PronunciationGuideModal
        visible={guideVisible}
        onClose={() => setGuideVisible(false)}
        highlightText={phraseText}
        language={selectedLang}
      />
    </SafeAreaContainer>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 40 },
  coverageBanner: { backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#10B981', borderRadius: 12, padding: 12, marginBottom: 16 },
  coverageTop: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  coverageTitle: { fontSize: 14, fontWeight: '700', color: '#065F46' },
  coverageSub: { fontSize: 12, color: '#047857', lineHeight: 17 },
  sectionTitle: { fontSize: 14, fontWeight: '700', marginBottom: 8 },
  langRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 14, gap: 8 },
  langButton: { paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#E5E7EB', alignItems: 'center' },
  langButtonActive: { backgroundColor: '#1B5E20' },
  langButtonText: { fontSize: 12, color: '#374151', fontWeight: '700' },
  langButtonTextActive: { color: '#fff' },
  dialectRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  dialectChip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, backgroundColor: '#F3F4F6', borderWidth: 1, borderColor: '#D1D5DB' },
  dialectChipActive: { backgroundColor: '#E8F5E9', borderColor: '#1B5E20' },
  dialectChipText: { fontSize: 12, color: '#374151', fontWeight: '600' },
  dialectChipTextActive: { color: '#1B5E20', fontWeight: '700' },
  textInput: { borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 12 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: '#374151', marginBottom: 4 },
  loader: { marginTop: 40 },
  centerBox: { alignItems: 'center', justifyContent: 'center', marginTop: 40, padding: 20 },
  emptyText: { fontSize: 15, color: '#666', textAlign: 'center', marginTop: 10 },
  card: { borderRadius: 14, padding: 18, elevation: 3, marginTop: 6 },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 },
  progressBadge: { backgroundColor: '#E5E7EB', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  progressText: { fontSize: 12, fontWeight: '700', color: '#374151' },
  guideBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#E8F5E9', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  guideBtnText: { fontSize: 12, color: '#1B5E20', fontWeight: '700' },
  soundGuide: { fontSize: 13, color: '#B45309', fontWeight: '600', marginBottom: 8 },
  recordContainer: { alignItems: 'center', marginVertical: 12 },
  recordBtn: { backgroundColor: '#1B5E20', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14, paddingHorizontal: 24, borderRadius: 30, gap: 10 },
  stopBtn: { backgroundColor: '#DC2626' },
  btnText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  consentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FCD34D', borderRadius: 10, padding: 10, marginVertical: 8 },
  consentText: { flex: 1, fontSize: 12, color: '#78350F', lineHeight: 17 },
  previewBox: { alignItems: 'center', marginTop: 10, padding: 14, backgroundColor: '#F0FDF4', borderRadius: 10, gap: 10 },
  recordedLabel: { fontSize: 13, color: '#065F46', fontWeight: '600' },
  uploadBtn: { backgroundColor: '#2563EB', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 11, paddingHorizontal: 20, borderRadius: 10 },
  uploadBtnText: { color: '#fff', fontSize: 14, fontWeight: 'bold' },
  disabledBtn: { opacity: 0.5 },
  successText: { marginTop: 12, color: '#065F46', textAlign: 'center', fontWeight: '700', fontSize: 13 },
  errorText: { marginTop: 10, color: '#B91C1C', textAlign: 'center', fontWeight: '600', fontSize: 13 },
  navRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 22, borderTopWidth: 1, borderTopColor: '#E5E7EB', paddingTop: 14 },
  navButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
