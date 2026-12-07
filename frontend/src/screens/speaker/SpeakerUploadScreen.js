import React, { useState, useEffect, useContext } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Audio } from 'expo-av';
import { MaterialIcons as Icon } from '@expo/vector-icons';
import { ThemeContext } from '../../context/ThemeContext';
import { LanguageContext } from '../../context/LanguageContext';
import SafeAreaContainer from '../../components/SafeAreaContainer';
import ScreenHeader from '../../components/ScreenHeader';
import api from '../../services/api';

const LANGUAGES = [
  { code: 'IZON', name: 'Izon (Ịjọ)' },
  { code: 'OGBIA', name: 'Ogbia' },
  { code: 'EPIE', name: 'Epie-Atissa' },
];

export default function SpeakerUploadScreen({ navigation }) {
  const { theme } = useContext(ThemeContext) || {};
  const { activeLanguage, setActiveLanguage } = useContext(LanguageContext);
  
  const [selectedLang, setSelectedLang] = useState(activeLanguage?.code || 'IZON');
  const [words, setWords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);

  // Recording state
  const [recording, setRecording] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordedUri, setRecordedUri] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    fetchUnrecordedWords(selectedLang);
  }, [selectedLang]);

  const fetchUnrecordedWords = async (langCode) => {
    try {
      setLoading(true);
      setRecordedUri(null);
      // Fetch vocabulary where completeness.pronunciation is false or audio is missing
      const response = await api.get('/vocabulary', {
        params: { lang: langCode, limit: 50 }
      });
      const allWords = response.data?.data || response.data || [];
      // Filter words where pronunciation is not complete/verified
      const unrecorded = allWords.filter(w => !w.completeness?.pronunciation || !w.pronunciation?.audio?.url);
      setWords(unrecorded.length > 0 ? unrecorded : allWords);
      setCurrentIndex(0);
    } catch (error) {
      console.error('Failed to fetch unrecorded words:', error);
      Alert.alert('Error', 'Could not load words for recording.');
    } finally {
      setLoading(false);
    }
  };

  const startRecording = async () => {
    try {
      const permission = await Audio.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission Denied', 'Microphone permission is required to record audio.');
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
      setSuccessMsg('');
    } catch (err) {
      console.error('Failed to start recording', err);
      Alert.alert('Error', 'Failed to start recording.');
    }
  };

  const stopRecording = async () => {
    try {
      if (!recording) return;
      setIsRecording(false);
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      setRecordedUri(uri);
      setRecording(null);
    } catch (err) {
      console.error('Failed to stop recording', err);
    }
  };

  const uploadRecording = async () => {
    if (!recordedUri || words.length === 0) return;
    const currentWord = words[currentIndex];

    try {
      setUploading(true);
      setSuccessMsg('');

      const formData = new FormData();
      formData.append('wordId', currentWord._id || currentWord.id);
      formData.append('languageCode', selectedLang);
      
      const filename = recordedUri.split('/').pop() || 'recording.m4a';
      formData.append('audio', {
        uri: recordedUri,
        type: 'audio/m4a',
        name: filename,
      });

      const response = await api.post('/upload/audio', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      if (response.data?.success) {
        setSuccessMsg('Audio uploaded successfully! Submitted for admin review.');
        setRecordedUri(null);
        // Move to next word after short delay
        setTimeout(() => {
          if (currentIndex < words.length - 1) {
            setCurrentIndex(prev => prev + 1);
          } else {
            fetchUnrecordedWords(selectedLang);
          }
          setSuccessMsg('');
        }, 1500);
      } else {
        Alert.alert('Upload Failed', response.data?.error || 'Failed to upload audio.');
      }
    } catch (error) {
      console.error('Upload error:', error);
      Alert.alert('Upload Error', error.response?.data?.error || error.message || 'Failed to upload audio.');
    } finally {
      setUploading(false);
    }
  };

  const currentWord = words[currentIndex];

  return (
    <SafeAreaContainer>
      <ScreenHeader title="Native Speaker Audio Studio" />
      <ScrollView contentContainerStyle={styles.container}>
        {/* Language Selector */}
        <Text style={styles.sectionTitle}>Select Language</Text>
        <View style={styles.langRow}>
          {LANGUAGES.map(lang => (
            <TouchableOpacity
              key={lang.code}
              style={[
                styles.langButton,
                selectedLang === lang.code && styles.langButtonActive
              ]}
              onPress={() => setSelectedLang(lang.code)}
            >
              <Text style={[styles.langButtonText, selectedLang === lang.code && styles.langButtonTextActive]}>
                {lang.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {loading ? (
          <ActivityIndicator size="large" color="#10B981" style={{ marginTop: 40 }} />
        ) : words.length === 0 ? (
          <View style={styles.centerBox}>
            <Icon name="check-circle" size={64} color="#10B981" />
            <Text style={styles.emptyText}>All words in {selectedLang} have verified audio recordings!</Text>
          </View>
        ) : (
          <View style={styles.card}>
            <View style={styles.progressBadge}>
              <Text style={styles.progressText}>Word {currentIndex + 1} of {words.length}</Text>
            </View>

            <Text style={styles.wordTitle}>{currentWord?.izonWord || currentWord?.word}</Text>
            <Text style={styles.wordTranslation}>{currentWord?.englishTranslation || currentWord?.translation}</Text>
            {currentWord?.category && (
              <Text style={styles.wordCategory}>Category: {currentWord.category}</Text>
            )}

            {/* Recording Controls */}
            <View style={styles.recordContainer}>
              {isRecording ? (
                <TouchableOpacity style={[styles.recordBtn, styles.stopBtn]} onPress={stopRecording}>
                  <Icon name="stop" size={32} color="#fff" />
                  <Text style={styles.btnText}>Stop Recording</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.recordBtn} onPress={startRecording}>
                  <Icon name="mic" size={32} color="#fff" />
                  <Text style={styles.btnText}>Record Pronunciation</Text>
                </TouchableOpacity>
              )}
            </View>

            {recordedUri && !isRecording && (
              <View style={styles.previewBox}>
                <Text style={styles.recordedLabel}>Recording ready!</Text>
                <TouchableOpacity
                  style={[styles.uploadBtn, uploading && { opacity: 0.7 }]}
                  onPress={uploadRecording}
                  disabled={uploading}
                >
                  {uploading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <>
                      <Icon name="cloud-upload" size={20} color="#fff" style={{ marginRight: 8 }} />
                      <Text style={styles.uploadBtnText}>Submit for Review</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}

            {successMsg ? (
              <Text style={styles.successText}>{successMsg}</Text>
            ) : null}

            {/* Navigation between words */}
            <View style={styles.navRow}>
              <TouchableOpacity
                style={[styles.navButton, currentIndex === 0 && { opacity: 0.5 }]}
                disabled={currentIndex === 0}
                onPress={() => { setCurrentIndex(prev => prev - 1); setRecordedUri(null); }}
              >
                <Icon name="chevron-left" size={24} color="#333" />
                <Text>Previous</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.navButton, currentIndex === words.length - 1 && { opacity: 0.5 }]}
                disabled={currentIndex === words.length - 1}
                onPress={() => { setCurrentIndex(prev => prev + 1); setRecordedUri(null); }}
              >
                <Text>Next</Text>
                <Icon name="chevron-right" size={24} color="#333" />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaContainer>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 8,
    color: '#333',
  },
  langRow: {
    flexDirection: 'row',
    marginBottom: 20,
    gap: 8,
  },
  langButton: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
  },
  langButtonActive: {
    backgroundColor: '#10B981',
  },
  langButtonText: {
    fontSize: 13,
    color: '#333',
    fontWeight: '600',
  },
  langButtonTextActive: {
    color: '#fff',
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 60,
    padding: 20,
  },
  emptyText: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    marginTop: 12,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  progressBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#E5E7EB',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 12,
  },
  progressText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4B5563',
  },
  wordTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#111827',
    marginBottom: 4,
  },
  wordTranslation: {
    fontSize: 18,
    color: '#4B5563',
    marginBottom: 8,
  },
  wordCategory: {
    fontSize: 14,
    color: '#9CA3AF',
    marginBottom: 24,
  },
  recordContainer: {
    alignItems: 'center',
    marginVertical: 20,
  },
  recordBtn: {
    backgroundColor: '#10B981',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 30,
    gap: 10,
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  stopBtn: {
    backgroundColor: '#EF4444',
  },
  btnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  previewBox: {
    alignItems: 'center',
    marginTop: 10,
    padding: 12,
    backgroundColor: '#F9FAFB',
    borderRadius: 8,
  },
  recordedLabel: {
    fontSize: 14,
    color: '#059669',
    fontWeight: '600',
    marginBottom: 8,
  },
  uploadBtn: {
    backgroundColor: '#3B82F6',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  uploadBtnText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  successText: {
    marginTop: 12,
    color: '#059669',
    textAlign: 'center',
    fontWeight: '600',
  },
  navRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 30,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingTop: 16,
  },
  navButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
});
