import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { toText, normalizeDialect } from '../../utils/localizedText';

const Translation = ({ exercise, onSubmit, disabled }) => {
  const [input, setInput] = useState('');
  const exerciseKey = exercise?.id || exercise?._id || toText(exercise?.question);

  useEffect(() => {
    setInput('');
  }, [exerciseKey]);

  const dialect = normalizeDialect(exercise?.dialect);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.question}>Translate: {toText(exercise?.question || exercise?.prompt)}</Text>
        {dialect ? (
          <View style={styles.dialectBadge}>
            <Text style={styles.dialectText}>{dialect}</Text>
          </View>
        ) : null}
      </View>

      {exercise?.howItSounds ? (
        <Text style={styles.hint}>Say it like: “{toText(exercise.howItSounds)}”</Text>
      ) : null}

      <TextInput
        style={styles.input}
        placeholder="Type your translation here..."
        value={input}
        onChangeText={setInput}
        multiline
        editable={!disabled}
      />

      {exercise?.wordOrderTip ? (
        <Text style={styles.tipText}>Tip: {toText(exercise.wordOrderTip)}</Text>
      ) : null}

      <TouchableOpacity
        style={[styles.submitButton, (disabled || !input.trim()) && styles.disabledBtn]}
        onPress={() => onSubmit(input.trim())}
        disabled={disabled || !input.trim()}
      >
        <Text style={styles.submitButtonText}>Check Translation</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { padding: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  question: { flex: 1, fontSize: 19, fontWeight: 'bold', color: '#111827' },
  dialectBadge: { backgroundColor: '#E8F5E9', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  dialectText: { fontSize: 11, fontWeight: '700', color: '#1B5E20' },
  hint: { fontSize: 13, color: '#B45309', marginBottom: 10 },
  input: { borderWidth: 1.5, borderColor: '#D1D5DB', borderRadius: 12, padding: 14, minHeight: 84, textAlignVertical: 'top', fontSize: 16, marginBottom: 14, backgroundColor: '#fff' },
  tipText: { fontSize: 12, color: '#92400E', backgroundColor: '#FFFBEB', padding: 10, borderRadius: 8, marginBottom: 14 },
  submitButton: { backgroundColor: '#2E7D32', padding: 14, borderRadius: 12, alignItems: 'center' },
  disabledBtn: { opacity: 0.5 },
  submitButtonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
});

export default Translation;
