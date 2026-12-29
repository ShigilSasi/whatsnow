import React, { useCallback, useEffect, useState } from 'react';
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
import { useNavigation } from '@react-navigation/native';
import { LiveBadge } from '../../components/LiveBadge';
import { apiRequest } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SPACING } from '../../theme/whatnot';
import { AdminDashboardData } from '../../types/models';

export function AdminLiveMonitorScreen() {
  const { apiUrl, token } = useAuth();
  const navigation = useNavigation<any>();
  const [streams, setStreams] = useState<AdminDashboardData['live_streams']>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadStreams = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiRequest<AdminDashboardData>(apiUrl, '/api/admin/dashboard', { token });
      setStreams(res.live_streams || []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    loadStreams();
  }, [loadStreams]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Live Stream Monitor</Text>
        <Text style={styles.sub}>Read-only oversight of active & scheduled broadcasts</Text>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.yellow} />
        </View>
      ) : (
        <FlatList
          data={streams}
          keyExtractor={(item) => String(item.id)}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadStreams();
              }}
              tintColor={COLORS.yellow}
            />
          }
          contentContainerStyle={styles.listPad}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.empty}>No live or scheduled streams right now.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.card}
              onPress={() => navigation.navigate('LiveRoom', { streamId: item.id })}
            >
              <View style={styles.topRow}>
                <LiveBadge count={item.viewer_count} label="watching" />
                <Text style={styles.peak}>Peak: {item.peak_viewers}</Text>
              </View>
              <Text style={styles.streamTitle}>{item.title}</Text>
              <Text style={styles.meta}>
                Seller: @{item.seller_name} • {item.category} • Mode: {item.stream_mode}
              </Text>
            </TouchableOpacity>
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
    gap: 6,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  peak: { color: COLORS.pink, fontSize: 12, fontWeight: '700' },
  streamTitle: { color: COLORS.text, fontSize: 15, fontWeight: '800' },
  meta: { color: COLORS.textSecondary, fontSize: 12 },
});
