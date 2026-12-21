import React, { useContext } from 'react';
import { View, Text, FlatList, StyleSheet, TouchableOpacity, StatusBar } from 'react-native';
import { ThemeContext, lightTheme } from '../../context/ThemeContext';
import ScreenHeader from '../../components/ScreenHeader';
import { toText, normalizeDialect } from '../../utils/localizedText';

const ReviewScreen = ({ navigation, route }) => {
  const { mistakes = [] } = route?.params || {};
  const { theme = lightTheme } = useContext(ThemeContext) || {};

  const renderMistakeItem = ({ item }) => {
    const dialect = normalizeDialect(item?.dialect);
    return (
      <View style={[styles.mistakeCard, { backgroundColor: theme.card }]}>
        <View style={styles.topRow}>
          <Text style={[styles.question, { color: theme.text }]}>{toText(item?.question)}</Text>
          {dialect ? (
            <View style={styles.dialectBadge}>
              <Text style={styles.dialectText}>{dialect}</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.correctAnswer, { color: theme.success || '#2E7D32' }]}>
          Correct: {toText(item?.correctAnswer, 'N/A')}
        </Text>
        <Text style={[styles.explanation, { color: theme.subText }]}>
          {toText(item?.explanation)}
        </Text>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle="light-content" />
      <ScreenHeader title="Review Mistakes" onBackPress={() => navigation.goBack()} />
      <FlatList
        data={mistakes}
        renderItem={renderMistakeItem}
        keyExtractor={(_item, index) => index.toString()}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={[styles.emptyText, { color: theme.subText }]}>No mistakes to review!</Text>
        }
      />
      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.button, styles.practiceBtn]}
          onPress={() => navigation.navigate('Practice')}
        >
          <Text style={styles.buttonText}>Practice Now (SRS)</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.button, { backgroundColor: theme.primary }]}
          onPress={() => navigation.navigate('Lessons')}
        >
          <Text style={styles.buttonText}>Back to Lessons</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { padding: 18 },
  mistakeCard: { padding: 15, borderRadius: 12, marginBottom: 12, elevation: 2 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  question: { flex: 1, fontSize: 16, fontWeight: 'bold' },
  dialectBadge: { backgroundColor: '#E8F5E9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  dialectText: { fontSize: 11, fontWeight: '700', color: '#1B5E20' },
  correctAnswer: { fontSize: 14, fontWeight: '700', marginTop: 6 },
  explanation: { fontSize: 13, marginTop: 4, lineHeight: 19 },
  emptyText: { textAlign: 'center', marginTop: 50 },
  footer: { padding: 16, gap: 10 },
  button: { padding: 16, borderRadius: 12, alignItems: 'center' },
  practiceBtn: { backgroundColor: '#1B5E20' },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: 'bold' },
});

export default ReviewScreen;
