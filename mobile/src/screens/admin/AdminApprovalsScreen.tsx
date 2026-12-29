import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiRequest } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SPACING } from '../../theme/whatnot';
import { AdminDashboardData, SellerApplication } from '../../types/models';
import { showNotice } from '../../utils/notify';

export function AdminApprovalsScreen() {
  const { apiUrl, token } = useAuth();
  const [apps, setApps] = useState<SellerApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadApps = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiRequest<AdminDashboardData>(apiUrl, '/api/admin/dashboard', { token });
      setApps(res.seller_applications || []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    loadApps();
  }, [loadApps]);

  const handleAction = async (id: number, action: 'approve' | 'reject') => {
    try {
      await apiRequest(apiUrl, `/api/admin/seller-applications/${id}/${action}`, {
        method: 'POST',
        token,
      });
      showNotice(
        action === 'approve' ? 'Seller Approved' : 'Application Rejected',
        action === 'approve'
          ? 'User now has Seller role & Go Live Studio permissions.'
          : 'Application marked as rejected.'
      );
      loadApps();
    } catch (err: any) {
      showNotice('Action failed', err?.message || 'Try again');
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Seller Approvals</Text>
        <Text style={styles.sub}>Review buyers applying to stream & sell</Text>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.yellow} />
        </View>
      ) : (
        <FlatList
          data={apps}
          keyExtractor={(item) => String(item.id)}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadApps();
              }}
              tintColor={COLORS.yellow}
            />
          }
          contentContainerStyle={styles.listPad}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.empty}>No seller applications submitted yet.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.rowTop}>
                <Text style={styles.name}>{item.applicant_name || `User #${item.user_id}`}</Text>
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
              <Text style={styles.email}>{item.applicant_email}</Text>
              <Text style={styles.cats}>Categories: {item.categories}</Text>

              {item.status === 'Pending' && (
                <View style={styles.actions}>
                  <TouchableOpacity
                    style={styles.rejectBtn}
                    onPress={() => handleAction(item.id, 'reject')}
                  >
                    <Text style={styles.rejectText}>Reject</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.approveBtn}
                    onPress={() => handleAction(item.id, 'approve')}
                  >
                    <Text style={styles.approveText}>Approve Seller</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { paddingHorizontal: SPACING.lg, paddingVertical: 12 },
  title: { color: COLORS.text, fontSize: 23, fontWeight: '800' },
  sub: { color: COLORS.textSecondary, fontSize: 13, marginTop: 3 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  empty: { color: COLORS.textSecondary, fontSize: 14 },
  listPad: { padding: SPACING.lg, gap: 12 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { color: COLORS.text, fontSize: 15, fontWeight: '800' },
  status: { color: COLORS.pink, fontSize: 12, fontWeight: '800' },
  email: { color: COLORS.textSecondary, fontSize: 12 },
  cats: { color: COLORS.accentBlue, fontSize: 12, fontWeight: '600', marginTop: 4 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 10 },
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
    flex: 1.4,
    height: 40,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  approveText: { color: COLORS.yellowText, fontWeight: '800', fontSize: 13 },
});
