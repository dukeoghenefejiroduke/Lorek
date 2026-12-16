import { useState, useEffect, useCallback } from 'react';
import { Platform } from 'react-native';
import { apiUtils } from '../services/api';
import Constants from 'expo-constants';

function compareVersions(v1, v2) {
  if (!v1 || !v2) return 0;
  const p1 = String(v1).replace(/[^0-9.]/g, '').split('.').map(n => parseInt(n, 10) || 0);
  const p2 = String(v2).replace(/[^0-9.]/g, '').split('.').map(n => parseInt(n, 10) || 0);
  const len = Math.max(p1.length, p2.length);
  for (let i = 0; i < len; i++) {
    const a = p1[i] || 0;
    const b = p2[i] || 0;
    if (a > b) return 1;
    if (a < b) return -1;
  }
  return 0;
}

export const useAppUpdate = () => {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);

  const dismissUpdate = useCallback(() => {
    setUpdateAvailable(false);
  }, []);

  const checkVersion = useCallback(async () => {
    try {
      const response = await apiUtils.getVersion();
      const payload = response?.data;
      if (!payload) return;

      // Extract latestVersion and updateUrl safely whether enveloped or flat
      const info = payload.data || payload;
      const latestVersion = info?.latestVersion || info?.version || payload?.latestVersion || payload?.version;
      const updateUrl = info?.updateUrl || payload?.updateUrl;

      // If version is missing, not a string, or empty, never trigger update modal
      if (!latestVersion || typeof latestVersion !== 'string' || !latestVersion.trim()) {
        return;
      }

      const currentVersion = Constants.expoConfig?.version || '1.0.0';

      // Only prompt if latestVersion is strictly greater than currentVersion
      if (compareVersions(latestVersion.trim(), currentVersion.trim()) > 0) {
        setUpdateInfo({
          latestVersion: latestVersion.trim(),
          currentVersion: currentVersion.trim(),
          updateUrl: updateUrl || (Platform.OS === 'web' ? (typeof window !== 'undefined' ? window.location?.href : '/app') : 'https://play.google.com/store/apps/details?id=com.izonlearner.app')
        });
        setUpdateAvailable(true);
      }
    } catch (error) {
      console.warn('Version check skipped:', error?.message || error);
    }
  }, []);

  useEffect(() => {
    checkVersion();
  }, [checkVersion]);

  return { updateAvailable, updateInfo, dismissUpdate, checkVersion };
};
