import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import db from './db';
import { handleDownloadError } from '../utils/errorHandler';

export const downloadLessonPack = async (packUri, fileUri) => {
  try {
    if (Platform.OS === 'web') {
      const resp = await fetch(packUri);
      return resp.ok;
    }
    const downloadRes = await FileSystem.downloadAsync(packUri, fileUri);

    if (downloadRes.status === 200) {
      return true;
    } else {
      handleDownloadError(new Error('Download failed with status ' + downloadRes.status), 'downloadLessonPack');
      return false;
    }
  } catch (error) {
    handleDownloadError(error, 'downloadLessonPack');
    return false;
  }
};

export const downloadLanguagePack = async (code, name, packUri, fileUri, version) => {
  try {
    if (Platform.OS === 'web') {
      const resp = await fetch(packUri);
      if (resp.ok) {
        await db.runAsync(
          'INSERT OR REPLACE INTO downloaded_language_packs (code, name, uri, version) VALUES (?, ?, ?, ?)',
          [code, name, packUri, version]
        );
        return true;
      }
      return false;
    }

    const downloadRes = await FileSystem.downloadAsync(packUri, fileUri);

    if (downloadRes.status === 200) {
      await db.runAsync(
        'INSERT OR REPLACE INTO downloaded_language_packs (code, name, uri, version) VALUES (?, ?, ?, ?)',
        [code, name, fileUri, version]
      );
      return true;
    } else {
      handleDownloadError(new Error('Download failed with status ' + downloadRes.status), 'downloadLanguagePack');
      return false;
    }
  } catch (error) {
    handleDownloadError(error, 'downloadLanguagePack');
    return false;
  }
};

export const getDownloadedLessonPacks = async () => {
  try {
    if (typeof db.getAllAsync === 'function') {
      return await db.getAllAsync('SELECT * FROM downloaded_lesson_packs');
    }
    return [];
  } catch {
    return [];
  }
};
