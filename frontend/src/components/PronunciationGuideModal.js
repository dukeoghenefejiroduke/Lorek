import React, { useEffect, useState, useContext } from 'react';
import {
  Modal,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { MaterialIcons as Icon } from '@expo/vector-icons';
import { ThemeContext, lightTheme } from '../context/ThemeContext';
import { pronunciationAPI } from '../services/api';
import { getCachedPronunciationRules, cachePronunciationRules, DEFAULT_PRONUNCIATION_RULES } from '../services/offlineCache';

export default function PronunciationGuideModal({ visible, onClose, highlightText = '', language = 'IZON' }) {
  const { theme = lightTheme } = useContext(ThemeContext) || {};
  const [rules, setRules] = useState(DEFAULT_PRONUNCIATION_RULES);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const cached = await getCachedPronunciationRules();
        if (active && Array.isArray(cached) && cached.length > 0) {
          setRules(cached);
        }
        const res = await pronunciationAPI.getGuide();
        const list = res?.data?.rules || res?.data?.data || res?.rules || [];
        if (active && Array.isArray(list) && list.length > 0) {
          setRules(list);
          cachePronunciationRules(list).catch(() => {});
        }
      } catch (_err) {
        // Offline fallback already populated via DEFAULT_PRONUNCIATION_RULES / cache
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [visible]);

  const lowerHighlight = String(highlightText || '').toLowerCase();

  const isHighlighted = (rule) => {
    if (!lowerHighlight) return false;
    const sym = String(rule.symbol || '').toLowerCase();
    return sym
      .split(/[\s/`]+/)
      .filter(Boolean)
      .some((part) => lowerHighlight.includes(part));
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: theme.card || '#fff' }]}>
          <View style={[styles.header, { borderBottomColor: theme.border || '#E5E7EB' }]}>
            <View style={styles.headerTextWrap}>
              <Text style={[styles.title, { color: theme.primary || '#1B5E20' }]}>
                Pronunciation Guide
              </Text>
              <Text style={[styles.subtitle, { color: theme.subText || '#6B7280' }]}>
                Plain-English guide for gb, kp, soft vowels &amp; tones ({String(language || 'IZON').toUpperCase()})
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="Close pronunciation guide">
              <Icon name="close" size={24} color={theme.text || '#111827'} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            <View style={[styles.toneCard, { backgroundColor: '#FFF8E1', borderColor: '#F59E0B' }]}>
              <View style={styles.toneHeader}>
                <Icon name="graphic-eq" size={18} color="#B45309" />
                <Text style={styles.toneTitle}>Vowel Tones Quick Tip</Text>
              </View>
              <Text style={styles.toneText}>
                Izon and Ogbia are tonal languages. Keep your voice steady and relaxed on low syllables (no mark or grave accent), lift gently on accented syllables (´), and listen for the beat of doubled consonants (gb, kp) as one single pop.
              </Text>
            </View>

            {loading && rules.length === 0 ? (
              <ActivityIndicator size="small" color={theme.primary || '#1B5E20'} style={styles.loader} />
            ) : (
              rules.map((rule, idx) => {
                const matched = isHighlighted(rule);
                return (
                  <View
                    key={`${rule.symbol}-${idx}`}
                    style={[
                      styles.ruleCard,
                      {
                        backgroundColor: matched ? '#ECFDF5' : theme.background || '#F9FAFB',
                        borderColor: matched ? '#10B981' : theme.border || '#E5E7EB',
                      },
                    ]}
                  >
                    <View style={styles.ruleTopRow}>
                      <View style={[styles.symbolBadge, { backgroundColor: theme.primary || '#1B5E20' }]}>
                        <Text style={styles.symbolText}>{rule.symbol}</Text>
                      </View>
                      <View style={styles.ruleTitleWrap}>
                        <Text style={[styles.ruleName, { color: theme.text || '#111827' }]}>{rule.name}</Text>
                        {rule.appliesTo ? (
                          <Text style={[styles.appliesTo, { color: theme.subText || '#6B7280' }]}>{rule.appliesTo}</Text>
                        ) : null}
                      </View>
                      {matched ? (
                        <View style={styles.matchTag}>
                          <Text style={styles.matchTagText}>In this item</Text>
                        </View>
                      ) : null}
                    </View>

                    <Text style={[styles.soundsLike, { color: theme.text || '#111827' }]}>
                      Sounds like: <Text style={styles.bold}>{rule.soundsLike}</Text>
                    </Text>
                    {rule.mouthTip ? (
                      <Text style={[styles.mouthTip, { color: theme.subText || '#4B5563' }]}>
                        Tip: {rule.mouthTip}
                      </Text>
                    ) : null}
                    {rule.exampleWord ? (
                      <View style={[styles.exampleRow, { backgroundColor: theme.card || '#FFFFFF' }]}>
                        <Text style={[styles.exampleWord, { color: theme.primary || '#1B5E20' }]}>
                          {rule.exampleWord}
                        </Text>
                        <Text style={styles.exampleSound}>“{rule.exampleSoundsLike}”</Text>
                        <Text style={[styles.exampleMeaning, { color: theme.subText || '#6B7280' }]}>
                          — {rule.exampleMeaning}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </ScrollView>

          <View style={[styles.footer, { borderTopColor: theme.border || '#E5E7EB' }]}>
            <TouchableOpacity
              style={[styles.doneBtn, { backgroundColor: theme.primary || '#1B5E20' }]}
              onPress={onClose}
            >
              <Text style={styles.doneBtnText}>Got it</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '86%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerTextWrap: {
    flex: 1,
    paddingRight: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
  },
  body: {
    paddingHorizontal: 16,
  },
  bodyContent: {
    paddingVertical: 14,
    gap: 10,
  },
  toneCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 4,
  },
  toneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  toneTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
  },
  toneText: {
    fontSize: 12,
    color: '#78350F',
    lineHeight: 18,
  },
  loader: {
    marginVertical: 20,
  },
  ruleCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 5,
  },
  ruleTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 2,
  },
  symbolBadge: {
    minWidth: 48,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    alignItems: 'center',
  },
  symbolText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
  },
  ruleTitleWrap: {
    flex: 1,
  },
  ruleName: {
    fontSize: 15,
    fontWeight: '700',
  },
  appliesTo: {
    fontSize: 11,
  },
  matchTag: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  matchTagText: {
    color: '#065F46',
    fontSize: 10,
    fontWeight: '700',
  },
  soundsLike: {
    fontSize: 13,
  },
  bold: {
    fontWeight: '700',
  },
  mouthTip: {
    fontSize: 12,
    lineHeight: 17,
  },
  exampleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 4,
  },
  exampleWord: {
    fontSize: 13,
    fontWeight: '700',
  },
  exampleSound: {
    fontSize: 12,
    color: '#B45309',
    fontWeight: '600',
  },
  exampleMeaning: {
    fontSize: 12,
  },
  footer: {
    padding: 14,
    borderTopWidth: 1,
  },
  doneBtn: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  doneBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
});
