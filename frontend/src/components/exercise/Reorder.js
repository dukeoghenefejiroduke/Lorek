import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { toText, toOptionLabel, normalizeDialect } from '../../utils/localizedText';

const buildTokens = (exercise) => {
  const source =
    (Array.isArray(exercise?.wordTiles) && exercise.wordTiles.length > 0 && exercise.wordTiles) ||
    (Array.isArray(exercise?.wordBank) && exercise.wordBank.length > 0 && exercise.wordBank) ||
    (Array.isArray(exercise?.options) && exercise.options.length > 0 && exercise.options) ||
    [];
  return source.map((word, idx) => ({
    uid: `tok-${idx}-${toOptionLabel(word)}`,
    raw: word,
    label: toOptionLabel(word),
  }));
};

const Reorder = ({ exercise, onSubmit, disabled }) => {
  const exerciseKey = exercise?.id || exercise?._id || toText(exercise?.question);
  const [selectedTokens, setSelectedTokens] = useState([]);
  const [availableTokens, setAvailableTokens] = useState(() => buildTokens(exercise));

  useEffect(() => {
    setSelectedTokens([]);
    setAvailableTokens(buildTokens(exercise));
  }, [exerciseKey]);

  const handleSelect = (token) => {
    if (disabled) return;
    setAvailableTokens((prev) => prev.filter((t) => t.uid !== token.uid));
    setSelectedTokens((prev) => [...prev, token]);
  };

  const handleRemove = (token) => {
    if (disabled) return;
    setSelectedTokens((prev) => prev.filter((t) => t.uid !== token.uid));
    setAvailableTokens((prev) => [...prev, token]);
  };

  const handleReset = () => {
    if (disabled) return;
    setSelectedTokens([]);
    setAvailableTokens(buildTokens(exercise));
  };

  const dialect = normalizeDialect(exercise?.dialect);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.question}>{toText(exercise?.question || exercise?.prompt || 'Build the sentence:')}</Text>
        {dialect ? (
          <View style={styles.dialectBadge}>
            <Text style={styles.dialectText}>{dialect}</Text>
          </View>
        ) : null}
      </View>

      <Text style={styles.label}>Your sentence (tap to remove):</Text>
      <View style={styles.selectedArea}>
        {selectedTokens.length === 0 ? (
          <Text style={styles.placeholder}>Tap words below in order...</Text>
        ) : (
          selectedTokens.map((token) => (
            <TouchableOpacity
              key={token.uid}
              style={[styles.wordChip, styles.selectedChip]}
              onPress={() => handleRemove(token)}
              disabled={disabled}
            >
              <Text style={styles.selectedWordText}>{token.label}</Text>
            </TouchableOpacity>
          ))
        )}
      </View>

      <Text style={styles.label}>Word bank:</Text>
      <View style={styles.availableArea}>
        {availableTokens.map((token) => (
          <TouchableOpacity
            key={token.uid}
            style={styles.wordChip}
            onPress={() => handleSelect(token)}
            disabled={disabled}
          >
            <Text style={styles.wordText}>{token.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {exercise?.wordOrderTip ? (
        <Text style={styles.tipText}>Word order tip: {toText(exercise.wordOrderTip)}</Text>
      ) : null}

      <View style={styles.btnRow}>
        <TouchableOpacity
          style={[styles.resetButton, (disabled || selectedTokens.length === 0) && styles.disabledBtn]}
          onPress={handleReset}
          disabled={disabled || selectedTokens.length === 0}
        >
          <Text style={styles.resetButtonText}>Clear</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.submitButton, (disabled || selectedTokens.length === 0) && styles.disabledBtn]}
          onPress={() => onSubmit(selectedTokens.map((t) => t.label))}
          disabled={disabled || selectedTokens.length === 0}
        >
          <Text style={styles.submitButtonText}>Check Answer</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { padding: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  question: { flex: 1, fontSize: 19, fontWeight: 'bold', color: '#111827' },
  dialectBadge: { backgroundColor: '#E8F5E9', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  dialectText: { fontSize: 11, fontWeight: '700', color: '#1B5E20' },
  label: { fontSize: 12, fontWeight: '600', color: '#6B7280', marginBottom: 6 },
  placeholder: { color: '#9CA3AF', fontStyle: 'italic', alignSelf: 'center', paddingVertical: 8 },
  selectedArea: { flexDirection: 'row', flexWrap: 'wrap', minHeight: 58, padding: 10, borderWidth: 1.5, borderColor: '#2E7D32', borderRadius: 12, marginBottom: 16, backgroundColor: '#F9FAFB', gap: 6 },
  availableArea: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 14, gap: 6 },
  wordChip: { paddingVertical: 9, paddingHorizontal: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 10 },
  selectedChip: { backgroundColor: '#E8F5E9', borderColor: '#2E7D32' },
  wordText: { fontSize: 15, color: '#111827', fontWeight: '600' },
  selectedWordText: { fontSize: 15, color: '#1B5E20', fontWeight: '700' },
  tipText: { fontSize: 12, color: '#92400E', backgroundColor: '#FFFBEB', padding: 10, borderRadius: 8, marginBottom: 14 },
  btnRow: { flexDirection: 'row', gap: 10 },
  resetButton: { paddingVertical: 14, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: '#D1D5DB', backgroundColor: '#fff', alignItems: 'center' },
  resetButtonText: { color: '#374151', fontSize: 15, fontWeight: '600' },
  submitButton: { flex: 1, backgroundColor: '#2E7D32', padding: 14, borderRadius: 12, alignItems: 'center' },
  disabledBtn: { opacity: 0.5 },
  submitButtonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
});

export default Reorder;
