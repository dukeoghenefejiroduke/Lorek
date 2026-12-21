import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import SafeAreaContainer from '../../components/SafeAreaContainer';
import ScreenHeader from '../../components/ScreenHeader';
import { useAudioRecorder } from '../../hooks/useAudioRecorder';
import { audioAPI } from '../../services/api';
import haptics from '../../utils/haptics';

const OgbiaContributeScreen = ({ navigation }) => {
  const [ogbiaWord, setOgbiaWord] = useState('');
  const [englishTranslation, setEnglishTranslation] = useState('');
  const [howItSounds, setHowItSounds] = useState('');
  const [exampleSentence, setExampleSentence] = useState('');
  const [dialect, setDialect] = useState('Oloibiri');
  const [submitting, setSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const { startRecording, stopRecording, isRecording } = useAudioRecorder();
  const [recordedUri, setRecordedUri] = useState(null);

  const handleRecordToggle = async () => {
    try {
      setErrorMsg('');
      if (isRecording) {
        const uri = await stopRecording();
        setRecordedUri(uri);
        haptics.notificationSuccess();
      } else {
        await startRecording();
        haptics.impactMedium();
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Microphone unavailable on this device.');
    }
  };

  const handleSubmit = async () => {
    setErrorMsg('');
    if (!ogbiaWord.trim() || !englishTranslation.trim()) {
      setErrorMsg('Please enter both the Ogbia word and English translation.');
      return;
    }

    try {
      setSubmitting(true);
      await audioAPI.submitContribution({
        languageCode: 'OGBIA',
        dialect,
        phrase: ogbiaWord.trim(),
        englishMeaning: englishTranslation.trim(),
        howItSounds: howItSounds.trim(),
        contextNote: exampleSentence.trim() || 'Submitted via Ogbia Contributor Hub (pending moderation)',
      });
      if (recordedUri) {
        await audioAPI.uploadAudio({
          word: ogbiaWord.trim(),
          english: englishTranslation.trim(),
          howItSounds: howItSounds.trim(),
          lang: 'OGBIA',
          dialect,
          audioUrl: recordedUri.startsWith('http') || recordedUri.startsWith('data:audio/')
            ? recordedUri
            : undefined,
        });
      }

      setSubmittedSuccess(true);
      haptics.notificationSuccess();
    } catch (err) {
      setErrorMsg(err?.message || 'Could not submit right now. Please check your connection and retry.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedSuccess) {
    return (
      <SafeAreaContainer>
        <ScreenHeader title="Ogbia Contribute" onBackPress={() => navigation.goBack()} />
        <View style={styles.successContainer}>
          <Text style={styles.successEmoji}>🌊🛢️</Text>
          <Text style={styles.successTitle}>Nua! Submitted for Review</Text>
          <Text style={styles.successText}>
            Your Ogbia contribution for &quot;{ogbiaWord}&quot; ({dialect} dialect) has been sent to Content Studio moderation. It will go live after admin approval.
          </Text>
          <TouchableOpacity
            style={styles.primaryButton}
            onPress={() => {
              setSubmittedSuccess(false);
              setOgbiaWord('');
              setEnglishTranslation('');
              setHowItSounds('');
              setExampleSentence('');
              setRecordedUri(null);
            }}
          >
            <Text style={styles.primaryButtonText}>Contribute Another Word</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaContainer>
    );
  }

  return (
    <SafeAreaContainer>
      <ScreenHeader title="Save Ogbia - Native Contributor" onBackPress={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.container}>
        <LinearGradient colors={['#3B82F6', '#1D4ED8']} style={styles.heroCard}>
          <Text style={styles.heroTitle}>Ogbia Crowdsourcing Hub</Text>
          <Text style={styles.heroSubtitle}>
            Contributions go into Content Studio moderation before going live, keeping the dictionary accurate across Ogbia dialects.
          </Text>
        </LinearGradient>

        <Text style={styles.label}>Select Dialect</Text>
        <View style={styles.dialectRow}>
          {['Oloibiri', 'Kolo', 'Anyibul'].map((d) => (
            <TouchableOpacity
              key={d}
              style={[styles.dialectChip, dialect === d && styles.dialectChipActive]}
              onPress={() => {
                setDialect(d);
                haptics.impactLight();
              }}
            >
              <Text style={[styles.dialectText, dialect === d && styles.dialectTextActive]}>{d}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Ogbia Word or Phrase *</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Adodón"
          placeholderTextColor="#999"
          value={ogbiaWord}
          onChangeText={setOgbiaWord}
        />

        <Text style={styles.label}>English Translation *</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Good morning / Greetings"
          placeholderTextColor="#999"
          value={englishTranslation}
          onChangeText={setEnglishTranslation}
        />

        <Text style={styles.label}>How It Sounds (Optional)</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Ah-doh-don"
          placeholderTextColor="#999"
          value={howItSounds}
          onChangeText={setHowItSounds}
        />

        <Text style={styles.label}>Example Sentence (Optional)</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Adodón emi nua"
          placeholderTextColor="#999"
          value={exampleSentence}
          onChangeText={setExampleSentence}
        />

        <Text style={styles.label}>Native Pronunciation Recording (Optional)</Text>
        <TouchableOpacity
          style={[styles.recordButton, isRecording && styles.recordingActive]}
          onPress={handleRecordToggle}
        >
          <MaterialIcons name={isRecording ? 'stop' : 'mic'} size={26} color="#fff" />
          <Text style={styles.recordButtonText}>
            {isRecording ? 'Stop Recording...' : recordedUri ? 'Record Again (Ready)' : 'Tap to Record Voice'}
          </Text>
        </TouchableOpacity>

        {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

        <TouchableOpacity
          style={[styles.primaryButton, submitting && styles.disabledBtn]}
          onPress={handleSubmit}
          disabled={submitting}
        >
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.primaryButtonText}>Submit for Moderation</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaContainer>
  );
};

const styles = StyleSheet.create({
  container: { padding: 20, paddingBottom: 40 },
  heroCard: { padding: 20, borderRadius: 16, marginBottom: 16 },
  heroTitle: { fontSize: 20, fontWeight: 'bold', color: '#fff', marginBottom: 6 },
  heroSubtitle: { fontSize: 13, color: '#E0E7FF', lineHeight: 19 },
  label: { fontSize: 14, fontWeight: '600', color: '#333', marginBottom: 6, marginTop: 12 },
  input: { borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 10, padding: 12, fontSize: 15, backgroundColor: '#fff' },
  dialectRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  dialectChip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: '#3B82F6', backgroundColor: '#fff' },
  dialectChipActive: { backgroundColor: '#3B82F6' },
  dialectText: { color: '#3B82F6', fontWeight: '600' },
  dialectTextActive: { color: '#fff' },
  recordButton: { flexDirection: 'row', backgroundColor: '#EF4444', padding: 14, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 10, marginVertical: 10 },
  recordingActive: { backgroundColor: '#DC2626' },
  recordButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
  errorText: { color: '#B91C1C', fontSize: 13, fontWeight: '600', marginTop: 8, textAlign: 'center' },
  primaryButton: { backgroundColor: '#10B981', padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 16 },
  disabledBtn: { opacity: 0.6 },
  primaryButtonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  successContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 },
  successEmoji: { fontSize: 48, marginBottom: 12 },
  successTitle: { fontSize: 22, fontWeight: 'bold', color: '#10B981', marginBottom: 10, textAlign: 'center' },
  successText: { fontSize: 15, textAlign: 'center', color: '#4B5563', marginBottom: 26, lineHeight: 22 },
});

export default OgbiaContributeScreen;
