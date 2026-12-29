import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G, Rect, Text as SvgText } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SPACING } from '../../theme/whatnot';
import { AdminDashboardData } from '../../types/models';

const SCREEN_W = Math.min(Dimensions.get('window').width, 412);

export function AdminDashboardScreen() {
  const { apiUrl, token } = useAuth();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiRequest<AdminDashboardData>(apiUrl, '/api/admin/dashboard', { token });
      setData(res);
    } catch {
      // Keep previous snapshot
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    loadDashboard();
    const timer = setInterval(loadDashboard, 15000);
    return () => clearInterval(timer);
  }, [loadDashboard]);

  if (loading && !data) {
    return (
      <SafeAreaView style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={COLORS.yellow} />
      </SafeAreaView>
    );
  }

  const kpis = data?.kpis;
  const dailyGmv = data?.charts.daily_gmv || [];
  const categories = data?.charts.revenue_by_category || [];
  const maxDaily = Math.max(1, ...dailyGmv.map((d) => Number(d.gmv || 0)));
  const maxCatRev = Math.max(1, ...categories.map((c) => Number(c.revenue || 0)));
  const chartW = SCREEN_W - 64;

  const totalUsers = Math.max(1, (kpis?.total_buyers || 0) + (kpis?.total_sellers || 0));
  const buyerPct = Math.round(((kpis?.total_buyers || 0) / totalUsers) * 100);
  const sellerPct = 100 - buyerPct;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadDashboard();
            }}
            tintColor={COLORS.yellow}
          />
        }
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Admin KPI Monitor</Text>
            <Text style={styles.subtitle}>Real-time platform health & analytics</Text>
          </View>
          <View style={styles.liveChip}>
            <View style={styles.liveDot} />
            <Text style={styles.liveChipText}>LIVE</Text>
          </View>
        </View>

        {/* Top 4 KPI Cards */}
        <View style={styles.kpiGrid}>
          <View style={styles.kpiCard}>
            <Ionicons name="cash-outline" size={20} color={COLORS.yellow} />
            <Text style={styles.kpiValue}>${Number(kpis?.total_gmv || 0).toLocaleString()}</Text>
            <Text style={styles.kpiLabel}>Total GMV ({kpis?.orders_count || 0} orders)</Text>
          </View>

          <View style={styles.kpiCard}>
            <Ionicons name="trending-up" size={20} color={COLORS.green} />
            <Text style={[styles.kpiValue, { color: COLORS.green }]}>
              ${Number(kpis?.platform_commission_collected ?? kpis?.platform_commission_estimate ?? 0).toLocaleString()}
            </Text>
            <Text style={styles.kpiLabel}>
              Fee Collected • Paid ${Number(kpis?.paid_gmv || 0).toFixed(0)} / COD ${Number(kpis?.pending_cod_gmv || 0).toFixed(0)}
            </Text>
          </View>

          <View style={styles.kpiCard}>
            <Ionicons name="radio" size={20} color={COLORS.liveRed} />
            <Text style={styles.kpiValue}>{kpis?.active_streams_count || 0}</Text>
            <Text style={styles.kpiLabel}>
              Active Streams ({kpis?.scheduled_streams_count || 0} sched.)
            </Text>
          </View>

          <View style={styles.kpiCard}>
            <Ionicons name="eye-outline" size={20} color={COLORS.accentBlue} />
            <Text style={styles.kpiValue}>{kpis?.live_viewers_count || 0}</Text>
            <Text style={styles.kpiLabel}>
              Live Viewers • {kpis?.total_bids_count || 0} bids
            </Text>
          </View>
        </View>

        {/* 7-Day GMV Bar Chart */}
        <View style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <Text style={styles.chartTitle}>Daily GMV Trend (7 Days)</Text>
            <Text style={styles.chartBadge}>{kpis?.active_auctions_count || 0} Active Auctions</Text>
          </View>
          {dailyGmv.length === 0 ? (
            <Text style={styles.emptyChart}>No completed orders in the past 7 days yet.</Text>
          ) : (
            <Svg width={chartW} height={160}>
              {dailyGmv.map((item, idx) => {
                const slotW = chartW / Math.max(dailyGmv.length, 1);
                const barW = Math.min(34, slotW * 0.58);
                const barH = Math.max(10, (Number(item.gmv) / maxDaily) * 105);
                const x = idx * slotW + (slotW - barW) / 2;
                const y = 122 - barH;
                return (
                  <G key={item.day}>
                    <Rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={6}
                      fill={COLORS.yellow}
                    />
                    <SvgText
                      x={x + barW / 2}
                      y={y - 6}
                      fontSize="10"
                      fontWeight="bold"
                      fill={COLORS.text}
                      textAnchor="middle"
                    >
                      ${Math.round(Number(item.gmv))}
                    </SvgText>
                    <SvgText
                      x={x + barW / 2}
                      y={144}
                      fontSize="10"
                      fill={COLORS.textSecondary}
                      textAnchor="middle"
                    >
                      {item.day}
                    </SvgText>
                  </G>
                );
              })}
            </Svg>
          )}
        </View>

        {/* Revenue by Category Horizontal Chart */}
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>Revenue by Category</Text>
          {categories.length === 0 ? (
            <Text style={styles.emptyChart}>Category sales will appear once orders are placed.</Text>
          ) : (
            <View style={{ gap: 12, marginTop: 10 }}>
              {categories.map((cat) => {
                const pct = Math.max(8, (Number(cat.revenue) / maxCatRev) * 100);
                return (
                  <View key={cat.category}>
                    <View style={styles.catBarHead}>
                      <Text style={styles.catName}>{cat.category}</Text>
                      <Text style={styles.catAmount}>
                        ${Number(cat.revenue).toFixed(0)} ({cat.orders_count} orders)
                      </Text>
                    </View>
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { width: `${pct}%` }]} />
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* User Breakdown Card */}
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>Marketplace User Mix</Text>
          <View style={styles.mixBar}>
            <View style={[styles.mixBuyers, { width: `${Math.max(10, buyerPct)}%` }]} />
            <View style={[styles.mixSellers, { width: `${Math.max(10, sellerPct)}%` }]} />
          </View>
          <View style={styles.mixLegend}>
            <Text style={styles.legendText}>
              ● Buyers: {kpis?.total_buyers || 0} ({buyerPct}%)
            </Text>
            <Text style={[styles.legendText, { color: COLORS.yellow }]}>
              ● Sellers: {kpis?.total_sellers || 0} ({sellerPct}%)
            </Text>
          </View>
        </View>

        {/* Recent Orders */}
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>Recent Platform Orders</Text>
          {(data?.recent_orders || []).slice(0, 5).map((ord) => (
            <View key={ord.id} style={styles.orderRow}>
              <View>
                <Text style={styles.orderTitle}>
                  Order #{ord.id} • {ord.customer_name}
                </Text>
                <Text style={styles.orderSub}>{ord.status}</Text>
              </View>
              <Text style={styles.orderAmt}>${Number(ord.total_amount).toFixed(2)}</Text>
            </View>
          ))}
        </View>

        {/* Recent Transactions Ledger */}
        <View style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <Text style={styles.chartTitle}>Recent Transactions Ledger</Text>
            <Text style={styles.chartBadge}>{kpis?.transactions_count || 0} total</Text>
          </View>
          {(data?.recent_transactions || []).length === 0 ? (
            <Text style={styles.emptyChart}>No transactions recorded yet.</Text>
          ) : (
            (data?.recent_transactions || []).slice(0, 8).map((txn) => (
              <View key={txn.id} style={styles.orderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.orderTitle}>
                    {txn.txn_ref} • {txn.payment_method} ({txn.payment_status})
                  </Text>
                  <Text style={styles.orderSub}>
                    {txn.txn_type === 'seller_withdrawal'
                      ? `Withdrawal by ${txn.seller_name || 'Seller'}`
                      : `${txn.buyer_name || 'Buyer'} → ${txn.seller_name || 'Platform'} (Fee $${Number(txn.platform_fee).toFixed(2)})`}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.orderAmt,
                    txn.txn_type === 'seller_withdrawal' && { color: COLORS.liveRed },
                  ]}
                >
                  ${Number(txn.gross_amount).toFixed(2)}
                </Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  scrollContent: { padding: SPACING.lg, gap: 14, paddingBottom: 32 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: COLORS.text, fontSize: 24, fontWeight: '800' },
  subtitle: { color: COLORS.textSecondary, fontSize: 13, marginTop: 2 },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FCEBED',
    borderWidth: 1,
    borderColor: COLORS.liveRed,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.liveRed },
  liveChipText: { color: COLORS.liveRed, fontSize: 11, fontWeight: '900' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  kpiCard: {
    width: '48.5%',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 6,
  },
  kpiValue: { color: COLORS.text, fontSize: 22, fontWeight: '900' },
  kpiLabel: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '600' },
  chartCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  chartTitle: { color: COLORS.text, fontSize: 16, fontWeight: '800' },
  chartBadge: { color: COLORS.pink, fontSize: 11, fontWeight: '700' },
  emptyChart: { color: COLORS.textSecondary, fontSize: 13, marginTop: 10 },
  catBarHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  catName: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
  catAmount: { color: COLORS.textSecondary, fontSize: 12 },
  barTrack: { height: 8, backgroundColor: COLORS.surfaceLight, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: COLORS.accentBlue, borderRadius: 4 },
  mixBar: {
    flexDirection: 'row',
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
    marginTop: 12,
    gap: 2,
  },
  mixBuyers: { backgroundColor: COLORS.accentBlue, height: '100%' },
  mixSellers: { backgroundColor: COLORS.yellow, height: '100%' },
  mixLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  legendText: { color: COLORS.accentBlue, fontSize: 12, fontWeight: '700' },
  orderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  orderTitle: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
  orderSub: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  orderAmt: { color: COLORS.green, fontSize: 14, fontWeight: '800' },
});
