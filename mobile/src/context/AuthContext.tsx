import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiRequest, DEFAULT_API_URL } from '../config/api';
import { User, UserRole } from '../types/models';

const TOKEN_KEY = '@whatsnow_token';
const USER_KEY = '@whatsnow_user';
const API_URL_KEY = '@whatsnow_api_url';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  apiUrl: string;
  isLoading: boolean;
  setApiUrl: (url: string) => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string, role: UserRole) => Promise<User>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [apiUrl, setApiUrlState] = useState<string>(DEFAULT_API_URL);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    (async () => {
      try {
        const [savedToken, savedUser, savedApi] = await Promise.all([
          AsyncStorage.getItem(TOKEN_KEY),
          AsyncStorage.getItem(USER_KEY),
          AsyncStorage.getItem(API_URL_KEY),
        ]);
        const resolvedUrl = savedApi || DEFAULT_API_URL;
        setApiUrlState(resolvedUrl);

        if (savedToken && savedUser) {
          setToken(savedToken);
          setUser(JSON.parse(savedUser) as User);
          try {
            const me = await apiRequest<{ user: User }>(resolvedUrl, '/api/auth/me', {
              token: savedToken,
            });
            setUser(me.user);
            await AsyncStorage.setItem(USER_KEY, JSON.stringify(me.user));
          } catch {
            // Keep cached session if offline, clear if unauthorized
          }
        }
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const setApiUrl = useCallback(async (url: string) => {
    const normalized = url.trim().replace(/\/+$/, '') || DEFAULT_API_URL;
    setApiUrlState(normalized);
    await AsyncStorage.setItem(API_URL_KEY, normalized);
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<User> => {
      const data = await apiRequest<{ access_token: string; user: User }>(
        apiUrl,
        '/api/auth/login',
        {
          method: 'POST',
          body: { email: email.trim(), password },
        }
      );
      setToken(data.access_token);
      setUser(data.user);
      await Promise.all([
        AsyncStorage.setItem(TOKEN_KEY, data.access_token),
        AsyncStorage.setItem(USER_KEY, JSON.stringify(data.user)),
      ]);
      return data.user;
    },
    [apiUrl]
  );

  const register = useCallback(
    async (name: string, email: string, password: string, role: UserRole): Promise<User> => {
      await apiRequest(apiUrl, '/api/auth/register', {
        method: 'POST',
        body: { name: name.trim(), email: email.trim(), password, role },
      });
      return login(email, password);
    },
    [apiUrl, login]
  );

  const logout = useCallback(async () => {
    setToken(null);
    setUser(null);
    await Promise.all([AsyncStorage.removeItem(TOKEN_KEY), AsyncStorage.removeItem(USER_KEY)]);
  }, []);

  const refreshMe = useCallback(async () => {
    if (!token) return;
    const me = await apiRequest<{ user: User }>(apiUrl, '/api/auth/me', { token });
    setUser(me.user);
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(me.user));
  }, [apiUrl, token]);

  return (
    <AuthContext.Provider
      value={{ user, token, apiUrl, isLoading, setApiUrl, login, register, logout, refreshMe }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
