import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { HorizontalScroll } from '../../components/HorizontalScroll';
import { apiRequest } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SPACING } from '../../theme/whatnot';
import { AdminDashboardData, ApprovalRequest, DirectoryUser, UserRole } from '../../types/models';
import { showNotice } from '../../utils/notify';

type FilterTab = 'pending' | 'all' | 'buyer' | 'seller' | 'admin' | 'users';

export function AdminApprovalsScreen() {
  const { apiUrl, token, user: currentUser } = useAuth();
  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [filterTab, setFilterTab] = useState<FilterTab>('pending');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadApprovals = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiRequest<AdminDashboardData>(apiUrl, '/api/admin/dashboard', { token });
      setRequests(res.approval_requests || []);
      setDirectory(res.users_directory || []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    loadApprovals();
  }, [loadApprovals]);

  const handleRequestAction = async (req: ApprovalRequest, action: 'approve' | 'reject') => {
    setBusyId(`req-${req.id}`);
    try {
      await apiRequest(apiUrl, `/api/admin/approvals/${req.id}/${action}`, {
        method: 'POST',
        token,
      });
      showNotice(
        action === 'approve'
          ? `${req.requested_role.toUpperCase()} Approved`
          : 'Request Rejected',
        action === 'approve'
          ? `${req.applicant_name || 'User'} now has approved ${req.requested_role.toUpperCase()} access.`
          : `${req.applicant_name || 'User'}'s ${req.requested_role} request was rejected.`
      );
      await loadApprovals();
    } catch (err: any) {
      showNotice('Action failed', err?.message || 'Only Admins can approve accounts');
    } finally {
      setBusyId(null);
    }
  };

  const handleManageUser = async (
    targetUser: DirectoryUser,
    nextRole: UserRole,
    nextStatus: 'Approved' | 'Rejected'
  ) => {
    setBusyId(`user-${targetUser.id}`);
    try {
      await apiRequest(apiUrl, `/api/admin/users/${targetUser.id}/manage`, {
        method: 'POST',
        token,
        body: { role: nextRole, approval_status: nextStatus },
      });
      showNotice(
        'User Updated',
        `${targetUser.name} is now ${nextRole.toUpperCase()} (${nextStatus}).`
      );
      await loadApprovals();
    } catch (err: any) {
      showNotice('Update failed', err?.message || 'Unable to update user');
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'Pending').length,
    [requests]
  );

  const filteredRequests = useMemo(() => {
    if (filterTab === 'pending') return requests.filter((r) => r.status === 'Pending');
    if (filterTab === 'buyer' || filterTab === 'seller' || filterTab === 'admin') {
      return requests.filter((r) => r.requested_role === filterTab);
    }
    return requests;
  }, [requests, filterTab]);

  const roleBadgeColor = (role: string) => {
    if (role === 'admin') return COLORS.pink;
    if (role === 'seller') return COLORS.accentBlue;
    return COLORS.green;
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Admin Approvals</Text>
            <Text style={styles.sub}>
              Only Admins can approve Buyer, Seller & Admin accounts
            </Text>
          </View>
          <View style={styles.adminOnlyPill}>
            <Ionicons name="shield-checkmark" size={14} color={COLORS.pink} />
            <Text style={styles.adminOnlyText}>ADMIN ONLY</Text>
          </View>
        </View>

        <HorizontalScroll contentContainerStyle={styles.filterRow}>
          {(
            [
              { id: 'pending', label: `Pending (${pendingCount})` },
              { id: 'all', label: `All (${requests.length})` },
              { id: 'buyer', label: 'Buyers' },
              { id: 'seller', label: 'Sellers' },
              { id: 'admin', label: 'Admins' },
              { id: 'users', label: `Users (${directory.length})` },
            ] as const
          ).map((tab) => {
            const active = filterTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setFilterTab(tab.id)}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </HorizontalScroll>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.pink} />
        </View>
      ) : filterTab === 'users' ? (
        <FlatList
          data={directory}
          keyExtractor={(item) => `usr-${item.id}`}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadApprovals();
              }}
              tintColor={COLORS.pink}
            />
          }
          contentContainerStyle={styles.listPad}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.empty}>No users found.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const isSelf = item.id === currentUser?.id;
            const busy = busyId === `user-${item.id}`;
            return (
              <View style={styles.card}>
                <View style={styles.rowTop}>
                  <Text style={styles.name}>{item.name}</Text>
                  <View style={styles.badgesRow}>
                    <View
                      style={[
                        styles.roleTag,
                        { backgroundColor: roleBadgeColor(item.role) },
                      ]}
                    >
                      <Text style={styles.roleTagText}>{item.role.toUpperCase()}</Text>
                    </View>
                    <Text
                      style={[
                        styles.status,
                        item.approval_status === 'Approved' && { color: COLORS.green },
                        item.approval_status === 'Rejected' && { color: COLORS.liveRed },
                      ]}
                    >
                      {item.approval_status}
                    </Text>
                  </View>
                </View>

                <Text style={styles.email}>{item.email}</Text>

                {!isSelf && (
                  <View style={styles.dirActions}>
                    {(['buyer', 'seller', 'admin'] as UserRole[]).map((r) => (
                      <TouchableOpacity
                        key={r}
                        disabled={busy}
                        style={[
                          styles.miniRoleBtn,
                          item.role === r && item.approval_status === 'Approved' && styles.miniRoleBtnActive,
                        ]}
                        onPress={() => handleManageUser(item, r, 'Approved')}
                      >
                        <Text
                          style={[
                            styles.miniRoleText,
                            item.role === r && item.approval_status === 'Approved' && styles.miniRoleTextActive,
                          ]}
                        >
                          {r === item.role && item.approval_status === 'Approved'
                            ? `✓ ${r.toUpperCase()}`
                            : `Set ${r.toUpperCase()}`}
                        </Text>
                      </TouchableOpacity>
                    ))}
                    {item.approval_status !== 'Rejected' && (
                      <TouchableOpacity
                        disabled={busy}
                        style={styles.suspendBtn}
                        onPress={() => handleManageUser(item, item.role, 'Rejected')}
                      >
                        <Text style={styles.suspendText}>Suspend</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </View>
            );
          }}
        />
      ) : (
        <FlatList
          data={filteredRequests}
          keyExtractor={(item) => `req-${item.id}`}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadApprovals();
              }}
              tintColor={COLORS.pink}
            />
          }
          contentContainerStyle={styles.listPad}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.empty}>No {filterTab} approval requests right now.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const busy = busyId === `req-${item.id}`;
            return (
              <View style={styles.card}>
                <View style={styles.rowTop}>
                  <Text style={styles.name}>
                    {item.applicant_name || `User #${item.user_id}`}
                  </Text>
                  <View style={styles.badgesRow}>
                    <View
                      style={[
                        styles.roleTag,
                        { backgroundColor: roleBadgeColor(item.requested_role) },
                      ]}
                    >
                      <Text style={styles.roleTagText}>
                        {item.requested_role.toUpperCase()}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.status,
                        item.status === 'Approved' && { color: COLORS.green },
                        item.status === 'Rejected' && { color: COLORS.liveRed },
                      ]}
                    >
                      {item.status}
                    </Text>
                  </View>
                </View>

                <Text style={styles.email}>{item.applicant_email}</Text>
                <Text style={styles.metaLine}>
                  {item.request_type === 'account_signup' ? 'New Account Signup' : 'Role Upgrade Request'}
                  {item.categories ? ` • Categories: ${item.categories}` : ''}
                </Text>
                {item.notes ? <Text style={styles.notes}>{item.notes}</Text> : null}
                {item.reviewed_by_name ? (
                  <Text style={styles.reviewer}>Reviewed by Admin: {item.reviewed_by_name}</Text>
                ) : null}

                {item.status === 'Pending' && (
                  <View style={styles.actions}>
                    <TouchableOpacity
                      style={styles.rejectBtn}
                      disabled={busy}
                      onPress={() => handleRequestAction(item, 'reject')}
                    >
                      <Text style={styles.rejectText}>Reject</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.approveBtn}
                      disabled={busy}
                      onPress={() => handleRequestAction(item, 'approve')}
                    >
                      <Text style={styles.approveText}>
                        {busy ? 'Saving...' : `Approve ${item.requested_role.toUpperCase()}`}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { paddingTop: 12, paddingBottom: 6, gap: 10 },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    gap: 10,
  },
  title: { color: COLORS.text, fontSize: 23, fontWeight: '800' },
  sub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  adminOnlyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surfacePink,
    borderWidth: 1,
    borderColor: COLORS.pink,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  adminOnlyText: { color: COLORS.pink, fontSize: 10, fontWeight: '900' },
  filterRow: { paddingHorizontal: SPACING.lg, gap: 8 },
  filterPill: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  filterPillActive: {
    backgroundColor: COLORS.pink,
    borderColor: COLORS.pink,
  },
  filterText: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
  filterTextActive: { color: '#FFFFFF' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  empty: { color: COLORS.textSecondary, fontSize: 14 },
  listPad: { padding: SPACING.lg, gap: 12 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 5,
  },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  badgesRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  roleTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  roleTagText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  name: { color: COLORS.text, fontSize: 15, fontWeight: '800', flex: 1 },
  status: { color: COLORS.pink, fontSize: 12, fontWeight: '800' },
  email: { color: COLORS.textSecondary, fontSize: 12 },
  metaLine: { color: COLORS.accentBlue, fontSize: 12, fontWeight: '700', marginTop: 2 },
  notes: { color: COLORS.textSecondary, fontSize: 12 },
  reviewer: { color: COLORS.green, fontSize: 11, fontWeight: '700', marginTop: 2 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  rejectBtn: {
    flex: 1,
    height: 40,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surfaceLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectText: { color: COLORS.text, fontWeight: '700', fontSize: 13 },
  approveBtn: {
    flex: 1.5,
    height: 40,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.pink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  approveText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  dirActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  miniRoleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  miniRoleBtnActive: {
    backgroundColor: COLORS.surfacePink,
    borderColor: COLORS.pink,
  },
  miniRoleText: { color: COLORS.text, fontSize: 11, fontWeight: '700' },
  miniRoleTextActive: { color: COLORS.pink },
  suspendBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: '#FCEBED',
    borderWidth: 1,
    borderColor: '#FAD4D8',
  },
  suspendText: { color: COLORS.liveRed, fontSize: 11, fontWeight: '800' },
});
