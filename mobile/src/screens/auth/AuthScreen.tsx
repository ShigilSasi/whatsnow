import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AntDesign, FontAwesome, Ionicons } from '@expo/vector-icons';
import { WhatnotLogo } from '../../components/WhatnotLogo';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SPACING } from '../../theme/whatnot';
import { UserRole } from '../../types/models';
import { showNotice } from '../../utils/notify';

export function AuthScreen() {
  const { login, register, apiUrl, setApiUrl } = useAuth();
  const [modalVisible, setModalVisible] = useState(false);
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('buyer');
  const [submitting, setSubmitting] = useState(false);
  const [serverInput, setServerInput] = useState(apiUrl);
  const [showServerBox, setShowServerBox] = useState(false);

  const openModal = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setModalVisible(true);
  };

  const handleOAuthHint = (provider: string) => {
    Alert.alert(
      `${provider} Sign-In`,
      `Use "Continue with Email" or "Log In" to sign in as Buyer, Seller, or Admin against your FastAPI server (${apiUrl}).`,
      [{ text: 'Use Email', onPress: () => openModal('register') }, { text: 'Cancel', style: 'cancel' }]
    );
  };

  const handleSubmit = async () => {
    if (!email.trim() || !password) {
      showNotice('Missing fields', 'Please enter your email and password.');
      return;
    }
    if (mode === 'register' && !name.trim()) {
      showNotice('Missing name', 'Please enter your display name.');
      return;
    }
    if (mode === 'register' && password.length < 8) {
      showNotice('Weak password', 'Password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(name, email, password, role);
      }
      setModalVisible(false);
    } catch (err: any) {
      showNotice('Authentication failed', err?.message || 'Unable to connect to server');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topSection}>
        <TouchableOpacity
          onLongPress={() => {
            setServerInput(apiUrl);
            setShowServerBox((s) => !s);
          }}
          activeOpacity={0.9}
        >
          <WhatnotLogo size={48} />
        </TouchableOpacity>
        <Text style={styles.heading}>Sign up for WhatsNow</Text>

        {showServerBox && (
          <View style={styles.serverBox}>
            <Text style={styles.serverLabel}>Backend Server URL (Android LAN/Emulator)</Text>
            <View style={styles.serverRow}>
              <TextInput
                style={styles.serverInput}
                value={serverInput}
                onChangeText={setServerInput}
                autoCapitalize="none"
                placeholder="http://10.0.2.2:8000"
                placeholderTextColor={COLORS.textMuted}
              />
              <TouchableOpacity
                style={styles.serverSaveBtn}
                onPress={async () => {
                  await setApiUrl(serverInput);
                  setShowServerBox(false);
                }}
              >
                <Text style={styles.serverSaveText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        <View style={styles.oauthList}>
          <TouchableOpacity
            style={styles.outlinedBtn}
            onPress={() => handleOAuthHint('Google')}
          >
            <AntDesign name="google" size={20} color="#FFFFFF" style={styles.leftIcon} />
            <Text style={styles.outlinedBtnText}>Continue with Google</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.outlinedBtn}
            onPress={() => handleOAuthHint('Facebook')}
          >
            <FontAwesome name="facebook-square" size={22} color="#FFFFFF" style={styles.leftIcon} />
            <Text style={styles.outlinedBtnText}>Continue with Facebook</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.outlinedBtn}
            onPress={() => handleOAuthHint('Apple')}
          >
            <AntDesign name="apple" size={20} color="#FFFFFF" style={styles.leftIcon} />
            <Text style={styles.outlinedBtnText}>Continue with Apple</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.outlinedBtn}
            onPress={() => openModal('register')}
          >
            <Ionicons name="mail-outline" size={21} color="#FFFFFF" style={styles.leftIcon} />
            <Text style={styles.outlinedBtnText}>Continue with Email</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.bottomSection}>
        <Text style={styles.alreadyText}>Already have an account?</Text>
        <TouchableOpacity style={styles.loginPill} onPress={() => openModal('login')}>
          <Text style={styles.loginPillText}>Log In</Text>
        </TouchableOpacity>

        <Text style={styles.termsText}>
          By continuing, you agree to our <Text style={styles.underline}>Terms of Service</Text> and{' '}
          <Text style={styles.underline}>Privacy Policy</Text>
        </Text>

        <TouchableOpacity onPress={() => setShowServerBox((s) => !s)} style={styles.serverToggle}>
          <Text style={styles.serverToggleText}>API: {apiUrl}</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={modalVisible} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {mode === 'login' ? 'Welcome back' : 'Create your account'}
              </Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {mode === 'register' && (
                <>
                  <Text style={styles.fieldLabel}>Select Role</Text>
                  <View style={styles.roleRow}>
                    {(
                      [
                        { id: 'buyer', label: 'Buyer', sub: 'Buy & Bid' },
                        { id: 'seller', label: 'Seller', sub: 'Go Live' },
                        { id: 'admin', label: 'Admin', sub: 'KPIs' },
                      ] as const
                    ).map((item) => {
                      const active = role === item.id;
                      return (
                        <TouchableOpacity
                          key={item.id}
                          style={[styles.roleChip, active && styles.roleChipActive]}
                          onPress={() => setRole(item.id)}
                        >
                          <Text style={[styles.roleChipTitle, active && styles.roleChipTitleActive]}>
                            {item.label}
                          </Text>
                          <Text style={[styles.roleChipSub, active && styles.roleChipSubActive]}>
                            {item.sub}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.fieldLabel}>Display Name</Text>
                  <TextInput
                    style={styles.input}
                    value={name}
                    onChangeText={setName}
                    placeholder="e.g. shigilsasi"
                    placeholderTextColor={COLORS.textMuted}
                  />
                </>
              )}

              <Text style={styles.fieldLabel}>Email</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="you@example.com"
                placeholderTextColor={COLORS.textMuted}
              />

              <Text style={styles.fieldLabel}>Password</Text>
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                placeholder="At least 8 characters"
                placeholderTextColor={COLORS.textMuted}
              />

              <TouchableOpacity
                style={styles.submitBtn}
                onPress={handleSubmit}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator color={COLORS.yellowText} />
                ) : (
                  <Text style={styles.submitBtnText}>
                    {mode === 'login' ? 'Log In' : `Sign Up as ${role.toUpperCase()}`}
                  </Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.switchModeBtn}
                onPress={() => setMode(mode === 'login' ? 'register' : 'login')}
              >
                <Text style={styles.switchModeText}>
                  {mode === 'login'
                    ? "Don't have an account? Sign Up"
                    : 'Already have an account? Log In'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: 28,
    paddingBottom: 20,
  },
  topSection: {
    alignItems: 'center',
  },
  heading: {
    color: '#FFFFFF',
    fontSize: 27,
    fontWeight: '800',
    marginTop: 18,
    marginBottom: 28,
    letterSpacing: -0.4,
  },
  oauthList: {
    width: '100%',
    gap: 13,
  },
  outlinedBtn: {
    height: 50,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: '#19191B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  leftIcon: {
    position: 'absolute',
    left: 16,
  },
  outlinedBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
  },
  bottomSection: {
    alignItems: 'center',
    gap: 12,
  },
  alreadyText: {
    color: COLORS.textSecondary,
    fontSize: 15,
  },
  loginPill: {
    width: '100%',
    height: 50,
    borderRadius: RADIUS.pill,
    backgroundColor: '#36363A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginPillText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  termsText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
    paddingHorizontal: 18,
    marginTop: 4,
  },
  underline: {
    textDecorationLine: 'underline',
    color: '#D0D0D6',
  },
  serverToggle: {
    marginTop: 2,
  },
  serverToggleText: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  serverBox: {
    width: '100%',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  serverLabel: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginBottom: 6,
  },
  serverRow: {
    flexDirection: 'row',
    gap: 8,
  },
  serverInput: {
    flex: 1,
    backgroundColor: COLORS.bg,
    color: '#FFFFFF',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    height: 38,
    fontSize: 13,
  },
  serverSaveBtn: {
    backgroundColor: COLORS.yellow,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  serverSaveText: {
    color: COLORS.yellowText,
    fontWeight: '800',
    fontSize: 13,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalCard: {
    width: '100%',
    maxWidth: 412,
    backgroundColor: '#1B1B1D',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '86%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
  },
  fieldLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 10,
  },
  roleRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 4,
  },
  roleChip: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  roleChipActive: {
    backgroundColor: COLORS.oliveCard,
    borderColor: COLORS.yellow,
  },
  roleChipTitle: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
  roleChipTitleActive: {
    color: COLORS.yellow,
  },
  roleChipSub: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  roleChipSubActive: {
    color: '#FFF2A6',
  },
  input: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: '#FFFFFF',
    height: 48,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  submitBtn: {
    backgroundColor: COLORS.yellow,
    height: 50,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  submitBtnText: {
    color: COLORS.yellowText,
    fontSize: 15,
    fontWeight: '800',
  },
  switchModeBtn: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  switchModeText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
});
