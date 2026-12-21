import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, SafeAreaView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import { toText, normalizeDialect } from '../../utils/localizedText';

const ResultScreen = ({ route, navigation }) => {
  const {
    score = 0,
    rewards,
    statistics,
    feedback,
    mistakes = [],
    nextLesson = null,
    dialect = null,
  } = route?.params || {};
  const cleanDialect = normalizeDialect(dialect);

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient colors={['#1a4c2e', '#43a047']} style={styles.gradient}>
        <Text style={styles.title}>Lesson Complete!</Text>
        {cleanDialect ? (
          <View style={styles.dialectBadge}>
            <Text style={styles.dialectText}>Dialect: {cleanDialect}</Text>
          </View>
        ) : null}

        <View style={styles.scoreContainer}>
          <Text style={styles.scoreLabel}>Score</Text>
          <Text style={styles.scoreValue}>{score}%</Text>
        </View>

        <View style={styles.rewardsContainer}>
          <Text style={styles.rewardText}>XP Earned: {rewards?.pointsEarned || 0}</Text>
          <Text style={styles.rewardText}>Time: {statistics?.timeSpent || 0}s</Text>
        </View>

        <View style={styles.feedbackContainer}>
          {(feedback || []).map((f, i) => (
            <Text key={i} style={styles.feedbackText}>• {toText(f)}</Text>
          ))}
        </View>

        {mistakes && mistakes.length > 0 && (
          <TouchableOpacity
            style={[styles.button, styles.reviewButton]}
            onPress={() => navigation.navigate('Review', { mistakes })}
          >
            <MaterialIcons name="rate-review" size={20} color="#1a4c2e" />
            <Text style={styles.reviewButtonText}>Review Mistakes ({mistakes.length})</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.button, styles.practiceButton]}
          onPress={() => navigation.navigate('Practice')}
        >
          <MaterialIcons name="update" size={20} color="#fff" />
          <Text style={styles.practiceButtonText}>Practice Now (SRS)</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.button}
          onPress={() => {
            if (nextLesson && nextLesson.id) {
              navigation.replace('LessonDetail', { lessonId: nextLesson.id });
            } else {
              navigation.navigate('Lessons');
            }
          }}
        >
          <Text style={styles.buttonText}>{nextLesson ? 'Next Lesson' : 'Back to Lessons'}</Text>
          <MaterialIcons name="arrow-forward" size={20} color="#1a4c2e" />
        </TouchableOpacity>
      </LinearGradient>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  gradient: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  title: { fontSize: 30, fontWeight: 'bold', color: '#fff', marginBottom: 10 },
  dialectBadge: { backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, marginBottom: 14 },
  dialectText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  scoreContainer: { alignItems: 'center', marginBottom: 18 },
  scoreLabel: { fontSize: 16, color: 'rgba(255,255,255,0.85)' },
  scoreValue: { fontSize: 48, fontWeight: 'bold', color: '#FFD700' },
  rewardsContainer: { alignItems: 'center', marginBottom: 18, backgroundColor: 'rgba(255,255,255,0.12)', padding: 14, borderRadius: 12, width: '100%' },
  rewardText: { fontSize: 16, color: '#fff', marginVertical: 2 },
  feedbackContainer: { marginBottom: 18, width: '100%', paddingHorizontal: 10 },
  feedbackText: { fontSize: 14, color: '#fff', marginVertical: 2 },
  reviewButton: { backgroundColor: '#FFD700', marginBottom: 10 },
  reviewButtonText: { fontSize: 16, fontWeight: 'bold', color: '#1a4c2e' },
  practiceButton: { backgroundColor: '#1B5E20', borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)', marginBottom: 10 },
  practiceButtonText: { fontSize: 16, fontWeight: 'bold', color: '#fff' },
  button: { backgroundColor: '#fff', flexDirection: 'row', paddingHorizontal: 26, paddingVertical: 14, borderRadius: 30, alignItems: 'center', justifyContent: 'center', gap: 10, width: '85%', marginBottom: 10 },
  buttonText: { fontSize: 17, fontWeight: 'bold', color: '#1a4c2e' },
});

export default ResultScreen;
