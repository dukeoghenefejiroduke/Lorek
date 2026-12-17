import SafeAreaContainer from '../../components/SafeAreaContainer';
import React, { useState, useEffect, useRef, useContext, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Image,
  Animated,
  Dimensions,
  Platform,
  StatusBar,
  ScrollView,
  Modal,
  Easing,
  Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons, FontAwesome5, Ionicons } from '@expo/vector-icons';
import haptics from '../../utils/haptics';
import { BlurView } from 'expo-blur';
import { lessonAPI } from '../../services/api';
// Removed unused AsyncStorage import
import { ThemeContext, lightTheme } from '../../context/ThemeContext';
import { LanguageContext } from '../../context/LanguageContext';
import ScreenHeader from '../../components/ScreenHeader';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import { handleGlobalError } from '../../utils/errorHandler';
import LoadingOverlay from '../../components/LoadingOverlay';
import { toText } from '../../utils/localizedText';

const { width } = Dimensions.get('window');

const LessonsScreen = ({ navigation, route }) => {
  const { unitId } = route?.params || {};
  const { activeLanguage } = useContext(LanguageContext);
  const [lessons, setLessons] = useState([]);
  const [filter, setFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLesson, setSelectedLesson] = useState(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ total: 0, completed: 0, inProgress: 0, totalPoints: 0 });
  const [languageSwitcherVisible, setLanguageSwitcherVisible] = useState(false);

   const contextValue = useContext(ThemeContext) || {};
   const { isDarkMode, theme } = contextValue;

  // Use useMemo for filtering logic to avoid unnecessary re-renders and simplify code
  const filteredLessons = useMemo(() => {
    const lessonsArray = Array.isArray(lessons) ? lessons : [];
    let filtered = [...lessonsArray];

    // Apply level filter
    if (filter !== 'all') {
      filtered = filtered.filter(lesson => lesson?.level === filter);
    }

    // Apply search
    if (searchQuery) {
      filtered = filtered.filter(lesson =>
        (lesson?.title?.english || lesson?.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (lesson?.description?.english || lesson?.description || '').toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    return filtered;
  }, [lessons, filter, searchQuery]);

  // Animation values
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(50)).current;
  const scaleAnim = useRef(new Animated.Value(0.95)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;

const interpolatedRotate = rotateAnim.interpolate({
  inputRange: [0, 1],
  outputRange: ['0deg', '360deg'],  // Full circle over 20 seconds
});

  useEffect(() => {
    // Start animations
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 800,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        friction: 8,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 8,
        useNativeDriver: true,
      }),
    ]).start();

    // Rotate animation for background pattern
    Animated.loop(
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration: 20000,
        useNativeDriver: true,
      })
    ).start();
  }, []);

  useEffect(() => {
    fetchLessons();
  }, [activeLanguage, unitId]);
const fetchLessons = async () => {
  try {
    setLoading(true);
    console.log('DEBUG: Fetching lessons for unitId:', unitId);
    const response = await lessonAPI.getAll({  
      unitId: unitId,
      lang: activeLanguage?.code || 'IZON',
      includeProgress: 'true'
    });

    const data = response.data?.data || [];
    console.log('DEBUG: Lessons fetched:', data.length, 'lessons.');
    // Optionally log titles to confirm grouping
    // console.log('DEBUG: Lessons:', data.map(l => l.title.english));

    setLessons(data);

    // Calculate stats using the correct 'data' variable
    const total = data.length;
//...
    const completed = data.filter(l => l.userProgress?.completed).length;
    const inProgress = data.filter(l => l.userProgress && !l.userProgress.completed).length;
    
    // Note: Backend uses 'estimatedTime.rewards.points' or similar, 
    // adjust this reduce based on your Lesson Model XP field
    const totalPoints = data.reduce((acc, l) => acc + (l.rewards?.points || 0), 0);
    
    setStats({ total, completed, inProgress, totalPoints });
  } catch (error) {
    handleGlobalError(error, 'Lessons Fetch');
    setLessons([]); 
  } finally {
    setLoading(false);
  }
};


  const handleLessonPress = (lesson) => {
    haptics.impactLight();
    setSelectedLesson(lesson);
    setModalVisible(true);
  };

  const startLesson = (lesson) => {
    if (lesson.isUnlocked === false) {
      Alert.alert('Lesson Locked', 'Please complete the previous lessons first to unlock this content.');
      return;
    }
    setModalVisible(false);
    navigation.navigate('LessonDetail', { lessonId: lesson._id });
  };

  const getLevelColor = (level) => {
    switch (level) {
      case 'beginner': return ['#4CAF50', '#2E7D32'];
      case 'intermediate': return ['#FF9800', '#F57C00'];
      case 'advanced': return ['#F44336', '#C62828'];
      default: return ['#2196F3', '#1565C0'];
    }
  };

  const getLevelIcon = (level) => {
    switch (level) {
      case 'beginner': return '🌱';
      case 'intermediate': return '🌿';
      case 'advanced': return '🌳';
      default: return '📚';
    }
  };

  const renderProgressBar = (progress) => (
    <View style={styles.progressBarContainer}>
      <View style={[styles.progressBar, { width: `${progress}%` }]} />
    </View>
  );

  const renderPathNode = ({ item, index }) => {
    const isLocked = item.isUnlocked === false;
    const progress = item.progress || 0;
    const isCompleted = progress >= 100 || item.userProgress?.completed;
    
    // Serpentine horizontal offset pattern: 0 -> 95 -> 0 -> -95
    const offsets = [0, 95, 0, -95];
    const translateX = offsets[index % offsets.length];

    let nodeColors = ['#4CAF50', '#2E7D32'];
    let iconName = 'star';

    if (isLocked) {
      nodeColors = ['#9E9E9E', '#616161'];
      iconName = 'lock';
    } else if (isCompleted) {
      nodeColors = ['#FFD700', '#FFA000'];
      iconName = 'emoji-events';
    } else {
      nodeColors = ['#58CC02', '#46A302'];
      iconName = 'play-arrow';
    }

    return (
      <View style={[styles.pathNodeRow, { transform: [{ translateX }] }]}>
        <TouchableOpacity
          style={[styles.pathNodeButton, isCompleted && styles.completedNodeShadow]}
          onPress={() => handleLessonPress(item)}
          activeOpacity={0.8}
        >
          <LinearGradient
            colors={nodeColors}
            style={styles.pathNodeCircle}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
          >
            <MaterialIcons name={iconName} size={32} color="#fff" />
          </LinearGradient>
          
          <View style={styles.nodeBadge}>
            <Text style={styles.nodeBadgeText}>{item.level ? item.level.charAt(0).toUpperCase() : 'L'}</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.nodeTitleCard, { backgroundColor: theme.card || '#fff' }]}
          onPress={() => handleLessonPress(item)}
          activeOpacity={0.8}
        >
          <Text style={[styles.nodeLessonTitle, { color: theme.text || '#333' }]} numberOfLines={1}>
            {toText(item?.title)}
          </Text>
          <View style={styles.nodeMetaRow}>
            <Text style={[styles.nodeMetaText, { color: theme.subText || '#666' }]}>
              {item.vocabulary?.length || 5} words • {item.points || 10} XP
            </Text>
            {progress > 0 && !isCompleted && (
              <Text style={styles.nodeProgressText}>{progress}%</Text>
            )}
          </View>
        </TouchableOpacity>
      </View>
    );
  };

  const renderHeader = () => (
    <View>
      <ScreenHeader 
        title="Learning Path"
        showLanguageSelector={true}
        onLanguagePress={() => setLanguageSwitcherVisible(true)}
        onBackPress={() => navigation.goBack()}
      />
      
      {/* Stats Overview */}
      <View style={[styles.statsContainer, { paddingHorizontal: 20 }]}>
        <View style={[styles.statCard, { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
          <Text style={[styles.statNumber, { color: theme.accent }]}>{stats.total}</Text>
          <Text style={styles.statLabel}>Total Lessons</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
          <Text style={[styles.statNumber, { color: theme.accent }]}>{stats.completed}</Text>
          <Text style={styles.statLabel}>Completed</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
          <Text style={[styles.statNumber, { color: theme.accent }]}>{stats.inProgress}</Text>
          <Text style={styles.statLabel}>In Progress</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
          <Text style={[styles.statNumber, { color: theme.accent }]}>{stats.totalPoints}</Text>
          <Text style={styles.statLabel}>Total XP</Text>
        </View>
      </View>

      {/* Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.filterScroll, { paddingHorizontal: 20 }]}
      >
        {['all', 'beginner', 'intermediate', 'advanced'].map((level) => (
          <TouchableOpacity
            key={level}
            style={[
              styles.filterChip,
              filter === level && { backgroundColor: theme.accent },
            ]}
            onPress={() => {
              setFilter(level);
              haptics.impactLight();
            }}
          >
            <Text
              style={[
                styles.filterChipText,
                filter === level && { color: theme.headerGradient[0] },
              ]}
            >
              {level.charAt(0).toUpperCase() + level.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );

  if (loading) {
    return <LoadingOverlay visible={loading} message="Loading lessons..." />;
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle="light-content" backgroundColor={isDarkMode ? '#000' : '#1a4c2e'} />

      {/* Animated Background Pattern */}
      <Animated.View style={[styles.backgroundPattern, { transform: [{ rotate: interpolatedRotate }], opacity: isDarkMode ? 0.03 : 0.05 }]}>
        <Text style={[styles.patternText, { color: theme.text }]}>⚡ 𖦹 🔱 ⚡ 𖦹 🔱</Text>
      </Animated.View>

      <FlatList
        data={filteredLessons}
        renderItem={renderPathNode}
        keyExtractor={(item) => item._id}
        contentContainerStyle={[styles.list, { paddingBottom: 200 }]}
        ListHeaderComponent={renderHeader}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        updateCellsBatchingPeriod={50}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <View style={[styles.emptyIconContainer, { backgroundColor: theme.surface }]}>
              <FontAwesome5 name="book-open" size={40} color={theme.subText} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No Lessons Found</Text>
            <Text style={[styles.emptyText, { color: theme.subText }]}>
              {filter !== 'all' 
                ? `No ${filter} lessons are available at this moment. Try another level!` 
                : 'We are working on adding more lessons. Check back soon for new content!'}
            </Text>
            <TouchableOpacity 
              style={[styles.emptyButton, { backgroundColor: theme.primary }]}
              onPress={() => setFilter('all')}
            >
              <Text style={styles.emptyButtonText}>View All Lessons</Text>
            </TouchableOpacity>
          </View>
        }
        showsVerticalScrollIndicator={false}
        ListFooterComponent={<View style={{ height: 40 }} />}
      />

      {/* Lesson Detail Modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <BlurView intensity={isDarkMode ? 40 : 90} tint={isDarkMode ? 'dark' : 'light'} style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.card }]}>
            <LinearGradient
              colors={selectedLesson ? getLevelColor(selectedLesson.level) : theme.headerGradient}
              style={styles.modalHeader}
            >
              <Text style={styles.modalTitle}>Lesson Details</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color="#fff" />
              </TouchableOpacity>
            </LinearGradient>

            {selectedLesson && (
              <ScrollView style={styles.modalBody}>
                {/* Lesson Icon */}
                <View style={styles.modalIconContainer}>
                  <View style={[styles.modalIcon, { backgroundColor: theme.card, shadowColor: '#000' }]}>
                    <Text style={styles.modalIconText}>
                      {getLevelIcon(selectedLesson.level)}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.modalLessonTitle, { color: theme.text }]}>{toText(selectedLesson?.title)}</Text>
                
                <View style={[styles.modalLevelBadge, { backgroundColor: `${theme.success}20` }]}>
                  <Text style={[styles.modalLevelText, { color: theme.success }]}>{toText(selectedLesson?.level)}</Text>
                </View>

                <Text style={[styles.modalDescription, { color: theme.subText }]}>{toText(selectedLesson?.description)}</Text>

                {/* Lesson Stats Grid */}
                <View style={[styles.modalStatsGrid, { backgroundColor: theme.background }]}>
                  <View style={styles.modalStatItem}>
                    <MaterialIcons name="menu-book" size={24} color={theme.success} />
                    <Text style={[styles.modalStatValue, { color: theme.text }]}>
                      {selectedLesson.vocabulary?.length || 0}
                    </Text>
                    <Text style={[styles.modalStatLabel, { color: theme.subText }]}>Words</Text>
                  </View>
                  <View style={styles.modalStatItem}>
                    <MaterialIcons name="timer" size={24} color={theme.warning} />
                    <Text style={[styles.modalStatValue, { color: theme.text }]}>
                      {selectedLesson.duration || 15}
                    </Text>
                    <Text style={[styles.modalStatLabel, { color: theme.subText }]}>Minutes</Text>
                  </View>
                  <View style={styles.modalStatItem}>
                    <MaterialIcons name="stars" size={24} color={theme.accent} />
                    <Text style={[styles.modalStatValue, { color: theme.text }]}>
                      {selectedLesson.points || 10}
                    </Text>
                    <Text style={[styles.modalStatLabel, { color: theme.subText }]}>XP</Text>
                  </View>
                </View>

                {/* Lesson Content Preview */}
                <View style={styles.modalSection}>
                  <Text style={[styles.modalSectionTitle, { color: theme.text }]}>What you'll learn</Text>
                  {selectedLesson.vocabulary?.slice(0, 5).map((word, index) => (
                    <View key={index} style={[styles.wordItem, { borderBottomColor: theme.border }]}>
                      <Text style={[styles.wordIzon, { color: theme.text }]}>{toText(word?.izon || word?.izonWord || word?.word)}</Text>
                      <Text style={[styles.wordEnglish, { color: theme.subText }]}> - {toText(word?.english || word?.englishTranslation)}</Text>
                    </View>
                  ))}
                  {selectedLesson.vocabulary?.length > 5 && (
                    <Text style={[styles.moreText, { color: theme.subText }]}>+{selectedLesson.vocabulary.length - 5} more words</Text>
                  )}
                </View>

                {/* Prerequisites */}
                {selectedLesson.prerequisites?.length > 0 && (
                  <View style={styles.modalSection}>
                    <Text style={[styles.modalSectionTitle, { color: theme.text }]}>Prerequisites</Text>
                    {selectedLesson.prerequisites.map((pre, index) => (
                      <View key={index} style={styles.prerequisiteItem}>
                        <MaterialIcons name="check-circle" size={16} color={theme.success} />
                        <Text style={[styles.prerequisiteText, { color: theme.subText }]}>{toText(pre)}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {/* Action Buttons */}
                <View style={styles.modalActions}>
                  <TouchableOpacity
                    style={[styles.modalActionButton, styles.startLessonButton, { backgroundColor: theme.primary }]}
                    onPress={() => startLesson(selectedLesson)}
                  >
                    <Text style={styles.startLessonText}>
                      {selectedLesson.progress > 0 ? 'Continue Lesson' : 'Start Lesson'}
                    </Text>
                    <MaterialIcons name="arrow-forward" size={20} color="#fff" />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.modalActionButton, styles.saveButton, { borderColor: theme.primary }]}
                  >
                    <MaterialIcons name="bookmark-border" size={20} color={theme.primary} />
                    <Text style={[styles.saveButtonText, { color: theme.primary }]}>Save for Later</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            )}
          </View>
        </BlurView>
      </Modal>
      <LanguageSwitcher
        visible={languageSwitcherVisible}
        onClose={() => setLanguageSwitcherVisible(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    // Background color is handled dynamically in the component
  },
  backgroundPattern: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    opacity: 0.05,
  },
  patternText: {
    fontSize: 40,
    color: '#1a4c2e',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f7fa',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 16,
    color: '#666',
  },
  header: {
    paddingTop: Platform.OS === 'ios' ? 60 : 40,
    paddingBottom: 20,
    paddingHorizontal: 20,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    marginBottom: 15,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  searchButton: {
    padding: 8,
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  statCard: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
    padding: 10,
    borderRadius: 12,
    flex: 0.23,
  },
  statNumber: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFD700',
  },
  statLabel: {
    fontSize: 10,
    color: '#fff',
    opacity: 0.9,
    marginTop: 2,
  },
  filterScroll: {
    flexDirection: 'row',
  },
  filterChip: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 10,
  },
  activeFilterChip: {
    backgroundColor: '#FFD700',
  },
  filterChipText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '500',
  },
  activeFilterChipText: {
    color: '#1a4c2e',
  },
  list: {
    paddingBottom:100,
  },
  cardWrapper: {
    marginHorizontal: 20,
    marginBottom: 15,
    borderRadius: 20,
    overflow: 'hidden',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
  },
  lessonCard: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  cardGradient: {
    padding: 20,
    position: 'relative',
  },
  levelBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    marginBottom: 15,
    gap: 6,
  },
  levelIcon: {
    fontSize: 14,
  },
  levelText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  cardContent: {
    gap: 12,
  },
  lessonTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
  },
  lessonDescription: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.9)',
    lineHeight: 20,
  },
  lessonStats: {
    flexDirection: 'row',
    gap: 15,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statText: {
    color: '#fff',
    fontSize: 12,
    opacity: 0.9,
  },
  progressSection: {
    marginTop: 5,
  },
  progressBarContainer: {
    height: 6,
    backgroundColor: 'rgba(255,255,255,0.3)',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 5,
  },
  progressBar: {
    height: '100%',
    backgroundColor: '#FFD700',
    borderRadius: 3,
  },
  progressText: {
    color: '#fff',
    fontSize: 11,
    opacity: 0.8,
    textAlign: 'right',
  },
  startButtonContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 5,
  },
  startButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  cardDecoration: {
    position: 'absolute',
    right: 0,
    bottom: 0,
  },
  circle1: {
    position: 'absolute',
    right: -20,
    bottom: -20,
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  circle2: {
    position: 'absolute',
    right: -40,
    bottom: -40,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 30,
  },
  emptyIconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginTop: 0,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
  },
  emptyButton: {
    paddingHorizontal: 25,
    paddingVertical: 12,
    borderRadius: 25,
  },
  emptyButtonText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
  },
  modalBody: {
    padding: 20,
  },
  modalIconContainer: {
    alignItems: 'center',
    marginTop: -50,
    marginBottom: 15,
  },
  modalIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  modalIconText: {
    fontSize: 40,
  },
  modalLessonTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    textAlign: 'center',
    marginBottom: 8,
  },
  modalLevelBadge: {
    alignSelf: 'center',
    backgroundColor: '#e8f5e9',
    paddingHorizontal: 15,
    paddingVertical: 5,
    borderRadius: 20,
    marginBottom: 15,
  },
  modalLevelText: {
    color: '#4CAF50',
    fontSize: 14,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  modalDescription: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 20,
  },
  modalStatsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: '#f5f5f5',
    borderRadius: 15,
    padding: 15,
    marginBottom: 20,
  },
  modalStatItem: {
    alignItems: 'center',
    gap: 4,
  },
  modalStatValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    marginTop: 4,
  },
  modalStatLabel: {
    fontSize: 12,
    color: '#666',
  },
  modalSection: {
    marginBottom: 20,
  },
  modalSectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 12,
  },
  wordItem: {
    flexDirection: 'row',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  wordIzon: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  wordEnglish: {
    fontSize: 16,
    color: '#666',
  },
  moreText: {
    fontSize: 14,
    color: '#999',
    fontStyle: 'italic',
    marginTop: 8,
  },
  prerequisiteItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  prerequisiteText: {
    fontSize: 14,
    color: '#666',
    flex: 1,
  },
  modalActions: {
    gap: 10,
    marginTop: 10,
    marginBottom: 20,
  },
  modalActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    borderRadius: 12,
    gap: 8,
  },
  startLessonButton: {
    backgroundColor: '#4CAF50',
  },
  startLessonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  saveButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#4CAF50',
  },
  saveButtonText: {
    color: '#4CAF50',
    fontSize: 16,
    fontWeight: '600',
  },
  pathNodeRow: {
    alignItems: 'center',
    marginVertical: 20,
    width: '100%',
  },
  pathNodeButton: {
    width: 82,
    height: 82,
    borderRadius: 41,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    position: 'relative',
  },
  completedNodeShadow: {
    shadowColor: '#FFD700',
    shadowOpacity: 0.5,
    shadowRadius: 10,
  },
  pathNodeCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    justifyContent: 'center',
    alignItems: 'center',
  },
  nodeBadge: {
    position: 'absolute',
    bottom: -4,
    backgroundColor: '#333',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#fff',
  },
  nodeBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
  nodeTitleCard: {
    marginTop: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
    maxWidth: 220,
    alignItems: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  nodeLessonTitle: {
    fontSize: 15,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  nodeMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  nodeMetaText: {
    fontSize: 11,
  },
  nodeProgressText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#4CAF50',
  },
});

export default LessonsScreen;
