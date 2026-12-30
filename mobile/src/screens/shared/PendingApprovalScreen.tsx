import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ShopOnWordmark, WhatnotLogo } from '../../components/WhatnotLogo';
import { apiRequest } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SPACING } from '../../theme/whatnot';
import { UserRole } from '../../types/models';
import { showNotice } from '../../utils/notify';

export function PendingApprovalScreen() {
  const { user, apiUrl, token, refreshMe, logout } = useAuth();
  const [checking, setChecking] = useState(false);
  const [requestingRole, setRequestingRole] = useState<UserRole | null>(null);

  const status = user?.approval_status || 'Pending';
  const requestedRole = (user?.requested_role || user?.role || 'buyer').toUpperCase();
  const isRejected = status === 'Rejected';

  const handleCheckStatus = async () => {
    setChecking(true);
    try {
      await refreshMe();
    } catch (err: any) {
      showNotice('Status Check', err?.message || 'Unable to reach server');
    } finally {
      setChecking(false);
    }
  };

  const handleRequestRole = async (nextRole: UserRole) => {
    if (!token) return;
    setRequestingRole(nextRole);
    try {
      await apiRequest(apiUrl, '/api/approvals/request', {
        method: 'POST',
        token,
        body: {
          requested_role: nextRole,
          notes: `Requesting ${nextRole} access from approval gate`,
        },
      });
      await refreshMe();
      showNotice(
        'Request Updated',
        `Your ${nextRole.toUpperCase()} approval request is now in the Admin queue.`
      );
    } catch (err: any) {
      showNotice('Request Failed', err?.message || 'Could not submit request');
    } finally {
      setRequestingRole(null);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.brandRow}>
          <WhatnotLogo size={46} />
          <ShopOnWordmark compact />
        </View>

        <View style={styles.card}>
          <View style={[styles.iconCircle, isRejected && styles.iconCircleRejected]}>
            <Ionicons
              name={isRejected ? 'close-circle-outline' : 'shield-checkmark-outline'}
              size={38}
              color={isRejected ? COLORS.liveRed : COLORS.pink}
            />
          </View>

          <View style={[styles.statusBadge, isRejected && styles.statusBadgeRejected]}>
            <Text style={[styles.statusBadgeText, isRejected && styles.statusBadgeTextRejected]}>
              {status.toUpperCase()} • {requestedRole} ACCESS
            </Text>
          </View>

          <Text style={styles.title}>
            {isRejected ? 'Account Request Rejected' : 'Awaiting Admin Approval'}
          </Text>
          <Text style={styles.subtitle}>
            {isRejected
              ? `An Admin declined your ${requestedRole} request. You can submit a new role request below or contact an Admin.`
              : `Hi ${user?.name || 'there'}, an approved Admin must review and approve Buyer, Seller, and Admin accounts before full access is unlocked.`}
          </Text>

          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>Signed in as</Text>
            <Text style={styles.infoVal}>{user?.email}</Text>
            <Text style={styles.infoMeta}>Requested Role: {requestedRole}</Text>
          </View>

          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={handleCheckStatus}
            disabled={checking}
          >
            {checking ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="refresh" size={18} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Check Approval Status</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.switchCard}>
          <Text style={styles.switchTitle}>Switch or Resubmit Role Request</Text>
          <Text style={styles.switchSub}>
            Only an approved Admin can grant Buyer, Seller, or Admin access.
          </Text>
          <View style={styles.roleRow}>
            {(['buyer', 'seller', 'admin'] as UserRole[]).map((r) => {
              const active = (user?.requested_role || user?.role) === r;
              const busy = requestingRole === r;
              return (
                <TouchableOpacity
                  key={r}
                  style={[styles.roleChip, active && styles.roleChipActive]}
                  disabled={Boolean(requestingRole)}
                  onPress={() => handleRequestRole(r)}
                >
                  {busy ? (
                    <ActivityIndicator size="small" color={COLORS.pink} />
                  ) : (
                    <Text style={[styles.roleChipText, active && styles.roleChipTextActive]}>
                      {r.toUpperCase()}
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <TouchableOpacity style={styles.logoutBtn} onPress={logout}>
          <Ionicons name="log-out-outline" size={18} color={COLORS.liveRed} />
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.xl, gap: 18, flexGrow: 1, justifyContent: 'center' },
  brandRow: { alignItems: 'center', gap: 8, marginBottom: 4 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 22,
    alignItems: 'center',
    gap: 12,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.surfacePink,
    borderWidth: 1,
    borderColor: COLORS.pink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleRejected: {
    backgroundColor: '#FCEBED',
    borderColor: COLORS.liveRed,
  },
  statusBadge: {
    backgroundColor: COLORS.surfacePink,
    borderWidth: 1,
    borderColor: COLORS.pink,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  statusBadgeRejected: {
    backgroundColor: '#FCEBED',
    borderColor: COLORS.liveRed,
  },
  statusBadgeText: {
    color: COLORS.pink,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  statusBadgeTextRejected: { color: COLORS.liveRed },
  title: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  infoBox: {
    width: '100%',
    backgroundColor: COLORS.bg,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    alignItems: 'center',
    gap: 2,
  },
  infoLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  infoVal: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  infoMeta: { color: COLORS.pink, fontSize: 12, fontWeight: '700', marginTop: 2 },
  primaryBtn: {
    width: '100%',
    height: 48,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.pink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  switchCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 8,
  },
  switchTitle: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  switchSub: { color: COLORS.textSecondary, fontSize: 12 },
  roleRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  roleChip: {
    flex: 1,
    height: 40,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleChipActive: {
    borderColor: COLORS.pink,
    backgroundColor: COLORS.surfacePink,
  },
  roleChipText: { color: COLORS.text, fontSize: 12, fontWeight: '800' },
  roleChipTextActive: { color: COLORS.pink },
  logoutBtn: {
    height: 46,
    borderRadius: RADIUS.pill,
    backgroundColor: '#FCEBED',
    borderWidth: 1,
    borderColor: '#FAD4D8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logoutText: { color: COLORS.liveRed, fontSize: 14, fontWeight: '700' },
});
