import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Svg, { Circle, G, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SPACING } from '../../theme/whatnot';
import { AdminDashboardData } from '../../types/models';

const SCREEN_W = Math.min(Dimensions.get('window').width, 412);

const DONUT_COLORS = [
  COLORS.pink,
  COLORS.accentBlue,
  COLORS.green,
  '#FF8A3D',
  '#8B5CF6',
];

function DonutChart({
  segments,
  centerValue,
  centerLabel,
}: {
  segments: Array<{ label: string; value: number; sub?: string; color: string }>;
  centerValue: string;
  centerLabel: string;
}) {
  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const size = 124;
  const strokeWidth = 18;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativePct = 0;

  return (
    <View style={styles.donutRow}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size}>
          <G rotation="-90" origin={`${size / 2}, ${size / 2}`}>
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={COLORS.surfaceLight}
              strokeWidth={strokeWidth}
              fill="transparent"
            />
            {total > 0 &&
              segments.map((seg) => {
                const pct = Math.max(0, seg.value) / total;
                if (pct <= 0) return null;
                const dashLength = pct * circumference;
                const dashOffset = -cumulativePct * circumference;
                cumulativePct += pct;
                return (
                  <Circle
                    key={seg.label}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    stroke={seg.color}
                    strokeWidth={strokeWidth}
                    strokeDasharray={`${dashLength} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                    fill="transparent"
                  />
                );
              })}
          </G>
        </Svg>
        <View style={styles.donutCenter} pointerEvents="none">
          <Text style={styles.donutCenterVal}>{centerValue}</Text>
          <Text style={styles.donutCenterLabel}>{centerLabel}</Text>
        </View>
      </View>

      <View style={styles.donutLegend}>
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <View key={seg.label} style={styles.donutLegendRow}>
              <View style={[styles.legendDot, { backgroundColor: seg.color }]} />
              <Text style={styles.legendLabel} numberOfLines={1}>
                {seg.label}
              </Text>
              <Text style={styles.legendVal}>
                {seg.sub || `${seg.value}`} ({pct}%)
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function AdminDashboardScreen() {
  const { apiUrl, token } = useAuth();
  const navigation = useNavigation<any>();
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
  const paymentMethods = data?.charts.payment_method_breakdown || [];
  const orderStatuses = data?.charts.order_status_breakdown || [];
  const auctionStatuses = data?.charts.auction_status_breakdown || [];
  const topSellers = data?.charts.top_sellers || [];

  const maxDaily = Math.max(1, ...dailyGmv.map((d) => Number(d.gmv || 0)));
  const maxDailyOrders = Math.max(1, ...dailyGmv.map((d) => Number(d.orders_count || 0)));
  const maxCatRev = Math.max(1, ...categories.map((c) => Number(c.revenue || 0)));
  const maxSellerRev = Math.max(1, ...topSellers.map((s) => Number(s.revenue || 0)));
  const chartW = SCREEN_W - 64;

  const totalOrdersBreakdown = Math.max(
    1,
    orderStatuses.reduce((sum, item) => sum + Number(item.count || 0), 0)
  );
  const totalAuctionsBreakdown = Math.max(
    1,
    auctionStatuses.reduce((sum, item) => sum + Number(item.count || 0), 0)
  );

  // Polyline points for daily order count trend overlay
  const orderTrendPoints = dailyGmv
    .map((item, idx) => {
      const slotW = chartW / Math.max(dailyGmv.length, 1);
      const x = idx * slotW + slotW / 2;
      const y = 114 - (Number(item.orders_count || 0) / maxDailyOrders) * 78;
      return `${x},${y}`;
    })
    .join(' ');

  const userSegments = [
    { label: 'Buyers', value: kpis?.total_buyers || 0, color: COLORS.accentBlue },
    { label: 'Sellers', value: kpis?.total_sellers || 0, color: COLORS.pink },
    { label: 'Admins', value: kpis?.total_admins || 0, color: COLORS.green },
    { label: 'Pending', value: kpis?.pending_users_count || 0, color: '#FF8A3D' },
  ];

  const paymentSegments = paymentMethods.map((pm, idx) => ({
    label: pm.payment_method,
    value: Number(pm.volume || 0),
    sub: `$${Math.round(Number(pm.volume || 0))}`,
    color: DONUT_COLORS[idx % DONUT_COLORS.length],
  }));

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
            <Text style={styles.title}>Admin KPI & Charts</Text>
            <Text style={styles.subtitle}>Real-time sales, streams, users & approvals</Text>
          </View>
          <View style={styles.liveChip}>
            <View style={styles.liveDot} />
            <Text style={styles.liveChipText}>LIVE</Text>
          </View>
        </View>

        {/* Pending Approvals Action Banner */}
        {(kpis?.pending_approvals_count || 0) > 0 && (
          <TouchableOpacity
            style={styles.alertBanner}
            onPress={() => navigation.navigate('Approvals')}
          >
            <View style={styles.alertIcon}>
              <Ionicons name="shield-checkmark" size={20} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.alertTitle}>
                {kpis?.pending_approvals_count} Pending Admin Approvals
              </Text>
              <Text style={styles.alertSub}>
                Buyers: {kpis?.pending_buyers_count || 0} • Sellers: {kpis?.pending_sellers_count || 0} • Admins: {kpis?.pending_admins_count || 0}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.pink} />
          </TouchableOpacity>
        )}

        {/* Top 6 KPI Cards */}
        <View style={styles.kpiGrid}>
          <View style={styles.kpiCard}>
            <Ionicons name="cash-outline" size={20} color={COLORS.yellow} />
            <Text style={styles.kpiValue}>${Number(kpis?.total_gmv || 0).toLocaleString()}</Text>
            <Text style={styles.kpiLabel}>
              GMV • {kpis?.orders_count || 0} orders (Avg ${Number(kpis?.avg_order_value || 0).toFixed(0)})
            </Text>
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
              Active Streams • {kpis?.live_viewers_count || 0} live viewers
            </Text>
          </View>

          <View style={styles.kpiCard}>
            <Ionicons name="hammer-outline" size={20} color={COLORS.accentBlue} />
            <Text style={styles.kpiValue}>{kpis?.total_bids_count || 0}</Text>
            <Text style={styles.kpiLabel}>
              Total Bids • {kpis?.active_auctions_count || 0} active / {kpis?.ended_auctions_count || 0} ended
            </Text>
          </View>

          <View style={styles.kpiCard}>
            <Ionicons name="people-outline" size={20} color={COLORS.pink} />
            <Text style={styles.kpiValue}>{kpis?.total_users || 0}</Text>
            <Text style={styles.kpiLabel}>
              {kpis?.total_buyers || 0} Buyers • {kpis?.total_sellers || 0} Sellers • {kpis?.total_admins || 0} Admins
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.kpiCard, { borderColor: COLORS.pink }]}
            onPress={() => navigation.navigate('Approvals')}
          >
            <Ionicons name="checkmark-done-circle-outline" size={20} color={COLORS.pink} />
            <Text style={[styles.kpiValue, { color: COLORS.pink }]}>
              {kpis?.pending_approvals_count || 0}
            </Text>
            <Text style={styles.kpiLabel}>
              Pending Approvals (Tap to review)
            </Text>
          </TouchableOpacity>
        </View>

        {/* Chart 1: 7-Day GMV Bar + Order Volume Trend Line */}
        <View style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <Text style={styles.chartTitle}>Daily GMV & Orders Trend (7D)</Text>
            <Text style={styles.chartBadge}>Bars: $ GMV • Line: Orders</Text>
          </View>
          {dailyGmv.length === 0 ? (
            <Text style={styles.emptyChart}>No completed orders in the past 7 days yet.</Text>
          ) : (
            <Svg width={chartW} height={164}>
              <Line
                x1={0}
                y1={122}
                x2={chartW}
                y2={122}
                stroke={COLORS.border}
                strokeWidth={1}
              />
              {dailyGmv.map((item, idx) => {
                const slotW = chartW / Math.max(dailyGmv.length, 1);
                const barW = Math.min(34, slotW * 0.54);
                const barH = Math.max(10, (Number(item.gmv) / maxDaily) * 98);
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
                      fill={COLORS.pink}
                      opacity={0.88}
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
              {dailyGmv.length > 1 && (
                <Polyline
                  points={orderTrendPoints}
                  fill="none"
                  stroke={COLORS.accentBlue}
                  strokeWidth={2.5}
                />
              )}
              {dailyGmv.map((item, idx) => {
                const slotW = chartW / Math.max(dailyGmv.length, 1);
                const cx = idx * slotW + slotW / 2;
                const cy = 114 - (Number(item.orders_count || 0) / maxDailyOrders) * 78;
                return (
                  <Circle
                    key={`pt-${item.day}`}
                    cx={cx}
                    cy={cy}
                    r={4}
                    fill={COLORS.accentBlue}
                    stroke="#FFFFFF"
                    strokeWidth={1.5}
                  />
                );
              })}
            </Svg>
          )}
        </View>

        {/* Chart 2: Payment Method Donut Chart */}
        <View style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <Text style={styles.chartTitle}>Payment Method Volume Mix</Text>
            <Text style={styles.chartBadge}>{paymentMethods.length} methods</Text>
          </View>
          {paymentSegments.length === 0 ? (
            <Text style={styles.emptyChart}>Payment breakdown will appear once checkout begins.</Text>
          ) : (
            <DonutChart
              segments={paymentSegments}
              centerValue={`$${Math.round(Number(kpis?.total_gmv || 0))}`}
              centerLabel="Volume"
            />
          )}
        </View>

        {/* Chart 3: Marketplace Roles & Approvals Donut */}
        <View style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <Text style={styles.chartTitle}>Users & Approval Status Mix</Text>
            <Text style={styles.chartBadge}>{kpis?.total_users || 0} total accounts</Text>
          </View>
          <DonutChart
            segments={userSegments}
            centerValue={`${kpis?.total_users || 0}`}
            centerLabel="Accounts"
          />
        </View>

        {/* Chart 4: Revenue by Category Horizontal Chart */}
        <View style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <Text style={styles.chartTitle}>Revenue by Category</Text>
            <Text style={styles.chartBadge}>{kpis?.total_products_count || 0} listings</Text>
          </View>
          {categories.length === 0 ? (
            <Text style={styles.emptyChart}>Category sales will appear once orders are placed.</Text>
          ) : (
            <View style={{ gap: 12, marginTop: 8 }}>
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

        {/* Chart 5: Order Fulfillment & Auction Status Breakdown */}
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>Fulfillment & Auction Pipeline</Text>

          <Text style={styles.subChartHeading}>Order Statuses</Text>
          {orderStatuses.length === 0 ? (
            <Text style={styles.emptyChart}>No orders recorded yet.</Text>
          ) : (
            <View style={{ gap: 8, marginTop: 6 }}>
              {orderStatuses.map((st) => {
                const pct = Math.max(6, Math.round((Number(st.count) / totalOrdersBreakdown) * 100));
                const barColor =
                  st.status === 'Delivered'
                    ? COLORS.green
                    : st.status === 'Shipped'
                    ? COLORS.accentBlue
                    : st.status === 'Cancelled'
                    ? COLORS.liveRed
                    : COLORS.pink;
                return (
                  <View key={st.status}>
                    <View style={styles.catBarHead}>
                      <Text style={styles.catName}>{st.status}</Text>
                      <Text style={styles.catAmount}>
                        {st.count} ({pct}%) • ${Number(st.total || 0).toFixed(0)}
                      </Text>
                    </View>
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: barColor }]} />
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          <Text style={[styles.subChartHeading, { marginTop: 16 }]}>Live Auction Outcomes</Text>
          {auctionStatuses.length === 0 ? (
            <Text style={styles.emptyChart}>No auctions run yet.</Text>
          ) : (
            <View style={{ gap: 8, marginTop: 6 }}>
              {auctionStatuses.map((au) => {
                const pct = Math.max(6, Math.round((Number(au.count) / totalAuctionsBreakdown) * 100));
                const color = au.status === 'Active' ? COLORS.liveRed : COLORS.green;
                return (
                  <View key={au.status}>
                    <View style={styles.catBarHead}>
                      <Text style={styles.catName}>{au.status}</Text>
                      <Text style={styles.catAmount}>
                        {au.count} ({pct}%)
                      </Text>
                    </View>
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: color }]} />
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* Chart 6: Top Sellers Leaderboard */}
        <View style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <Text style={styles.chartTitle}>Top Sellers Leaderboard</Text>
            <Text style={styles.chartBadge}>Gross Sales</Text>
          </View>
          {topSellers.length === 0 ? (
            <Text style={styles.emptyChart}>Seller leaderboard populates after first sales.</Text>
          ) : (
            <View style={{ gap: 10, marginTop: 8 }}>
              {topSellers.map((seller, idx) => {
                const pct = Math.max(10, (Number(seller.revenue) / maxSellerRev) * 100);
                return (
                  <View key={seller.id}>
                    <View style={styles.catBarHead}>
                      <Text style={styles.catName}>
                        #{idx + 1} @{seller.name}
                      </Text>
                      <Text style={styles.catAmount}>
                        ${Number(seller.revenue).toFixed(0)} ({seller.orders_count} orders)
                      </Text>
                    </View>
                    <View style={styles.barTrack}>
                      <View
                        style={[styles.barFill, { width: `${pct}%`, backgroundColor: COLORS.pink }]}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}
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
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surfacePink,
    borderWidth: 1,
    borderColor: COLORS.pink,
    borderRadius: RADIUS.lg,
    padding: 12,
  },
  alertIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.pink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertTitle: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  alertSub: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },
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
  subChartHeading: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  emptyChart: { color: COLORS.textSecondary, fontSize: 13, marginTop: 10 },
  donutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 6,
  },
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutCenterVal: { color: COLORS.text, fontSize: 15, fontWeight: '900' },
  donutCenterLabel: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700' },
  donutLegend: { flex: 1, gap: 8 },
  donutLegendRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendLabel: { flex: 1, color: COLORS.text, fontSize: 12, fontWeight: '700' },
  legendVal: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '700' },
  catBarHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  catName: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
  catAmount: { color: COLORS.textSecondary, fontSize: 12 },
  barTrack: { height: 8, backgroundColor: COLORS.surfaceLight, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: COLORS.accentBlue, borderRadius: 4 },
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
