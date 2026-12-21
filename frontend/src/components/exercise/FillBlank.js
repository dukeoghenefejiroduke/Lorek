import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { toText, normalizeDialect } from '../../utils/localizedText';

const FillBlank = ({ exercise, onSubmit, disabled }) => {
  const [input, setInput] = useState('');
  const exerciseKey = exercise?.id || exercise?._id || toText(exercise?.question);

  useEffect(() => {
    setInput('');
  }, [exerciseKey]);

  const sentenceText = toText(exercise?.sentence || exercise?.prompt || exercise?.question);
  const dialect = normalizeDialect(exercise?.dialect);
  const wordBank = Array.isArray(exercise?.options) && exercise.options.length > 0
    ? exercise.options
    : Array.isArray(exercise?.wordBank)
      ? exercise.wordBank
      : [];

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.question}>Complete the sentence:</Text>
        {dialect ? (
          <View style={styles.dialectBadge}>
            <Text style={styles.dialectText}>{dialect}</Text>
          </View>
        ) : null}
      </View>

      {sentenceText.includes('_____') ? (
        <View style={styles.sentenceWrap}>
          {sentenceText.split('_____').map((part, idx, arr) => (
            <React.Fragment key={idx}>
              <Text style={styles.sentencePart}>{part}</Text>
              {idx < arr.length - 1 && (
                <TextInput
                  style={styles.inlineInput}
                  placeholder="..."
                  value={input}
                  onChangeText={setInput}
                  editable={!disabled}
                />
              )}
            </React.Fragment>
          ))}
        </View>
      ) : (
        <>
          <Text style={styles.sentence}>{sentenceText}</Text>
          <TextInput
            style={styles.textInput}
            placeholder="Type your answer here..."
            value={input}
            onChangeText={setInput}
            editable={!disabled}
          />
        </>
      )}

      {wordBank.length > 0 && (
        <View style={styles.hintRow}>
          {wordBank.map((opt, idx) => {
            const label = toText(opt?.text || opt?.izon || opt?.english || opt);
            const active = input.trim().toLowerCase() === label.trim().toLowerCase();
            return (
              <TouchableOpacity
                key={opt?.id || idx}
                style={[styles.hintChip, active && styles.hintChipActive]}
                onPress={() => !disabled && setInput(label)}
                disabled={disabled}
              >
                <Text style={[styles.hintChipText, active && styles.hintChipTextActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {exercise?.howItSounds ? (
        <Text style={styles.pronunciationHint}>Pronunciation hint: “{toText(exercise.howItSounds)}”</Text>
      ) : null}

      <TouchableOpacity
        style={[styles.submitButton, (disabled || !input.trim()) && styles.submitDisabled]}
        onPress={() => onSubmit(input.trim())}
        disabled={disabled || !input.trim()}
      >
        <Text style={styles.submitButtonText}>Check Answer</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { padding: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  question: { fontSize: 19, fontWeight: 'bold', color: '#111827' },
  dialectBadge: { backgroundColor: '#E8F5E9', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  dialectText: { fontSize: 11, fontWeight: '700', color: '#1B5E20' },
  sentenceWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 18 },
  sentencePart: { fontSize: 18, lineHeight: 28, color: '#1F2937' },
  sentence: { fontSize: 18, lineHeight: 28, marginBottom: 16, color: '#1F2937' },
  inlineInput: { borderWidth: 1.5, borderColor: '#2E7D32', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, minWidth: 96, fontSize: 17, textAlign: 'center', backgroundColor: '#fff' },
  textInput: { borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 10, padding: 14, fontSize: 16, marginBottom: 14, backgroundColor: '#fff' },
  hintRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  hintChip: { backgroundColor: '#F3F4F6', borderWidth: 1, borderColor: '#D1D5DB', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18 },
  hintChipActive: { backgroundColor: '#E8F5E9', borderColor: '#2E7D32' },
  hintChipText: { fontSize: 14, color: '#374151', fontWeight: '600' },
  hintChipTextActive: { color: '#1B5E20' },
  pronunciationHint: { fontSize: 13, color: '#B45309', marginBottom: 14 },
  submitButton: { backgroundColor: '#2E7D32', padding: 14, borderRadius: 12, alignItems: 'center' },
  submitDisabled: { opacity: 0.5 },
  submitButtonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
});

export default FillBlank;
