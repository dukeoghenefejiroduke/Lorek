// components/AudioPlayer.js
import React, { useState, useEffect, useRef, useContext } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { Audio } from 'expo-av';
import haptics from '../utils/haptics';
import { MaterialIcons as Icon } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { ThemeContext, lightTheme } from '../context/ThemeContext';
import { normalizeDialect } from '../utils/localizedText';
import { resolveMediaUrl } from '../services/api';

export default function AudioPlayer({
  audioUrl,
  word,
  pronunciation,
  dialect,
  onRecord,
  onUploadPress,
  onRequestPress,
  onGuidePress,
  showControls = true,
  compact = false,
  autoPlay = false,
}) {
  const contextValue = useContext(ThemeContext) || {};
  const { theme = lightTheme } = contextValue;
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [userAudioUri, setUserAudioUri] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [requestSent, setRequestSent] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [recordingDuration, setRecordingDuration] = useState(0);

  const soundRef = useRef(null);
  const recordingRef = useRef(null);
  const recordingTimerRef = useRef(null);
  const positionIntervalRef = useRef(null);

  const fadeAnim = useRef(new Animated.Value(1)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const resolvedAudioUrl = resolveMediaUrl(audioUrl);
  const hasValidAudio = Boolean(resolvedAudioUrl && !loadError);
  const cleanDialect = normalizeDialect(dialect);

  useEffect(() => {
    setLoadError(false);
    setFeedbackMsg('');
    setRequestSent(false);
    if (audioUrl && String(audioUrl).trim()) {
      loadAudio();
    } else {
      cleanupAudio();
    }

    return () => {
      cleanupAudio();
    };
  }, [audioUrl]);

  useEffect(() => {
    if (autoPlay && hasValidAudio && soundRef.current) {
      const t = setTimeout(() => handleNativePlay(), 400);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [autoPlay, hasValidAudio]);

  const cleanupAudio = async () => {
    if (positionIntervalRef.current) {
      clearInterval(positionIntervalRef.current);
      positionIntervalRef.current = null;
    }
    if (soundRef.current) {
      try {
        await soundRef.current.unloadAsync();
      } catch (_err) {
        // Ignore cleanup errors
      }
      soundRef.current = null;
    }
    if (recordingRef.current) {
      try {
        await recordingRef.current.stopAndUnloadAsync();
      } catch (_err) {
        // Ignore cleanup errors
      }
      recordingRef.current = null;
    }
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    setIsPlaying(false);
    setIsRecording(false);
  };

  async function loadAudio() {
    try {
      setIsLoading(true);
      setLoadError(false);
      if (soundRef.current) {
        await soundRef.current.unloadAsync();
        soundRef.current = null;
      }

      const { sound, status } = await Audio.Sound.createAsync(
        { uri: resolvedAudioUrl },
        { shouldPlay: false, rate: playbackSpeed }
      );

      soundRef.current = sound;
      setDuration(status.durationMillis || 0);

      sound.setOnPlaybackStatusUpdate((nextStatus) => {
        if (nextStatus.isLoaded) {
          setPosition(nextStatus.positionMillis);
          setIsPlaying(nextStatus.isPlaying);

          if (!nextStatus.isPlaying && nextStatus.didJustFinish) {
            setPosition(0);
            if (positionIntervalRef.current) {
              clearInterval(positionIntervalRef.current);
              positionIntervalRef.current = null;
            }
          }
        }
      });

      setIsLoading(false);
    } catch (_error) {
      setIsLoading(false);
      setLoadError(true);
      setFeedbackMsg('Native audio could not be loaded. Use the pronunciation guide below.');
    }
  }

  async function handleNativePlay() {
    if (!soundRef.current || !hasValidAudio) {
      setFeedbackMsg('Native audio not recorded yet.');
      return;
    }

    try {
      haptics.impactLight();
      const status = await soundRef.current.getStatusAsync();

      if (status.isLoaded && status.isPlaying) {
        await soundRef.current.pauseAsync();
        setIsPlaying(false);
        if (positionIntervalRef.current) {
          clearInterval(positionIntervalRef.current);
          positionIntervalRef.current = null;
        }
      } else {
        if (
          status.isLoaded &&
          (status.didJustFinish || (status.durationMillis > 0 && status.positionMillis >= status.durationMillis - 50))
        ) {
          await soundRef.current.setPositionAsync(0);
          setPosition(0);
        }
        await soundRef.current.setRateAsync(playbackSpeed, true);
        await soundRef.current.playAsync();
        setIsPlaying(true);

        if (positionIntervalRef.current) clearInterval(positionIntervalRef.current);
        positionIntervalRef.current = setInterval(async () => {
          if (!soundRef.current) return;
          const newStatus = await soundRef.current.getStatusAsync();
          if (newStatus.isLoaded) {
            setPosition(newStatus.positionMillis);
          }
        }, 100);
      }
    } catch (_error) {
      setFeedbackMsg('Playback failed. Try again or use the pronunciation guide.');
    }
  }

  async function handleReplay() {
    if (!soundRef.current || !hasValidAudio) return;
    try {
      haptics.impactLight();
      await soundRef.current.setPositionAsync(0);
      setPosition(0);
      await soundRef.current.setRateAsync(playbackSpeed, true);
      await soundRef.current.playAsync();
      setIsPlaying(true);
    } catch (_error) {
      setFeedbackMsg('Could not replay audio. Please tap Play again.');
    }
  }

  async function startRecording() {
    try {
      haptics.impactMedium();
      const permission = await Audio.requestPermissionsAsync();
      if (permission.status !== 'granted') {
        setFeedbackMsg('Microphone permission is required to record.');
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });

      const newRecording = new Audio.Recording();
      await newRecording.prepareToRecordAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      await newRecording.startAsync();

      recordingRef.current = newRecording;
      setIsRecording(true);
      setRecordingDuration(0);
      setFeedbackMsg('');

      recordingTimerRef.current = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);

      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.1, duration: 500, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
        ])
      ).start();
    } catch (err) {
      setFeedbackMsg(`Could not start recording: ${err?.message || 'Microphone unavailable'}`);
    }
  }

  async function stopRecording() {
    try {
      haptics.notificationSuccess();
      if (!recordingRef.current) return;

      await recordingRef.current.stopAndUnloadAsync();
      setIsRecording(false);

      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }

      pulseAnim.stopAnimation();
      pulseAnim.setValue(1);

      const uri = recordingRef.current.getURI();
      setUserAudioUri(uri);
      recordingRef.current = null;

      if (onRecord) {
        onRecord(uri);
      }
    } catch (_err) {
      setFeedbackMsg('Failed to save recording.');
    }
  }

  async function playUserRecording() {
    if (!userAudioUri) return;
    try {
      haptics.impactLight();
      const { sound } = await Audio.Sound.createAsync(
        { uri: userAudioUri },
        { shouldPlay: true }
      );
      sound.setOnPlaybackStatusUpdate((status) => {
        if (!status.isPlaying && status.didJustFinish) {
          sound.unloadAsync();
        }
      });
    } catch (_error) {
      setFeedbackMsg('Could not play your recording.');
    }
  }

  function handleSpeedChange() {
    const speeds = [0.5, 0.75, 1.0, 1.25, 1.5];
    const currentIndex = speeds.indexOf(playbackSpeed);
    const nextSpeed = speeds[(currentIndex + 1) % speeds.length];
    haptics.impactLight();
    setPlaybackSpeed(nextSpeed);
    if (soundRef.current) {
      soundRef.current.setRateAsync(nextSpeed, true).catch(() => {});
    }
  }

  async function handleRequestAudio() {
    if (!onRequestPress || requestSent) return;
    try {
      await onRequestPress();
      setRequestSent(true);
      setFeedbackMsg('Requested! Native speakers will see this item.');
    } catch (_err) {
      setFeedbackMsg('Could not send audio request right now.');
    }
  }

  function formatTime(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  if (compact) {
    return (
      <View style={styles.compactContainer}>
        {hasValidAudio ? (
          <TouchableOpacity
            style={[styles.compactPlayButton, { backgroundColor: theme.background }]}
            onPress={handleNativePlay}
            disabled={isLoading}
          >
            <Icon
              name={isPlaying ? 'pause' : 'play-arrow'}
              size={22}
              color={theme.primary}
            />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.compactMissingBadge]}
            onPress={onGuidePress || onUploadPress}
          >
            <Icon name="volume-off" size={14} color="#92400E" />
            <Text style={styles.compactMissingText}>No audio</Text>
          </TouchableOpacity>
        )}
        {onRecord && (
          <TouchableOpacity
            style={[styles.compactRecordButton, isRecording && styles.recordingActive]}
            onPress={isRecording ? stopRecording : startRecording}
          >
            <Icon name={isRecording ? 'stop' : 'mic'} size={18} color="#fff" />
          </TouchableOpacity>
        )}
        {userAudioUri && (
          <TouchableOpacity
            style={[styles.compactPlaybackButton, { backgroundColor: theme.background }]}
            onPress={playUserRecording}
          >
            <Icon name="replay" size={18} color="#9C27B0" />
          </TouchableOpacity>
        )}
      </View>
    );
  }

  return (
    <Animated.View style={[styles.container, { backgroundColor: theme.card, opacity: fadeAnim }]}>
      <View style={styles.titleRow}>
        {word ? <Text style={[styles.wordTitle, { color: theme.primary }]}>{word}</Text> : null}
        {cleanDialect ? (
          <View style={styles.dialectPill}>
            <Text style={styles.dialectText}>{cleanDialect}</Text>
          </View>
        ) : null}
      </View>

      {hasValidAudio ? (
        <>
          {duration > 0 && (
            <View style={styles.progressContainer}>
              <Slider
                style={styles.slider}
                value={position}
                minimumValue={0}
                maximumValue={duration}
                minimumTrackTintColor={theme.primary}
                maximumTrackTintColor={theme.subText}
                thumbTintColor={theme.primary}
                onSlidingComplete={async (value) => {
                  if (soundRef.current) {
                    await soundRef.current.setPositionAsync(value);
                  }
                }}
              />
              <View style={styles.timeContainer}>
                <Text style={[styles.timeText, { color: theme.subText }]}>{formatTime(position)}</Text>
                <Text style={[styles.timeText, { color: theme.subText }]}>{formatTime(duration)}</Text>
              </View>
            </View>
          )}
        </>
      ) : (
        <View style={styles.missingBanner}>
          <View style={styles.missingHeader}>
            <Icon name="volume-off" size={18} color="#B45309" />
            <Text style={styles.missingTitle}>Native audio not recorded yet</Text>
          </View>
          {pronunciation ? (
            <Text style={styles.missingGuide}>
              Say it like: <Text style={styles.missingGuideBold}>“{pronunciation}”</Text>
            </Text>
          ) : (
            <Text style={styles.missingGuide}>
              Use the Pronunciation Guide below to sound it out, or help record it.
            </Text>
          )}
          <View style={styles.missingActions}>
            {onGuidePress ? (
              <TouchableOpacity style={styles.guideBtn} onPress={onGuidePress}>
                <Icon name="menu-book" size={15} color="#1B5E20" />
                <Text style={styles.guideBtnText}>Pronunciation Guide</Text>
              </TouchableOpacity>
            ) : null}
            {onUploadPress ? (
              <TouchableOpacity style={styles.uploadBtn} onPress={onUploadPress}>
                <Icon name="mic" size={15} color="#fff" />
                <Text style={styles.uploadBtnText}>Upload Audio</Text>
              </TouchableOpacity>
            ) : null}
            {onRequestPress ? (
              <TouchableOpacity
                style={[styles.requestBtn, requestSent && styles.requestBtnDone]}
                onPress={handleRequestAudio}
                disabled={requestSent}
              >
                <Icon name={requestSent ? 'check' : 'campaign'} size={15} color="#92400E" />
                <Text style={styles.requestBtnText}>{requestSent ? 'Requested' : 'Request Audio'}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      )}

      <View style={styles.controls}>
        {hasValidAudio && (
          <TouchableOpacity
            style={[styles.button, { backgroundColor: theme.primary }]}
            onPress={handleNativePlay}
            disabled={isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <>
                <Icon name={isPlaying ? 'pause' : 'play-arrow'} size={20} color="#fff" />
                <Text style={styles.buttonText}>{isPlaying ? 'Pause' : 'Play Native'}</Text>
              </>
            )}
          </TouchableOpacity>
        )}

        {hasValidAudio && (
          <TouchableOpacity
            style={[styles.button, styles.replayButton]}
            onPress={handleReplay}
            disabled={isLoading}
          >
            <Icon name="replay" size={20} color="#fff" />
            <Text style={styles.buttonText}>Replay</Text>
          </TouchableOpacity>
        )}

        {showControls && hasValidAudio && (
          <TouchableOpacity
            style={[styles.button, { backgroundColor: theme.secondary }]}
            onPress={handleSpeedChange}
          >
            <Icon name="speed" size={20} color="#fff" />
            <Text style={styles.buttonText}>{playbackSpeed}x</Text>
          </TouchableOpacity>
        )}

        {onRecord && (
          <Animated.View style={{ transform: [{ scale: isRecording ? pulseAnim : 1 }] }}>
            <TouchableOpacity
              style={[styles.button, styles.recordButton, isRecording && styles.recordingActive]}
              onPress={isRecording ? stopRecording : startRecording}
            >
              <Icon name={isRecording ? 'stop' : 'mic'} size={20} color="#fff" />
              <Text style={styles.buttonText}>
                {isRecording ? `Recording ${recordingDuration}s` : 'Record'}
              </Text>
            </TouchableOpacity>
          </Animated.View>
        )}

        {userAudioUri && (
          <TouchableOpacity style={[styles.button, styles.userAudioButton]} onPress={playUserRecording}>
            <Icon name="replay" size={20} color="#fff" />
            <Text style={styles.buttonText}>Play Your Voice</Text>
          </TouchableOpacity>
        )}
      </View>

      {feedbackMsg ? <Text style={[styles.feedbackText, { color: theme.subText }]}>{feedbackMsg}</Text> : null}

      {isRecording && (
        <View style={styles.waveformContainer}>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((_, index) => (
            <Animated.View
              key={index}
              style={[
                styles.waveformBar,
                {
                  height: pulseAnim.interpolate({
                    inputRange: [1, 1.1],
                    outputRange: [20 + index * 3, 40 + index * 3],
                  }),
                  opacity: pulseAnim.interpolate({
                    inputRange: [1, 1.1],
                    outputRange: [0.6, 1],
                  }),
                },
              ]}
            />
          ))}
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 15,
    padding: 15,
    marginVertical: 10,
    width: '100%',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  compactContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  compactPlayButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  compactMissingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  compactMissingText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
  },
  compactRecordButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FF9800',
    justifyContent: 'center',
    alignItems: 'center',
  },
  compactPlaybackButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  wordTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  dialectPill: {
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  dialectText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1B5E20',
  },
  missingBanner: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    gap: 6,
  },
  missingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  missingTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
  },
  missingGuide: {
    fontSize: 13,
    color: '#78350F',
    lineHeight: 18,
  },
  missingGuideBold: {
    fontWeight: '700',
  },
  missingActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  guideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E8F5E9',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  guideBtnText: {
    color: '#1B5E20',
    fontSize: 12,
    fontWeight: '700',
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1B5E20',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  uploadBtnText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  requestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  requestBtnDone: {
    opacity: 0.7,
  },
  requestBtnText: {
    color: '#92400E',
    fontSize: 12,
    fontWeight: '700',
  },
  progressContainer: {
    marginBottom: 15,
  },
  slider: {
    width: '100%',
    height: 40,
  },
  timeContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 5,
  },
  timeText: {
    fontSize: 11,
  },
  controls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 25,
    minWidth: 110,
    justifyContent: 'center',
  },
  recordButton: {
    backgroundColor: '#FF9800',
  },
  replayButton: {
    backgroundColor: '#0F766E',
  },
  userAudioButton: {
    backgroundColor: '#9C27B0',
  },
  recordingActive: {
    backgroundColor: '#F44336',
  },
  buttonText: {
    color: 'white',
    fontWeight: 'bold',
    fontSize: 13,
  },
  feedbackText: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
  },
  waveformContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 15,
    height: 50,
  },
  waveformBar: {
    width: 4,
    backgroundColor: '#FF9800',
    borderRadius: 2,
  },
});
