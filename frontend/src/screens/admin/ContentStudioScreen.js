import React, { useState, useEffect, useContext } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { adminAPI, contentAPI, audioAPI } from '../../services/api';
import { ThemeContext, lightTheme } from '../../context/ThemeContext';
import { toText, normalizeDialect } from '../../utils/localizedText';

const DIALECT_TAGS = {
  IZON: ['Kolokuma', 'Mein', 'Tarakiri'],
  OGBIA: ['Kolo', 'Oloibiri', 'Anyibul'],
};

export default function ContentStudioScreen() {
  const { theme = lightTheme } = useContext(ThemeContext) || {};
  const [hierarchy, setHierarchy] = useState([]);
  const [pendingItems, setPendingItems] = useState([]);
  const [coverage, setCoverage] = useState(null);
  const [selectedDialects, setSelectedDialects] = useState({});
  const [statusMsg, setStatusMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadAll();
  }, []);

  const loadAll = async () => {
    setLoading(true);
    setStatusMsg('');
    try {
      const [hRes, pRes, cRes] = await Promise.allSettled([
        contentAPI.getHierarchy(),
        adminAPI.getPendingContent(),
        audioAPI.getCoverage(),
      ]);
      if (hRes.status === 'fulfilled') {
        setHierarchy(hRes.value?.data?.data || []);
      }
      if (pRes.status === 'fulfilled') {
        const list = pRes.value?.data?.data || [];
        setPendingItems(Array.isArray(list) ? list : []);
      }
      if (cRes.status === 'fulfilled') {
        setCoverage(cRes.value?.data?.data || null);
      }
    } catch (_err) {
      setStatusMsg('Could not load Content Studio data.');
    } finally {
      setLoading(false);
    }
  };

  const handleModerate = async (item, action) => {
    const id = item.id || item._id;
    const chosenDialect = selectedDialects[id] ?? normalizeDialect(item.dialect) ?? undefined;
    try {
      const res = await adminAPI.moderateContent(id, {
        action,
        dialect: chosenDialect,
        publishToLive: action === 'approve',
      });
      setStatusMsg(res?.data?.message || (action === 'approve' ? 'Approved and published.' : 'Rejected.'));
      setPendingItems((prev) => prev.filter((x) => (x.id || x._id) !== id));
      const cRes = await audioAPI.getCoverage();
      if (cRes?.data?.data) setCoverage(cRes.data.data);
    } catch (err) {
      setStatusMsg(err?.message || 'Moderation action failed.');
    }
  };

  return (
    <ScrollView contentContainerStyle={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: theme.text }]}>Content Studio &amp; Moderation</Text>
        <TouchableOpacity style={styles.refreshBtn} onPress={loadAll}>
          <MaterialIcons name="refresh" size={18} color="#1B5E20" />
          <Text style={styles.refreshText}>Refresh</Text>
        </TouchableOpacity>
      </View>

      {statusMsg ? (
        <View style={styles.statusBanner}>
          <Text style={styles.statusText}>{statusMsg}</Text>
        </View>
      ) : null}

      {coverage?.summary ? (
        <View style={[styles.card, { backgroundColor: theme.card }]}>
          <View style={styles.sectionHeader}>
            <MaterialIcons name="graphic-eq" size={20} color="#1B5E20" />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Audio Coverage Report</Text>
          </View>
          <View style={styles.coverageRow}>
            <View style={styles.coverageBox}>
              <Text style={styles.coverageLang}>IZON (Top 200)</Text>
              <Text style={styles.coverageNum}>
                {coverage.summary.IZON?.recorded || 0}/{coverage.summary.IZON?.total || 200}
              </Text>
              <Text style={styles.coverageMissing}>
                {coverage.summary.IZON?.missing || 0} missing audio
              </Text>
            </View>
            <View style={styles.coverageBox}>
              <Text style={styles.coverageLang}>OGBIA</Text>
              <Text style={styles.coverageNum}>
                {coverage.summary.OGBIA?.recorded || 0}/{coverage.summary.OGBIA?.total || 0}
              </Text>
              <Text style={styles.coverageMissing}>
                {coverage.summary.OGBIA?.missing || 0} missing audio
              </Text>
            </View>
          </View>
        </View>
      ) : null}

      <View style={[styles.card, { backgroundColor: theme.card }]}>
        <View style={styles.sectionHeader}>
          <MaterialIcons name="gavel" size={20} color="#B45309" />
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Pending Moderation ({pendingItems.length})
          </Text>
        </View>
        {loading ? (
          <ActivityIndicator size="small" color="#4CAF50" style={styles.loader} />
        ) : pendingItems.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.subText }]}>
            No pending community uploads or phrases right now.
          </Text>
        ) : (
          pendingItems.map((item) => {
            const id = item.id || item._id;
            const langKey = String(item.languageCode || 'IZON').toUpperCase().startsWith('OGB') ? 'OGBIA' : 'IZON';
            const dialectOptions = DIALECT_TAGS[langKey] || [];
            const activeDialect = selectedDialects[id] ?? normalizeDialect(item.dialect) ?? '';

            return (
              <View key={id} style={styles.modCard}>
                <View style={styles.modTop}>
                  <Text style={styles.modKind}>{String(item.kind || 'phrase').toUpperCase()}</Text>
                  <Text style={styles.modLang}>{item.languageCode}</Text>
                </View>
                <Text style={styles.modWord}>{toText(item.word)}</Text>
                {item.english ? <Text style={styles.modEnglish}>{toText(item.english)}</Text> : null}
                {item.howItSounds ? <Text style={styles.modSound}>Say: {toText(item.howItSounds)}</Text> : null}
                <Text style={styles.modMeta}>By {toText(item.contributorName, 'Contributor')}</Text>

                <Text style={styles.dialectLabel}>Tag dialect before publishing:</Text>
                <View style={styles.dialectRow}>
                  <TouchableOpacity
                    style={[styles.dialectChip, !activeDialect && styles.dialectChipActive]}
                    onPress={() => setSelectedDialects((prev) => ({ ...prev, [id]: '' }))}
                  >
                    <Text style={[styles.dialectChipText, !activeDialect && styles.dialectChipTextActive]}>None</Text>
                  </TouchableOpacity>
                  {dialectOptions.map((d) => (
                    <TouchableOpacity
                      key={d}
                      style={[styles.dialectChip, activeDialect === d && styles.dialectChipActive]}
                      onPress={() => setSelectedDialects((prev) => ({ ...prev, [id]: d }))}
                    >
                      <Text style={[styles.dialectChipText, activeDialect === d && styles.dialectChipTextActive]}>
                        {d}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <View style={styles.modActions}>
                  <TouchableOpacity
                    style={styles.approveBtn}
                    onPress={() => handleModerate(item, 'approve')}
                  >
                    <MaterialIcons name="check" size={16} color="#fff" />
                    <Text style={styles.actionText}>Approve &amp; Publish</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.rejectBtn}
                    onPress={() => handleModerate(item, 'reject')}
                  >
                    <MaterialIcons name="close" size={16} color="#fff" />
                    <Text style={styles.actionText}>Reject</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}
      </View>

      <Text style={[styles.subHeading, { color: theme.text }]}>Curriculum Hierarchy</Text>
      {hierarchy.length === 0 ? (
        <Text style={[styles.emptyText, { color: theme.subText }]}>No units found in hierarchy.</Text>
      ) : (
        hierarchy.map((unit) => (
          <View key={unit._id || unit.id} style={[styles.courseItem, { backgroundColor: theme.card }]}>
            <View style={styles.courseHeader}>
              <MaterialIcons name="school" size={18} color="#4CAF50" />
              <Text style={[styles.courseTitle, { color: theme.text }]}>{toText(unit?.title)}</Text>
            </View>
            {(unit.lessons || []).map((lesson) => (
              <View key={lesson._id || lesson.id} style={styles.sectionItem}>
                <MaterialIcons name="menu-book" size={15} color="#2196F3" />
                <Text style={[styles.sectionText, { color: theme.subText }]}>
                  {toText(lesson?.title)} ({(lesson.exercises || []).length} exercises)
                </Text>
              </View>
            ))}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 40 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 },
  title: { fontSize: 20, fontWeight: 'bold' },
  refreshBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#E8F5E9', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  refreshText: { color: '#1B5E20', fontWeight: '700', fontSize: 12 },
  statusBanner: { backgroundColor: '#ECFDF5', borderWidth: 1, borderColor: '#10B981', padding: 10, borderRadius: 10, marginBottom: 12 },
  statusText: { color: '#065F46', fontWeight: '600', fontSize: 13 },
  card: { borderRadius: 12, padding: 14, marginBottom: 14, elevation: 2 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  coverageRow: { flexDirection: 'row', gap: 10 },
  coverageBox: { flex: 1, backgroundColor: '#F0FDF4', borderRadius: 10, padding: 12 },
  coverageLang: { fontSize: 12, fontWeight: '700', color: '#166534' },
  coverageNum: { fontSize: 22, fontWeight: '800', color: '#14532D', marginVertical: 2 },
  coverageMissing: { fontSize: 11, color: '#B45309', fontWeight: '600' },
  loader: { marginVertical: 14 },
  modCard: { backgroundColor: '#F9FAFB', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10, padding: 12, marginBottom: 10 },
  modTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  modKind: { fontSize: 10, fontWeight: '800', color: '#92400E', backgroundColor: '#FEF3C7', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  modLang: { fontSize: 11, fontWeight: '700', color: '#1B5E20' },
  modWord: { fontSize: 17, fontWeight: '800', color: '#111827' },
  modEnglish: { fontSize: 14, color: '#374151', marginTop: 2 },
  modSound: { fontSize: 12, color: '#B45309', marginTop: 2 },
  modMeta: { fontSize: 11, color: '#6B7280', marginTop: 4 },
  dialectLabel: { fontSize: 11, fontWeight: '700', color: '#374151', marginTop: 8, marginBottom: 4 },
  dialectRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  dialectChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: '#E5E7EB' },
  dialectChipActive: { backgroundColor: '#1B5E20' },
  dialectChipText: { fontSize: 11, fontWeight: '600', color: '#374151' },
  dialectChipTextActive: { color: '#fff' },
  modActions: { flexDirection: 'row', gap: 8 },
  approveBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: '#1B5E20', paddingVertical: 9, borderRadius: 8 },
  rejectBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: '#DC2626', paddingVertical: 9, paddingHorizontal: 14, borderRadius: 8 },
  actionText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  subHeading: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  courseItem: { padding: 14, marginBottom: 10, borderRadius: 12, elevation: 1 },
  courseHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 6, gap: 8 },
  courseTitle: { fontSize: 15, fontWeight: 'bold' },
  sectionItem: { flexDirection: 'row', alignItems: 'center', marginLeft: 20, marginTop: 5, gap: 6 },
  sectionText: { fontSize: 13 },
  emptyText: { textAlign: 'center', fontStyle: 'italic', marginVertical: 10 },
});
