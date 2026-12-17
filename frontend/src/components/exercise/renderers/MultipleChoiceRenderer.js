import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { toText, toOptionLabel, isOptionCorrect } from '../../../utils/localizedText';

const MultipleChoiceRenderer = ({ exercise, onComplete }) => {
  const [selected, setSelected] = useState(null);

  const handleSelect = (option) => {
    setSelected(option);
    const isCorrect = isOptionCorrect(option, exercise.correctAnswer);
    onComplete(isCorrect, toOptionLabel(option));
  };

  return (
    <View style={styles.container}>
      <Text style={styles.question}>{toText(exercise?.question)}</Text>
      {(exercise?.options || []).map((option, index) => {
        const isSelected = selected === option || (selected !== null && toOptionLabel(selected) === toOptionLabel(option));
        const isCorrect = isOptionCorrect(option, exercise.correctAnswer);
        return (
          <TouchableOpacity
            key={index}
            style={[styles.option, isSelected && (isCorrect ? styles.correct : styles.incorrect)]}
            onPress={() => handleSelect(option)}
            disabled={selected !== null}
          >
            <Text>{toOptionLabel(option)}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { padding: 20 },
  question: { fontSize: 18, marginBottom: 20 },
  option: { padding: 15, backgroundColor: '#f0f0f0', marginBottom: 10, borderRadius: 8 },
  correct: { backgroundColor: '#c8e6c9' },
  incorrect: { backgroundColor: '#ffcdd2' },
});

export default MultipleChoiceRenderer;
