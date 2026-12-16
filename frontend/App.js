import React, { useContext, useEffect } from 'react';
import { StyleSheet, Platform, Alert, Animated } from 'react-native';

if (Platform.OS === 'web') {
  const originalTiming = Animated.timing;
  Animated.timing = (value, config) => originalTiming(value, { ...config, useNativeDriver: false });
  const originalSpring = Animated.spring;
  Animated.spring = (value, config) => originalSpring(value, { ...config, useNativeDriver: false });
  const originalDecay = Animated.decay;
  Animated.decay = (value, config) => originalDecay(value, { ...config, useNativeDriver: false });
}

if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent = `
    html, body, #root {
      width: 100%;
      height: 100%;
      flex: 1;
      display: flex;
      flex-direction: column;
      margin: 0;
      padding: 0;
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
    }
    input, textarea, select, button, [contenteditable="true"], [data-focusable="true"] {
      pointer-events: auto !important;
      user-select: text !important;
      -webkit-user-select: text !important;
      touch-action: manipulation !important;
    }
    div, span {
      touch-action: manipulation;
    }
  `;
  document.head.appendChild(style);
}

if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined') {
  const showWebNotice = (title, message) => {
    try {
      const existing = document.getElementById('lorek-web-notice');
      if (existing) existing.remove();
      const el = document.createElement('div');
      el.id = 'lorek-web-notice';
      el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);z-index:99999;background:#1a4c2e;color:#fff;padding:12px 18px;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,0.28);font-family:system-ui,sans-serif;font-size:14px;max-width:90vw;border:1px solid rgba(255,215,0,0.45);';
      el.textContent = title && message ? `${title}: ${message}` : (title || message || '');
      document.body.appendChild(el);
      setTimeout(() => { if (el.parentNode) el.remove(); }, 4000);
    } catch {}
  };

  Alert.alert = (title, message, buttons) => {
    if (buttons && buttons.length > 0) {
      const actionBtn = buttons.find(b => b.style !== 'cancel') || buttons[0];
      if (buttons.length === 1 && actionBtn?.onPress) {
        showWebNotice(title, message);
        actionBtn.onPress();
        return;
      }
      if (actionBtn?.onPress) {
        actionBtn.onPress();
        return;
      }
    }
    showWebNotice(title, message);
  };
}

import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ThemeProvider, ThemeContext } from './src/context/ThemeContext';
import { AuthProvider } from './src/context/AuthContext';
import { LanguageProvider } from './src/context/LanguageContext';
import { HealthProvider } from './src/context/HealthContext';
import { ExerciseEngineProvider } from './src/context/ExerciseEngineContext';
import { useNetworkSync } from './src/hooks/useNetworkSync';
import AppNavigator from './src/navigation/AppNavigator';
import UpdateNotification from './src/components/UpdateNotification';
import { initDb } from './src/services/db';

const linking = {
  prefixes: [
    'frontend://',
    'https://*.vercel.app',
    'https://lorek.vercel.app',
    'https://*.vercel.app/app',
    'https://lorek.vercel.app/app',
    'http://localhost:8081',
    'http://localhost:19006'
  ],
};

function NavigationWrapper() {
  useNetworkSync();
  // This wrapper ensures we only render NavigationContainer 
  // after ensuring context is established if necessary, 
  // though ThemeProvider already handles this.
  return (
    <NavigationContainer linking={linking}>
      <AppNavigator />
      <UpdateNotification />
    </NavigationContainer>
  );
}

export default function App() {
  useEffect(() => {
    initDb().catch(err => console.error('Failed to init DB', err));
  }, []);
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <ThemeProvider>
          <LanguageProvider>
            <HealthProvider>
              <ExerciseEngineProvider>
                <GestureHandlerRootView style={[styles.container, Platform.OS === 'web' && { touchAction: 'manipulation', pointerEvents: 'auto' }]}>
                  <NavigationWrapper />
                </GestureHandlerRootView>
              </ExerciseEngineProvider>
            </HealthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
