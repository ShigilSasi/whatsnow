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
import { ShopOnWordmark, WhatnotLogo } from '../../components/WhatnotLogo';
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
    if (Platform.OS === 'web') {
      openModal('register');
      return;
    }
    Alert.alert(
      `${provider} Sign-In`,
      `Use "Continue with Email" or "Log In" to sign in as Buyer, Seller, or Admin (${apiUrl}).`,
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
        const loggedUser = await register(name, email, password, role);
        if (loggedUser.approval_status && loggedUser.approval_status !== 'Approved') {
          showNotice(
            'Approval Required',
            `Your ${role.toUpperCase()} account was created and sent to the Admin Approvals queue.`
          );
        }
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
          style={styles.heroBadge}
        >
          <WhatnotLogo size={58} />
        </TouchableOpacity>

        <ShopOnWordmark />

        <View style={styles.miniIconsRow}>
          {['🎧', '👟', '👗', '⌚', '🕶️'].map((em, i) => (
            <View key={i} style={styles.miniIconBubble}>
              <Text style={{ fontSize: 16 }}>{em}</Text>
            </View>
          ))}
        </View>

        {showServerBox && (
          <View style={styles.serverBox}>
            <Text style={styles.serverLabel}>Backend Server URL (Android LAN/Emulator)</Text>
            <View style={styles.serverRow}>
              <TextInput
                style={styles.serverInput}
                value={serverInput}
                onChangeText={setServerInput}
                autoCapitalize="none"
                placeholder="https://whatsnow-z7pt.onrender.com"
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
            <AntDesign name="google" size={20} color={COLORS.text} style={styles.leftIcon} />
            <Text style={styles.outlinedBtnText}>Continue with Google</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.outlinedBtn}
            onPress={() => handleOAuthHint('Facebook')}
          >
            <FontAwesome name="facebook-square" size={22} color={COLORS.text} style={styles.leftIcon} />
            <Text style={styles.outlinedBtnText}>Continue with Facebook</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.outlinedBtn}
            onPress={() => handleOAuthHint('Apple')}
          >
            <AntDesign name="apple" size={20} color={COLORS.text} style={styles.leftIcon} />
            <Text style={styles.outlinedBtnText}>Continue with Apple</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.emailPrimaryBtn}
            onPress={() => openModal('register')}
          >
            <Ionicons name="mail-outline" size={21} color="#FFFFFF" style={styles.leftIcon} />
            <Text style={styles.emailPrimaryText}>Continue with Email</Text>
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
                {mode === 'login' ? 'Welcome back to ShopOn' : 'Join ShopOn'}
              </Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {mode === 'register' && (
                <>
                  <Text style={styles.fieldLabel}>Select Role</Text>
                  <View style={styles.roleRow}>
                    {(
                      [
                        { id: 'buyer', label: 'Buyer', sub: 'Admin Approved' },
                        { id: 'seller', label: 'Seller', sub: 'Admin Approved' },
                        { id: 'admin', label: 'Admin', sub: 'Admin Only' },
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
                  <ActivityIndicator color="#FFFFFF" />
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
    paddingTop: 22,
    paddingBottom: 18,
  },
  topSection: {
    alignItems: 'center',
  },
  heroBadge: {
    width: 82,
    height: 82,
    borderRadius: 24,
    backgroundColor: COLORS.surfacePink,
    borderWidth: 1,
    borderColor: '#FFD6EA',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  miniIconsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    marginBottom: 22,
  },
  miniIconBubble: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.surfacePink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  oauthList: {
    width: '100%',
    gap: 11,
  },
  outlinedBtn: {
    height: 48,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: '#FFFFFF',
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
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
  },
  emailPrimaryBtn: {
    height: 48,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.pink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  emailPrimaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  bottomSection: {
    alignItems: 'center',
    gap: 10,
  },
  alreadyText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  loginPill: {
    width: '100%',
    height: 48,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginPillText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  termsText: {
    color: COLORS.textSecondary,
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 16,
    paddingHorizontal: 18,
    marginTop: 2,
  },
  underline: {
    textDecorationLine: 'underline',
    color: COLORS.pink,
    fontWeight: '700',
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
    marginBottom: 14,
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
    backgroundColor: '#FFFFFF',
    color: COLORS.text,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    height: 38,
    fontSize: 13,
  },
  serverSaveBtn: {
    backgroundColor: COLORS.pink,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  serverSaveText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(21,13,33,0.55)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalCard: {
    width: '100%',
    maxWidth: 412,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '86%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    color: COLORS.text,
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
    backgroundColor: COLORS.surfacePink,
    borderColor: COLORS.pink,
  },
  roleChipTitle: {
    color: COLORS.text,
    fontWeight: '800',
    fontSize: 14,
  },
  roleChipTitleActive: {
    color: COLORS.pink,
  },
  roleChipSub: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  roleChipSubActive: {
    color: COLORS.pinkDark,
  },
  input: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.text,
    height: 48,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  submitBtn: {
    backgroundColor: COLORS.pink,
    height: 50,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  submitBtnText: {
    color: '#FFFFFF',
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
