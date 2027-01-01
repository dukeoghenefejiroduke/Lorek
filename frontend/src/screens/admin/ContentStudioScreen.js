import React, { useState, useEffect, useContext, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Audio } from 'expo-av';
import { MaterialIcons } from '@expo/vector-icons';
import { adminAPI, contentAPI, audioAPI, resolveMediaUrl } from '../../services/api';
import { get as getStored } from '../../services/storage';
import { ThemeContext, lightTheme } from '../../context/ThemeContext';
import { toText, normalizeDialect } from '../../utils/localizedText';

const DIALECT_TAGS = {
  IZON: ['Kolokuma', 'Mein', 'Tarakiri'],
  OGBIA: ['Agholo (Kolo)', 'Oloibiri', 'Anyama'],
  EPIE: ['Epie', 'Atissa'],
};

export default function ContentStudioScreen() {
  const { theme = lightTheme } = useContext(ThemeContext) || {};
  const [hierarchy, setHierarchy] = useState([]);
  const [pendingItems, setPendingItems] = useState([]);
  const [reviewedItems, setReviewedItems] = useState([]);
  const [coverage, setCoverage] = useState(null);
  const [selectedDialects, setSelectedDialects] = useState({});
  const [playingId, setPlayingId] = useState(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [authError, setAuthError] = useState('');
  const [loading, setLoading] = useState(false);

  const soundRef = useRef(null);
  const objectUrlRef = useRef(null);

  useEffect(() => {
    loadAll();
    return () => {
      cleanupPlayback();
    };
  }, []);

  const cleanupPlayback = async () => {
    if (soundRef.current) {
      try {
        await soundRef.current.unloadAsync();
      } catch (_err) {
        // Ignore cleanup errors
      }
      soundRef.current = null;
    }
    if (Platform.OS === 'web' && objectUrlRef.current && typeof URL !== 'undefined') {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setPlayingId(null);
  };

  const normalizePendingAudioItem = (raw) => {
    const isProdAudio = Boolean(raw?.wordId && raw?.contributionId);
    const id = isProdAudio ? `audio-${raw.contributionId}` : (raw?.id || raw?._id);
    const contributorName =
      raw?.contributorName ||
      raw?.submittedBy?.username ||
      raw?.submittedBy?.profile?.firstName ||
      'Contributor';
    return {
      ...raw,
      id,
      _id: id,
      kind: raw?.kind || (isProdAudio ? 'audio' : 'phrase'),
      word: raw?.word || raw?.izonWord || '',
      english: raw?.english || raw?.englishTranslation || '',
      languageCode: String(raw?.languageCode || raw?.lang || '').toUpperCase(),
      dialect: raw?.dialect || null,
      permissionToPublish: raw?.permissionToPublish === true,
      contributorName,
      isProdAudio,
    };
  };

  const loadAll = async () => {
    setLoading(true);
    setStatusMsg('');
    setAuthError('');
    try {
      const [hRes, pRes, paRes, allRes, cRes] = await Promise.allSettled([
        contentAPI.getHierarchy(),
        adminAPI.getPendingContent(),
        adminAPI.getPendingAudio(),
        adminAPI.getAllModeration(),
        audioAPI.getCoverage(),
      ]);
      if (hRes.status === 'fulfilled') {
        setHierarchy(hRes.value?.data?.data || []);
      }

      const mergedPending = [];
      const seenIds = new Set();
      const pushUnique = (item) => {
        const normalized = normalizePendingAudioItem(item);
        if (!normalized.id || seenIds.has(normalized.id)) return;
        seenIds.add(normalized.id);
        mergedPending.push(normalized);
      };

      if (paRes.status === 'fulfilled') {
        const list = paRes.value?.data?.data || [];
        if (Array.isArray(list)) list.forEach(pushUnique);
      } else if (paRes.reason?.status === 401 || paRes.reason?.status === 403 || paRes.reason?.response?.status === 401 || paRes.reason?.response?.status === 403) {
        setAuthError('Reviewer or admin sign-in is required to view private pending submissions and moderate audio.');
      }

      if (pRes.status === 'fulfilled') {
        const rawData = pRes.value?.data?.data;
        if (Array.isArray(rawData)) {
          rawData.forEach(pushUnique);
        } else if (rawData && Array.isArray(rawData.vocabulary)) {
          rawData.vocabulary.forEach((v) => pushUnique({ ...v, kind: 'vocabulary' }));
        }
      } else if (pRes.reason?.status === 401 || pRes.reason?.status === 403 || pRes.reason?.response?.status === 401 || pRes.reason?.response?.status === 403) {
        setAuthError('Reviewer or admin sign-in is required to view private pending submissions and moderate audio.');
      }

      setPendingItems(mergedPending);

      if (allRes.status === 'fulfilled') {
        const allList = allRes.value?.data?.data || [];
        setReviewedItems(
          Array.isArray(allList) ? allList.filter((x) => x.status !== 'pending').slice(0, 15) : []
        );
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

  const handlePlayPrivateAudio = async (item) => {
    const id = item.id || item._id;
    if (playingId === id) {
      await cleanupPlayback();
      return;
    }
    await cleanupPlayback();
    setStatusMsg('');
    try {
      const streamUrl = item.audioStreamUrl || '';
      const isSignedAbsolute = /^https?:\/\//i.test(streamUrl);
      let source = null;

      if (isSignedAbsolute) {
        // Production backend presigned private R2 URL (plays on Android, iOS, and Web)
        source = { uri: streamUrl };
      } else if (item.isProdAudio) {
        setStatusMsg('Private audio preview URL is unavailable. Confirm R2 storage settings on the backend.');
        return;
      } else if (Platform.OS === 'web' && typeof URL !== 'undefined') {
        const res = await adminAPI.getPendingAudioBlob(id);
        const blob = res?.data;
        if (!blob) {
          setStatusMsg('Could not load private audio stream.');
          return;
        }
        const url = URL.createObjectURL(blob);
        objectUrlRef.current = url;
        source = { uri: url };
      } else {
        // Android / iOS native streaming against authenticated preview/proxy endpoint
        const resolvedUri = resolveMediaUrl(streamUrl || `/api/admin/audio/${id}/stream`);
        const token = await getStored('token');
        source = {
          uri: resolvedUri,
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        };
      }

      const { sound } = await Audio.Sound.createAsync(source, { shouldPlay: true });
      soundRef.current = sound;
      setPlayingId(id);
      sound.setOnPlaybackStatusUpdate((st) => {
        if (st.isLoaded && st.didJustFinish) {
          cleanupPlayback();
        }
      });
    } catch (err) {
      setStatusMsg(err?.response?.data?.message || err?.message || 'Unable to stream private audio.');
    }
  };

  const handleModerate = async (item, action) => {
    const id = item.id || item._id;
    const chosenDialect = selectedDialects[id] ?? normalizeDialect(item.dialect) ?? '';
    if (action === 'approve' && item.kind === 'audio' && item.permissionToPublish !== true) {
      setStatusMsg('Cannot approve audio without explicit speaker permission to publish.');
      return;
    }
    if (action === 'approve' && item.kind === 'audio' && !chosenDialect) {
      setStatusMsg('Confirm the exact dialect before approving audio. We never guess a dialect.');
      return;
    }
    try {
      const res = item.isProdAudio
        ? await adminAPI.verifyAudio({
            wordId: item.wordId,
            contributionId: item.contributionId,
            action,
            dialect: chosenDialect || undefined,
          })
        : await adminAPI.moderateContent(id, {
            action,
            dialect: chosenDialect || undefined,
            publishToLive: action === 'approve',
          });
      setStatusMsg(
        res?.data?.message || (action === 'approve' ? 'Approved and published.' : 'Rejected and kept private.')
      );
      await cleanupPlayback();
      await loadAll();
    } catch (err) {
      setStatusMsg(err?.response?.data?.message || err?.response?.data?.error || err?.message || 'Moderation action failed.');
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

      {authError ? (
        <View style={styles.authErrorBanner}>
          <MaterialIcons name="lock" size={18} color="#991B1B" />
          <Text style={styles.authErrorText}>{authError}</Text>
        </View>
      ) : null}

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
            const exactLang = String(item.languageCode || '').toUpperCase();
            const dialectOptions = DIALECT_TAGS[exactLang] || [];
            const activeDialect = selectedDialects[id] ?? normalizeDialect(item.dialect) ?? '';
            const hasPerm = item.permissionToPublish === true;
            const isAudio = item.kind === 'audio';

            return (
              <View key={id} style={styles.modCard}>
                <View style={styles.modTop}>
                  <Text style={styles.modKind}>{String(item.kind || 'phrase').toUpperCase()}</Text>
                  <Text style={styles.modPrivate}>PRIVATE · PENDING</Text>
                  <Text style={styles.modLang}>{exactLang || 'UNSPECIFIED'}</Text>
                </View>

                <Text style={styles.modWord}>{toText(item.word)}</Text>
                {item.english ? <Text style={styles.modEnglish}>{toText(item.english)}</Text> : null}
                {item.howItSounds ? <Text style={styles.modSound}>Say: {toText(item.howItSounds)}</Text> : null}
                <Text style={styles.modMeta}>
                  Submitted Dialect: {activeDialect || 'Not specified'} · By {toText(item.contributorName, 'Contributor')}
                </Text>
                <Text style={hasPerm ? styles.permOk : styles.permMissing}>
                  {hasPerm ? 'Permission to publish: Granted' : 'Permission to publish: MISSING'}
                </Text>

                {isAudio && item.audioStreamUrl ? (
                  <TouchableOpacity
                    style={styles.playPrivateBtn}
                    onPress={() => handlePlayPrivateAudio(item)}
                  >
                    <MaterialIcons name={playingId === id ? 'stop' : 'play-arrow'} size={18} color="#fff" />
                    <Text style={styles.actionText}>
                      {playingId === id ? 'Stop Private Clip' : 'Play Private Recording'}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {dialectOptions.length > 0 ? (
                  <>
                    <Text style={styles.dialectLabel}>Confirm exact dialect before publishing:</Text>
                    <View style={styles.dialectRow}>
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
                  </>
                ) : null}

                <View style={styles.modActions}>
                  <TouchableOpacity
                    style={[styles.approveBtn, isAudio && !hasPerm && styles.disabledBtn]}
                    onPress={() => handleModerate(item, 'approve')}
                    disabled={isAudio && !hasPerm}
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

      {reviewedItems.length > 0 ? (
        <View style={[styles.card, { backgroundColor: theme.card }]}>
          <View style={styles.sectionHeader}>
            <MaterialIcons name="history" size={20} color="#4B5563" />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Recent Decisions</Text>
          </View>
          {reviewedItems.map((item) => (
            <View key={item.id || item._id} style={styles.historyRow}>
              <Text style={styles.historyText}>
                {toText(item.word)} ({item.languageCode}{item.dialect ? ` · ${item.dialect}` : ''})
              </Text>
              <Text style={item.status === 'approved' ? styles.statusApproved : styles.statusRejected}>
                {item.status === 'approved' ? 'APPROVED' : 'REJECTED (PRIVATE)'}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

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
  authErrorBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FCA5A5', padding: 12, borderRadius: 10, marginBottom: 12 },
  authErrorText: { flex: 1, color: '#991B1B', fontWeight: '600', fontSize: 12 },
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
  modTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' },
  modKind: { fontSize: 10, fontWeight: '800', color: '#92400E', backgroundColor: '#FEF3C7', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  modPrivate: { fontSize: 10, fontWeight: '700', color: '#4B5563', backgroundColor: '#E5E7EB', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  modLang: { fontSize: 11, fontWeight: '700', color: '#1B5E20' },
  modWord: { fontSize: 17, fontWeight: '800', color: '#111827' },
  modEnglish: { fontSize: 14, color: '#374151', marginTop: 2 },
  modSound: { fontSize: 12, color: '#B45309', marginTop: 2 },
  modMeta: { fontSize: 11, color: '#6B7280', marginTop: 4 },
  permOk: { fontSize: 11, fontWeight: '700', color: '#065F46', marginTop: 3 },
  permMissing: { fontSize: 11, fontWeight: '700', color: '#991B1B', marginTop: 3 },
  playPrivateBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#0F766E', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, marginTop: 8, alignSelf: 'flex-start' },
  dialectLabel: { fontSize: 11, fontWeight: '700', color: '#374151', marginTop: 8, marginBottom: 4 },
  dialectRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  dialectChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: '#E5E7EB' },
  dialectChipActive: { backgroundColor: '#1B5E20' },
  dialectChipText: { fontSize: 11, fontWeight: '600', color: '#374151' },
  dialectChipTextActive: { color: '#fff' },
  modActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  approveBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: '#1B5E20', paddingVertical: 9, borderRadius: 8 },
  rejectBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: '#DC2626', paddingVertical: 9, paddingHorizontal: 14, borderRadius: 8 },
  disabledBtn: { opacity: 0.45 },
  actionText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  historyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#E5E7EB', gap: 8 },
  historyText: { flex: 1, fontSize: 12, color: '#374151', fontWeight: '600' },
  statusApproved: { fontSize: 10, fontWeight: '800', color: '#065F46' },
  statusRejected: { fontSize: 10, fontWeight: '800', color: '#991B1B' },
  subHeading: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  courseItem: { padding: 14, marginBottom: 10, borderRadius: 12, elevation: 1 },
  courseHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 6, gap: 8 },
  courseTitle: { fontSize: 15, fontWeight: 'bold' },
  sectionItem: { flexDirection: 'row', alignItems: 'center', marginLeft: 20, marginTop: 5, gap: 6 },
  sectionText: { fontSize: 13 },
  emptyText: { textAlign: 'center', fontStyle: 'italic', marginVertical: 10 },
});
