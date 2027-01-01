import React, { createContext, useState, useEffect, useRef, useCallback } from 'react';
import { save, get, remove, multiGet, multiSet, multiRemove } from '../services/storage';
import { authAPI, apiUtils, userAPI, registerSessionExpiredHandler } from '../services/api';
import * as Crypto from 'expo-crypto';
import haptics from '../utils/haptics';
import { Platform, AppState, Alert } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as LocalAuthentication from 'expo-local-authentication';
import SecureStore from '../utils/secureStore';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const AuthContext = createContext();

// Security constants
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION = 15 * 60 * 1000; // 15 minutes
const SESSION_TIMEOUT = 7 * 24 * 60 * 60 * 1000; // 7 days
const TOKEN_REFRESH_INTERVAL = 55 * 60 * 1000; // 55 minutes

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loginAttempts, setLoginAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState(null);
  const [networkStatus, setNetworkStatus] = useState(true);
  const [sessionExpiry, setSessionExpiry] = useState(null);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  
  // Refs for timers
  const refreshTimerRef = useRef(null);
  const sessionTimerRef = useRef(null);
  const appStateRef = useRef(AppState.currentState);

  useEffect(() => {
    const unregisterExpired = registerSessionExpiredHandler(() => {
      setUser(null);
      setIsAuthenticated(false);
      setSessionExpiry(null);
      clearTimers();
    });
    initializeAuth();
    const unsubscribeNetwork = setupNetworkListener();
    const unsubscribeAppState = setupAppStateListener();
    checkBiometricSupport();

    return () => {
      unregisterExpired();
      clearTimers();
      unsubscribeNetwork();
      unsubscribeAppState();
    };
  }, []); // Run only once on mount

  useEffect(() => {
    if (isAuthenticated && sessionExpiry) {
      scheduleTokenRefresh(sessionExpiry);
      validateSession();
    }
  }, [isAuthenticated, sessionExpiry]);

  // Clear all timers on unmount
  const clearTimers = () => {
    if (refreshTimerRef.current) {
      clearInterval(refreshTimerRef.current);
    }
    if (sessionTimerRef.current) {
      clearTimeout(sessionTimerRef.current);
    }
  };

const refreshUser = async () => {
  try {
    const token = await get('token');
    if (!token) {
      return null;
    }
    const response = await userAPI.getSummary();
    const updatedUser = response.data.data.user || response.data.data;

    // Save the fresh data so it persists on reload
    await save('user', updatedUser);
    setUser(updatedUser);
    return updatedUser;
  } catch (error) {
    const status = error?.status || error?.response?.status;
    if (error?.silent || error?.type === 'UNAUTHORIZED' || status === 401) {
      await clearAuthData();
      return null;
    }
    console.error('Failed to refresh user stats:', error);
    return null;
  }
};
  // Initialize authentication
  const initializeAuth = async () => {
    try {
      await checkAuth();
      await loadSecuritySettings();
    } catch (error) {
      console.error('Auth initialization failed:', error);
    } finally {
      setLoading(false);
    }
  };

  // Load security settings from storage
  const loadSecuritySettings = async () => {
    try {
      const results = await multiGet(['loginAttempts', 'lockoutUntil', 'biometricEnabled']);
      
      if (results.loginAttempts) setLoginAttempts(parseInt(results.loginAttempts));
      if (results.lockoutUntil) setLockoutUntil(parseInt(results.lockoutUntil));
      if (results.biometricEnabled) setBiometricEnabled(results.biometricEnabled === 'true');
    } catch (error) {
      console.error('Failed to load security settings:', error);
    }
  };

  // Check if device supports biometric authentication
  const checkBiometricSupport = async () => {
  if (Platform.OS === 'ios' || Platform.OS === 'android') {
    try {
      const compatible = await LocalAuthentication.hasHardwareAsync();
      const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      
      // It's helpful to know if hardware exists even if not enrolled
      setBiometricAvailable(compatible && types.length > 0);
      // You should only allow "Enable Biometric" if enrolled is true
    } catch (error) {
      console.error('Biometric check failed:', error);
    }
  }
};


  // Setup network connectivity listener
  const setupNetworkListener = () => {
    const unsubscribe = NetInfo.addEventListener(state => {
      const isConnected = state.isConnected;
      setNetworkStatus(isConnected);
      
      if (isConnected && !isAuthenticated) {
        // Try to restore session if we're offline and now online
        restoreSession();
      }
    });
    
    return unsubscribe;
  };

  // Setup app state listener (foreground/background)
  const setupAppStateListener = () => {
    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  };

  // Handle app state changes
  const handleAppStateChange = async (nextAppState) => {
    if (appStateRef.current.match(/inactive|background/) && nextAppState === 'active') {
      // App came to foreground
      await validateSession();
    }
    appStateRef.current = nextAppState;
  };

  // Validate session when app comes to foreground
  const validateSession = async () => {
    if (!user || !sessionExpiry) return;
    
    const now = Date.now();
    if (now > sessionExpiry) {
      // Session expired
      await handleSessionExpired();
    } else if (sessionExpiry - now < TOKEN_REFRESH_INTERVAL) {
      // Session about to expire, refresh token
      await refreshAuthToken();
    }
  };

  // Handle session expiration
  const handleSessionExpired = async () => {
    Alert.alert(
      'Session Expired',
      'Your session has expired. Please login again.',
      [{ text: 'OK', onPress: () => logout() }]
    );
  };

  // Check authentication status
  const checkAuth = async () => {
    try {
      const keys = ['token', 'refreshToken', 'user', 'sessionExpiry'];
      const results = await multiGet(keys);
      
      const token = results.token;
      const refreshToken = results.refreshToken;
      const userData = results.user;
      const expiry = results.sessionExpiry;
      
      if (token && userData && expiry) {
        const parsedExpiry = parseInt(expiry);
        
        // Check if session is still valid
        if (Date.now() < parsedExpiry) {
          try {
            const normalizedUser = typeof userData === 'string' ? JSON.parse(userData) : userData;
            setUser(normalizedUser);
            setIsAuthenticated(true);
            setSessionExpiry(parsedExpiry);
            
            // Schedule token refresh
            scheduleTokenRefresh(parsedExpiry);
            
            // Validate token with server (optional, can be done in background)
            validateTokenWithServer();
          } catch (e) {
            console.error('Failed to parse user data from storage:', e);
            await clearAuthData();
          }
        } else {
          // Session expired, try to refresh
          if (refreshToken) {
            await refreshAuthToken(refreshToken);
          } else {
            await clearAuthData();
          }
        }
      }
    } catch (error) {
      console.error('Auth check failed:', error);
    }
  };

  // Validate token with server
  const validateTokenWithServer = async () => {
    try {
      await authAPI.validateToken();
    } catch (error) {
      const status = error?.status || error?.response?.status;
      if (error?.silent || error?.type === 'UNAUTHORIZED' || error?.type === 'GHOST_USER' || status === 401) {
        await clearAuthData();
      }
    }
  };

  // Refresh authentication token
const refreshAuthToken = async (manualToken) => {
  try {
    // 1. Get the best available refresh token
    const refreshToken = manualToken || await get('refreshToken');

    if (!refreshToken) {
      await clearAuthData();
      return null;
    }

    // 2. Call the API
    const response = await authAPI.refreshToken({ refreshToken });
    const payload = response?.data?.data || response?.data || {};

    if (response?.data?.success && payload.token) {
      const { token: newToken, refreshToken: newRefreshToken } = payload;
      
      // Use the 'expiresIn' from server or default to your constant
      const expiresIn = payload.expiresIn || (SESSION_TIMEOUT / 1000);
      const newExpiry = Date.now() + (expiresIn * 1000);

      // 3. Update Storage
      const itemsToSet = [
        ['token', newToken],
        ['sessionExpiry', newExpiry.toString()]
      ];
      if (newRefreshToken) {
        itemsToSet.push(['refreshToken', newRefreshToken]);
      }
      await multiSet(itemsToSet);

      // 4. Update State
      setUser(prev => (prev ? { ...prev } : prev));
      setIsAuthenticated(true);
      setSessionExpiry(newExpiry);
      
      // 5. Reschedule the next silent refresh
      scheduleTokenRefresh(newExpiry);
      
      return newToken;
    }
    await clearAuthData();
    return null;
  } catch (error) {
    // 429 means "Wait", not "Log out"
    if (error.status === 429 || error.response?.status === 429) {
      throw error; 
    }

    // Invalid/expired refresh token: clear local session cleanly without extra logout calls.
    await clearAuthData();
    return null;
  }
};


  // Schedule automatic token refresh
  const scheduleTokenRefresh = (expiry) => {
    if (refreshTimerRef.current) {
      clearInterval(refreshTimerRef.current);
    }
    
    const now = Date.now();
    const timeUntilRefresh = expiry - now - (5 * 60 * 1000); // Refresh 5 minutes before expiry
    
    if (timeUntilRefresh > 0) {
      refreshTimerRef.current = setTimeout(async () => {
        await refreshAuthToken();
      }, timeUntilRefresh);
    }
  };

  // Clear all authentication data
  const clearAuthData = async () => {
    try {
      await multiRemove([
        'token',
        'refreshToken',
        'user',
        'sessionExpiry',
        'loginAttempts',
        'lockoutUntil'
      ]);
    } catch (error) {
      console.error('Failed to clear auth data:', error);
    } finally {
      setUser(null);
      setIsAuthenticated(false);
      setSessionExpiry(null);
      clearTimers();
    }
  };

  // Restore session after network reconnection
  const restoreSession = async () => {
    const token = await get('token');
    const rawUserData = await get('user');
    
    if (token && rawUserData && !user) {
      try {
        const userData = typeof rawUserData === 'string' ? JSON.parse(rawUserData) : rawUserData;
        setUser(userData);
        setIsAuthenticated(true);
      } catch (e) {
        console.error('Failed to restore user session:', e);
      }
    }
  };

  // Check if account is locked
  const isAccountLocked = () => {
    if (lockoutUntil && Date.now() < lockoutUntil) {
      const remainingMinutes = Math.ceil((lockoutUntil - Date.now()) / 60000);
      return { locked: true, remaining: remainingMinutes };
    }
    return { locked: false };
  };

  // Handle login attempts
  const handleLoginAttempt = async (success) => {
    if (success) {
      // Reset login attempts on successful login
      setLoginAttempts(0);
      setLockoutUntil(null);
      await multiRemove(['loginAttempts', 'lockoutUntil']);
    } else {
      const newAttempts = loginAttempts + 1;
      setLoginAttempts(newAttempts);
      await save('loginAttempts', newAttempts.toString());
      
      if (newAttempts >= MAX_LOGIN_ATTEMPTS) {
        const lockoutTime = Date.now() + LOCKOUT_DURATION;
        setLockoutUntil(lockoutTime);
        await save('lockoutUntil', lockoutTime.toString());
        
        // Provide haptic feedback for lockout
        haptics.notificationWarning();
      }
    }
  };

  // Enhanced login with security features
  const login = async (email, password, rememberMe = true) => {
    
    // Check if account is locked
    const lockStatus = isAccountLocked();
    if (lockStatus.locked) {
      return { 
        success: false, 
        error: `Too many failed attempts. Please try again in ${lockStatus.remaining} minutes.`,
        locked: true
      };
    }

    // Check network status
    if (!networkStatus) {
      return { 
        success: false, 
        error: 'No internet connection. Please check your network.',
        offline: true
      };
    }

    try {
      const response = await authAPI.login({ email, password });
      
      const payload = response.data?.data || response.data || {};
      const { user, token, refreshToken, expiresIn } = payload;
      
      // Use the 'expiresIn' from server, fallback to 3600 seconds
      const secondsToExpiry = expiresIn || 3600; 
      const sessionExpiry = Date.now() + (secondsToExpiry * 1000);
      
      // Store auth data
      const storageItems = [
        ['sessionExpiry', sessionExpiry.toString()]
      ];

      if (token) storageItems.push(['token', token]);
      if (refreshToken) storageItems.push(['refreshToken', refreshToken]);
      if (user) storageItems.push(['user', user]);

      await multiSet(storageItems);
      
      // Ensure removal if missing
      if (!token) await remove('token');
      if (!refreshToken) await remove('refreshToken');
      if (!user) await remove('user');
      
      if (rememberMe) {
        await save('rememberedEmail', email);
      } else {
        await remove('rememberedEmail');
      }
      
      setUser(user);
      setIsAuthenticated(true);
      setSessionExpiry(sessionExpiry);
      
      // Reset login attempts on success
      await handleLoginAttempt(true);
      
      // Schedule token refresh
      scheduleTokenRefresh(sessionExpiry);
      
      // Provide haptic feedback
      haptics.notificationSuccess();
      
      return { success: true, user };
    } catch (error) {
      // Handle failed login attempt
      await handleLoginAttempt(false);
      
      // Provide haptic feedback for error
      haptics.notificationError();
      
      return { 
        success: false, 
        error: error.response?.data?.error || error.response?.data?.message || error.message || 'Login failed. Please check your credentials.',
        attempts: loginAttempts + 1,
        maxAttempts: MAX_LOGIN_ATTEMPTS
      };
    }
  };

  // Enhanced registration with validation
  const register = async (userData) => {
    // Validate input
    if (!userData.username || userData.username.trim().length < 3) {
      return { success: false, error: 'Username must be at least 3 characters long.' };
    }

    if (!userData.email || !/^\S+@\S+\.\S+$/.test(userData.email)) {
      return { success: false, error: 'Please enter a valid email address.' };
    }
    
    if (!userData.password || userData.password.length < 8) {
      return { success: false, error: 'Password must be at least 8 characters long.' };
    }
    
    if (!/[A-Z]/.test(userData.password)) {
      return { success: false, error: 'Password must contain at least one uppercase letter.' };
    }
    
    if (!/[0-9]/.test(userData.password)) {
      return { success: false, error: 'Password must contain at least one number.' };
    }

    // Check network status
    if (!networkStatus) {
      return { 
        success: false, 
        error: 'No internet connection. Please check your network.',
        offline: true
      };
    }

    try {
      const response = await authAPI.register({
        ...userData,
        email: userData.email,
        password: userData.password,
        acceptTerms: userData.acceptTerms,
        platform: Platform.OS,
        appVersion: '1.0.4'
      });
      
      // Provide haptic feedback
      haptics.notificationSuccess();
      
      return { success: true, message: response.data.message || 'Registration successful! Please check your email to verify your account.' };
    } catch (error) {
      // Provide haptic feedback for error
      haptics.notificationError();
      
      let errorMessage = 'Registration failed. Please try again.';
      let validationErrors = null;
      if (error.data && error.data.errors) {
        validationErrors = error.data.errors;
        errorMessage = error.data.errors.map(e => e.msg || e.message).join(', ');
      } else if (error.errors) {
        validationErrors = error.errors;
        errorMessage = error.errors.map(e => e.msg || e.message).join(', ');
      } else if (error.response && error.response.data && error.response.data.errors) {
        validationErrors = error.response.data.errors;
        errorMessage = error.response.data.errors.map(e => e.msg || e.message).join(', ');
      } else if (error.message) {
        errorMessage = error.message;
      }
      
      return { 
        success: false, 
        error: errorMessage,
        errors: validationErrors
      };
    }
  };

  // Enhanced logout with cleanup
  const logout = useCallback(async () => {
    try {
      // Notify server about logout (optional)
      if (networkStatus) {
        await authAPI.logout().catch(() => {});
      }
      
      // Clear all auth data
      await clearAuthData();
      
      // Clear API cache
      apiUtils.clearCache();
      
      // Provide haptic feedback
      haptics.impactMedium();
    } catch (error) {
      console.error('Logout failed:', error);
      // Still clear local data even if server logout fails
      await clearAuthData();
    }
  }, [networkStatus]);

  // Biometric authentication
  const authenticateWithBiometric = async () => {
    if (!biometricAvailable) {
      return { success: false, error: 'Biometric authentication not available' };
    }

    try {
      // Implement biometric authentication here
      // This would use expo-local-authentication
      
      // If successful, retrieve stored credentials and login
      const email = await AsyncStorage.getItem('biometricEmail');
      const password = await SecureStore.getItemAsync('biometricPassword');
      
      if (email && password) {
        return await login(email, password, true);
      }
      
      return { success: false, error: 'No biometric credentials stored' };
    } catch (error) {
      return { success: false, error: 'Biometric authentication failed' };
    }
  };

  // Enable biometric login
  const enableBiometric = async (email, password) => {
    try {
      // Store credentials securely
      await save('biometricEmail', email);
      await SecureStore.setItemAsync('biometricPassword', password);
      await save('biometricEnabled', 'true');
      
      setBiometricEnabled(true);
      
      return { success: true };
    } catch (error) {
      return { success: false, error: 'Failed to enable biometric login' };
    }
  };

  // Disable biometric login
  const disableBiometric = async () => {
    try {
      await multiRemove(['biometricEmail', 'biometricPassword', 'biometricEnabled']);
      setBiometricEnabled(false);
      
      return { success: true };
    } catch (error) {
      return { success: false, error: 'Failed to disable biometric login' };
    }
  };

  // Update user profile
  const updateUserProfile = async (userData) => {
    try {
      const response = await userAPI.updateProfile(userData);
      const updatedUser = response.data.data.user;
      
      await save('user', updatedUser);
      setUser(updatedUser);
      
      return { success: true, user: updatedUser };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  // Change password
  const changePassword = async (currentPassword, newPassword) => {
    try {
      const hashedCurrent = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        currentPassword
      );
      
      await authAPI.changePassword({ currentPassword, newPassword });
      
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  // Forgot password
  const forgotPassword = async (email) => {
    try {
      await authAPI.forgotPassword({ email });
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  // Reset password with token
  const resetPassword = async (token, newPassword) => {
    try {
      
      await authAPI.resetPassword({ token, password: newPassword });
      
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  // Get remembered email for login screen
  const getRememberedEmail = async () => {
    return await get('rememberedEmail');
  };

  // Get session status
  const getSessionStatus = () => {
    if (!sessionExpiry) return { valid: false };
    
    const now = Date.now();
    const timeLeft = sessionExpiry - now;
    
    return {
      valid: timeLeft > 0,
      expiresIn: Math.max(0, Math.floor(timeLeft / 1000)), // seconds
      expiresInMinutes: Math.max(0, Math.floor(timeLeft / 60000)),
      isExpired: timeLeft <= 0,
      willExpireSoon: timeLeft > 0 && timeLeft < TOKEN_REFRESH_INTERVAL
    };
  };

const getApiKeys = async () => {
  try {
    const response = await authAPI.getApiKeys();
    return response;
  } catch (error) {
    console.error('Failed to get API keys:', error);
    throw error;
  }
};

const generateApiKey = async (name) => {
  try {
    const response = await authAPI.generateApiKey({ name });
    return response;
  } catch (error) {
    console.error('Failed to generate API key:', error);
    throw error;
  }
};

const revokeApiKey = async (keyId) => {
  try {
    const response = await authAPI.revokeApiKey(keyId);
    return response;
  } catch (error) {
    console.error('Failed to revoke API key:', error);
    throw error;
  }
};


  // Google authentication
  const googleLogin = async (token, profile) => {
    try {
      const response = await authAPI.googleAuth({ token, profile });
      const { token: accessToken, refreshToken, user, expiresIn } = response.data;
      
      const sessionExpiry = Date.now() + (expiresIn * 1000);
      
      // Store auth data
      await AsyncStorage.multiSet([
        ['token', accessToken],
        ['refreshToken', refreshToken],
        ['user', JSON.stringify(user)],
        ['sessionExpiry', sessionExpiry.toString()]
      ]);
      
      setUser(user);
      setIsAuthenticated(true);
      setSessionExpiry(sessionExpiry);
      
      // Schedule token refresh
      scheduleTokenRefresh(sessionExpiry);
      
      // Provide haptic feedback
      haptics.notificationSuccess();
      
      return { success: true, user };
    } catch (error) {
      console.error('Google login error:', error);
      
      haptics.notificationError();
      
      return { 
        success: false, 
        error: error.message || 'Google authentication failed.'
      };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        // State
        user,
        loading,
        isAuthenticated,
        networkStatus,
        biometricAvailable,
        biometricEnabled,
        loginAttempts,
        maxLoginAttempts: MAX_LOGIN_ATTEMPTS,
        isAccountLocked: isAccountLocked(),
        
        // Auth methods
        login,
        register,
        googleLogin,
        logout,
        updateUserProfile,
        updateUser: updateUserProfile,
        changePassword,
        forgotPassword,
        resetPassword,
        
        // Biometric methods
        authenticateWithBiometric,
        enableBiometric,
        disableBiometric,
        
        // Utility methods
        getRememberedEmail,
        getSessionStatus,
        refreshAuthToken,
        
        // Session info
        sessionExpiry,
        
        getApiKeys,
        generateApiKey,
        revokeApiKey,
        
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};


//Add this to AuthContext.js
export const useAuth = () => {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};