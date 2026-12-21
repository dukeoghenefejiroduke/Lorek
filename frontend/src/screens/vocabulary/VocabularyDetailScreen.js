import React, { useEffect, useState, useContext } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StatusBar,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import haptics from '../../utils/haptics';
import { vocabularyAPI, audioAPI } from '../../services/api';
import { ThemeContext, lightTheme } from '../../context/ThemeContext';
import { LanguageContext } from '../../context/LanguageContext';
import AudioPlayer from '../../components/AudioPlayer';
import PronunciationGuideModal from '../../components/PronunciationGuideModal';
import { toText, normalizeDialect } from '../../utils/localizedText';

export default function VocabularyDetailScreen({ navigation, route }) {
  const { wordId, word: initialWord } = route?.params || {};
  const { theme = lightTheme } = useContext(ThemeContext) || {};
  const { activeLanguage } = useContext(LanguageContext) || {};
  const [word, setWord] = useState(initialWord || null);
  const [loading, setLoading] = useState(!initialWord);
  const [favorite, setFavorite] = useState(Boolean(initialWord?.isFavorite));
  const [guideVisible, setGuideVisible] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    if (wordId && !initialWord) {
      loadWord();
    }
  }, [wordId]);

  const loadWord = async () => {
    try {
      setLoading(true);
      const response = await vocabularyAPI.getById(wordId);
      const loaded = response.data?.data || response.data;
      setWord(loaded);
      setFavorite(Boolean(loaded?.isFavorite));
    } catch (_error) {
      setStatusMsg('Could not load this vocabulary item.');
    } finally {
      setLoading(false);
    }
  };

  const toggleFavorite = async () => {
    const id = word?._id || word?.id;
    if (!id) return;
    try {
      if (favorite) {
        await vocabularyAPI.removeFromFavorites(id);
      } else {
        await vocabularyAPI.addToFavorites(id);
      }
      setFavorite(!favorite);
      haptics.notificationSuccess();
    } catch (_error) {
      setStatusMsg('Favorite could not be synced right now.');
    }
  };

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  if (!word) {
    return (
      <View style={[styles.centered, { backgroundColor: theme.background }]}>
        <Text style={[styles.emptyTitle, { color: theme.text }]}>{statusMsg || 'Word not found'}</Text>
        <TouchableOpacity style={[styles.backHomeButton, { backgroundColor: theme.primary }]} onPress={() => navigation.goBack()}>
          <Text style={styles.backHomeText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const nativeWord = toText(word.izonWord || word.word, `${activeLanguage?.name || 'Izon'} word`);
  const english = toText(word.englishTranslation || word.english || word.translation, 'Translation unavailable');
  const howItSounds = toText(word.howItSounds || word.pronunciation?.phonetic || word.pronunciation?.ipa || (typeof word.pronunciation === 'string' ? word.pronunciation : ''));
  const dialect = normalizeDialect(word.dialect);
  const examples = Array.isArray(word.examples)
    ? word.examples
    : word.example
      ? [{ izon: word.example, english: word.exampleEnglish || '' }]
      : [];
  const related = Array.isArray(word.relatedWords) ? word.relatedWords : [];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle="light-content" />
      <LinearGradient colors={theme.headerGradient || ['#1a4c2e', '#2e7d32']} style={styles.header}>
        <View style={styles.headerTop}>
          <TouchableOpacity style={styles.iconButton} onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconButton} onPress={toggleFavorite}>
            <Ionicons name={favorite ? 'heart' : 'heart-outline'} size={24} color="#fff" />
          </TouchableOpacity>
        </View>

        <Text style={styles.word}>{nativeWord}</Text>
        <Text style={styles.translation}>{english}</Text>
        <View style={styles.metaRow}>
          {dialect ? (
            <Text style={[styles.metaChip, styles.dialectChip]}>Dialect: {dialect}</Text>
          ) : null}
          {!!word.category && (
            <Text style={[styles.metaChip, { color: theme.primary, backgroundColor: theme.surface || '#fff' }]}>
              {toText(word.category)}
            </Text>
          )}
          {!!word.difficulty && (
            <Text style={[styles.metaChip, { color: theme.primary, backgroundColor: theme.surface || '#fff' }]}>
              {toText(word.difficulty)}
            </Text>
          )}
        </View>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.content}>
        {statusMsg ? <Text style={styles.statusMsg}>{statusMsg}</Text> : null}

        <AudioPlayer
          audioUrl={word.audioUrl || null}
          word={nativeWord}
          pronunciation={howItSounds}
          dialect={dialect}
          onGuidePress={() => setGuideVisible(true)}
          onUploadPress={() =>
            navigation.navigate('SpeakerUpload', {
              wordId: word._id || word.id,
              word: nativeWord,
              english,
              lang: word.lang || activeLanguage?.code || 'IZON',
              dialect: dialect || '',
            })
          }
          onRequestPress={() =>
            audioAPI.requestAudio({
              wordId: word._id || word.id,
              word: nativeWord,
              lang: word.lang || activeLanguage?.code || 'IZON',
            })
          }
          showControls={Boolean(word.audioUrl)}
        />

        {howItSounds ? (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>How It Sounds</Text>
            <Text style={[styles.ipa, { backgroundColor: theme.card, color: theme.text }]}>“{howItSounds}”</Text>
            {word.soundTip ? (
              <Text style={[styles.soundTip, { color: theme.subText }]}>Tip: {toText(word.soundTip)}</Text>
            ) : null}
          </View>
        ) : null}

        {examples.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Examples</Text>
            {examples.map((example, index) => (
              <View key={`${index}`} style={[styles.exampleCard, { backgroundColor: theme.card }]}>
                <Text style={[styles.exampleIzon, { color: theme.primary }]}>{toText(example.izon || example.text)}</Text>
                <Text style={[styles.exampleEnglish, { color: theme.subText }]}>{toText(example.english || example.translation)}</Text>
              </View>
            ))}
          </View>
        )}

        {related.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Related Words</Text>
            <View style={styles.relatedWrap}>
              {related.map((item, index) => (
                <Text key={`${index}`} style={[styles.relatedChip, { backgroundColor: `${theme.primary}20`, color: theme.primary }]}>
                  {toText(item)}
                </Text>
              ))}
            </View>
          </View>
        )}

        <View style={styles.actions}>
          <TouchableOpacity style={[styles.actionButton, { backgroundColor: theme.primary }]} onPress={() => navigation.navigate('Practice')}>
            <Ionicons name="pencil" size={18} color="#fff" />
            <Text style={styles.actionText}>Practice</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionButton, { backgroundColor: `${theme.primary}20` }]} onPress={() => navigation.navigate('Vocabulary')}>
            <Ionicons name="list" size={18} color={theme.primary} />
            <Text style={[styles.secondaryActionText, { color: theme.primary }]}>More Words</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <PronunciationGuideModal
        visible={guideVisible}
        onClose={() => setGuideVisible(false)}
        highlightText={nativeWord}
        language={word.lang || activeLanguage?.code || 'IZON'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  header: { paddingTop: Platform.OS === 'ios' ? 58 : 38, paddingHorizontal: 20, paddingBottom: 26, borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  iconButton: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  word: { color: '#fff', fontSize: 34, fontWeight: '800', marginTop: 22 },
  translation: { color: 'rgba(255,255,255,0.92)', fontSize: 19, marginTop: 6 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  metaChip: { overflow: 'hidden', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 5, fontSize: 12, fontWeight: '700' },
  dialectChip: { backgroundColor: '#DCFCE7', color: '#14532D' },
  content: { padding: 18, paddingBottom: 36 },
  statusMsg: { fontSize: 13, color: '#B45309', marginBottom: 8 },
  section: { marginTop: 20 },
  sectionTitle: { fontSize: 16, fontWeight: '800', marginBottom: 8 },
  ipa: { borderRadius: 12, padding: 14, fontSize: 17, fontWeight: '600' },
  soundTip: { fontSize: 13, marginTop: 6, lineHeight: 19 },
  exampleCard: { borderRadius: 12, padding: 14, marginBottom: 10 },
  exampleIzon: { fontSize: 16, fontWeight: '700' },
  exampleEnglish: { marginTop: 4, fontSize: 14 },
  relatedWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  relatedChip: { borderRadius: 12, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 8, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 12, marginTop: 24 },
  actionButton: { flex: 1, borderRadius: 14, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  actionText: { color: '#fff', fontWeight: '800' },
  secondaryActionText: { fontWeight: '800' },
  emptyTitle: { fontSize: 20, fontWeight: '800', marginBottom: 14 },
  backHomeButton: { borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12 },
  backHomeText: { color: '#fff', fontWeight: '700' },
});
