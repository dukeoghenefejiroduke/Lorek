import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { toText, normalizeDialect } from '../../utils/localizedText';

const normalizePairs = (exercise) => {
  if (Array.isArray(exercise?.matchingPairs) && exercise.matchingPairs.length > 0) {
    return exercise.matchingPairs.map((pair, idx) => ({
      pairId: pair.id || `p-${idx}`,
      left: { id: pair.left?.id || `l-${idx}`, text: toText(pair.left?.text ?? pair.left) },
      right: { id: pair.right?.id || `r-${idx}`, text: toText(pair.right?.text ?? pair.right) },
    }));
  }
  if (Array.isArray(exercise?.pairs) && exercise.pairs.length > 0) {
    return exercise.pairs.map((pair, idx) => ({
      pairId: pair.id || `p-${idx}`,
      left: { id: `l-${idx}`, text: toText(pair.left?.text ?? pair.left) },
      right: { id: `r-${idx}`, text: toText(pair.right?.text ?? pair.right) },
    }));
  }
  return [];
};

const deterministicShuffle = (items, seedStr) => {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) seed = (seed * 31 + seedStr.charCodeAt(i)) % 99991;
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (seed * 17 + 13) % 99991;
    const j = seed % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  if (arr.length > 1 && arr.every((x, i) => x.id === items[i].id)) {
    const tmp = arr[0];
    arr[0] = arr[1];
    arr[1] = tmp;
  }
  return arr;
};

const PAIR_COLORS = ['#DBEAFE', '#FCE7F3', '#FEF3C7', '#E0E7FF', '#DCFCE7', '#F3E8FF'];

const Matching = ({ exercise, onSubmit, disabled }) => {
  const exerciseKey = String(exercise?.id || exercise?._id || toText(exercise?.question));
  const pairs = useMemo(() => normalizePairs(exercise), [exerciseKey]);
  const shuffledRight = useMemo(
    () => deterministicShuffle(pairs.map((p) => p.right), exerciseKey),
    [pairs, exerciseKey]
  );

  const [selectedLeft, setSelectedLeft] = useState(null);
  const [matches, setMatches] = useState({}); // leftId -> rightId

  useEffect(() => {
    setSelectedLeft(null);
    setMatches({});
  }, [exerciseKey]);

  const handleSelectLeft = (leftId) => {
    if (disabled) return;
    if (matches[leftId]) {
      const next = { ...matches };
      delete next[leftId];
      setMatches(next);
      setSelectedLeft(leftId);
      return;
    }
    setSelectedLeft(selectedLeft === leftId ? null : leftId);
  };

  const handleSelectRight = (rightId) => {
    if (disabled || !selectedLeft) return;
    const next = { ...matches };
    // Clear any prior left pointing to this rightId
    Object.keys(next).forEach((k) => {
      if (next[k] === rightId) delete next[k];
    });
    next[selectedLeft] = rightId;
    setMatches(next);
    setSelectedLeft(null);
  };

  const handleCheck = () => {
    if (disabled || pairs.length === 0) return;
    const isCorrect = pairs.every((p) => matches[p.left.id] === p.right.id);
    const resultPairs = {};
    pairs.forEach((p) => {
      const chosenRight = pairs.find((x) => x.right.id === matches[p.left.id]);
      resultPairs[p.left.text] = chosenRight ? chosenRight.right.text : null;
    });
    onSubmit(resultPairs, isCorrect);
  };

  const matchedCount = Object.keys(matches).length;
  const dialect = normalizeDialect(exercise?.dialect);

  const getLeftColor = (leftId) => {
    const keys = Object.keys(matches);
    const idx = keys.indexOf(leftId);
    if (idx === -1) return null;
    return PAIR_COLORS[idx % PAIR_COLORS.length];
  };

  const getRightColor = (rightId) => {
    const keys = Object.keys(matches);
    const matchedLeft = keys.find((k) => matches[k] === rightId);
    if (!matchedLeft) return null;
    return getLeftColor(matchedLeft);
  };

  const getRightNumber = (rightId) => {
    const keys = Object.keys(matches);
    const matchedLeft = keys.find((k) => matches[k] === rightId);
    if (!matchedLeft) return null;
    return keys.indexOf(matchedLeft) + 1;
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.question}>{toText(exercise?.question || exercise?.prompt || 'Match the pairs:')}</Text>
        {dialect ? (
          <View style={styles.dialectBadge}>
            <Text style={styles.dialectText}>{dialect}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.helper}>Tap an item on the left, then tap its match on the right. Tap a matched item to clear it.</Text>

      <View style={styles.matchingContainer}>
        <View style={styles.column}>
          {pairs.map((pair) => {
            const bg = getLeftColor(pair.left.id);
            const matchNum = Object.keys(matches).indexOf(pair.left.id) + 1;
            return (
              <TouchableOpacity
                key={pair.left.id}
                style={[
                  styles.item,
                  bg && { backgroundColor: bg, borderColor: '#2E7D32' },
                  selectedLeft === pair.left.id && styles.selected,
                ]}
                onPress={() => handleSelectLeft(pair.left.id)}
                disabled={disabled}
              >
                <Text style={styles.itemText}>
                  {matchNum > 0 ? `${matchNum}. ` : ''}{pair.left.text}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={styles.column}>
          {shuffledRight.map((right) => {
            const bg = getRightColor(right.id);
            const num = getRightNumber(right.id);
            return (
              <TouchableOpacity
                key={right.id}
                style={[
                  styles.item,
                  bg && { backgroundColor: bg, borderColor: '#2E7D32' },
                ]}
                onPress={() => handleSelectRight(right.id)}
                disabled={disabled || !selectedLeft}
              >
                <Text style={styles.itemText}>
                  {num ? `${num}. ` : ''}{right.text}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.btnRow}>
        <TouchableOpacity
          style={[styles.resetButton, (disabled || matchedCount === 0) && styles.disabledBtn]}
          onPress={() => { setMatches({}); setSelectedLeft(null); }}
          disabled={disabled || matchedCount === 0}
        >
          <Text style={styles.resetButtonText}>Reset</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.submitButton, (disabled || matchedCount < pairs.length || pairs.length === 0) && styles.disabledBtn]}
          onPress={handleCheck}
          disabled={disabled || matchedCount < pairs.length || pairs.length === 0}
        >
          <Text style={styles.submitButtonText}>Check Matches ({matchedCount}/{pairs.length})</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { padding: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  question: { flex: 1, fontSize: 19, fontWeight: 'bold', color: '#111827' },
  dialectBadge: { backgroundColor: '#E8F5E9', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  dialectText: { fontSize: 11, fontWeight: '700', color: '#1B5E20' },
  helper: { fontSize: 12, color: '#6B7280', marginBottom: 14 },
  matchingContainer: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginBottom: 16 },
  column: { flex: 1, gap: 10 },
  item: { padding: 13, borderWidth: 1.5, borderColor: '#D1D5DB', borderRadius: 10, backgroundColor: '#fff', minHeight: 52, justifyContent: 'center' },
  selected: { borderColor: '#1B5E20', backgroundColor: '#E8F5E9' },
  itemText: { fontSize: 14, fontWeight: '600', color: '#111827' },
  btnRow: { flexDirection: 'row', gap: 10 },
  resetButton: { paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: '#D1D5DB', backgroundColor: '#fff', alignItems: 'center' },
  resetButtonText: { color: '#374151', fontSize: 14, fontWeight: '600' },
  submitButton: { flex: 1, backgroundColor: '#2E7D32', padding: 14, borderRadius: 12, alignItems: 'center' },
  disabledBtn: { opacity: 0.5 },
  submitButtonText: { color: '#fff', fontSize: 15, fontWeight: 'bold' },
});

export default Matching;
