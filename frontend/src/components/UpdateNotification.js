import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, Linking, Platform } from 'react-native';
import { useAppUpdate } from '../hooks/useAppUpdate';

const UpdateNotification = () => {
  const { updateAvailable, updateInfo, dismissUpdate } = useAppUpdate();

  if (!updateAvailable || !updateInfo?.latestVersion) return null;

  const handleUpdate = () => {
    if (Platform.OS === 'web') {
      dismissUpdate();
      if (typeof window !== 'undefined' && window.location) {
        window.location.reload();
      }
      return;
    }

    if (updateInfo?.updateUrl) {
      Linking.openURL(updateInfo.updateUrl).catch(err => {
        console.warn('Could not open update URL:', err);
      });
    }
    dismissUpdate();
  };

  const handleDismiss = () => {
    dismissUpdate();
  };

  const isWeb = Platform.OS === 'web';

  return (
    <Modal
      transparent={true}
      animationType="fade"
      visible={updateAvailable}
      onRequestClose={handleDismiss}
    >
      <View style={styles.overlay}>
        <View style={styles.modalContent}>
          <Text style={styles.title}>Update Available</Text>
          <Text style={styles.message}>
            A new version ({updateInfo.latestVersion}) is available. {isWeb ? 'Refresh to enjoy the latest features.' : 'Please update to enjoy the latest features.'}
          </Text>
          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.dismissButton} onPress={handleDismiss} activeOpacity={0.7}>
              <Text style={styles.dismissButtonText}>Later</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.button} onPress={handleUpdate} activeOpacity={0.8}>
              <Text style={styles.buttonText}>{isWeb ? 'Refresh Now' : 'Update Now'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20
  },
  modalContent: {
    width: '85%',
    maxWidth: 420,
    backgroundColor: '#ffffff',
    padding: 20,
    borderRadius: 15,
    alignItems: 'center'
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 10,
    color: '#1a4c2e'
  },
  message: {
    textAlign: 'center',
    marginBottom: 20,
    fontSize: 14,
    lineHeight: 20,
    color: '#444'
  },
  buttonRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 10
  },
  dismissButton: {
    flex: 1,
    backgroundColor: '#e8e8e8',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  dismissButtonText: {
    color: '#444',
    textAlign: 'center',
    fontWeight: '600'
  },
  button: {
    flex: 1,
    backgroundColor: '#4CAF50',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  buttonText: {
    color: '#fff',
    textAlign: 'center',
    fontWeight: 'bold'
  }
});

export default UpdateNotification;
