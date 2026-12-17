import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { HorizontalScroll } from '../../components/HorizontalScroll';
import { apiRequest } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SPACING } from '../../theme/whatnot';
import { Auction, BuyerBid, LiveStream, Order } from '../../types/models';

type ActivityTab = 'Purchases' | 'Bids' | 'Offers' | 'Saved';
type StatusFilter = 'All' | 'Presale' | 'In Progress' | 'Completed' | 'Refunds';

export function ActivityScreen() {
  const { apiUrl, token, user } = useAuth();
  const navigation = useNavigation<any>();
  const [activeTab, setActiveTab] = useState<ActivityTab>('Purchases');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [orders, setOrders] = useState<Order[]>([]);
  const [bids, setBids] = useState<BuyerBid[]>([]);
  const [wins, setWins] = useState<Auction[]>([]);
  const [savedStreams, setSavedStreams] = useState<LiveStream[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadActivity = useCallback(async () => {
    if (!token) return;
    try {
      const savedPromise = apiRequest<{ streams: LiveStream[] }>(apiUrl, '/api/streams/saved', {
        token,
      }).catch(() => ({ streams: [] }));

      if (user?.role === 'buyer') {
        const [ordersRes, bidsRes, winsRes, savedRes] = await Promise.all([
          apiRequest<{ orders: Order[] }>(apiUrl, '/api/orders/my-orders', { token }).catch(() => ({
            orders: [],
          })),
          apiRequest<{ bids: BuyerBid[] }>(apiUrl, '/api/auctions/my-bids', { token }).catch(() => ({
            bids: [],
          })),
          apiRequest<{ auctions: Auction[] }>(apiUrl, '/api/auctions/my-wins', { token }).catch(
            () => ({ auctions: [] })
          ),
          savedPromise,
        ]);
        setOrders(ordersRes.orders || []);
        setBids(bidsRes.bids || []);
        setWins(winsRes.auctions || []);
        setSavedStreams(savedRes.streams || []);
      } else {
        const savedRes = await savedPromise;
        setSavedStreams(savedRes.streams || []);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiUrl, token, user?.role]);

  useEffect(() => {
    loadActivity();
  }, [loadActivity]);

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'All') return orders;
    if (statusFilter === 'In Progress') {
      return orders.filter((o) =>
        ['Pending', 'Confirmed', 'Packed', 'Shipped', 'Out for Delivery'].includes(o.status)
      );
    }
    if (statusFilter === 'Completed') {
      return orders.filter((o) => o.status === 'Delivered');
    }
    if (statusFilter === 'Refunds') {
      return orders.filter((o) => o.status === 'Cancelled');
    }
    return [];
  }, [orders, statusFilter]);

  const renderBody = () => {
    if (loading) {
      return (
        <View style={styles.emptyWrap}>
          <ActivityIndicator size="large" color={COLORS.yellow} />
        </View>
      );
    }

    if (activeTab === 'Purchases') {
      if (filteredOrders.length === 0) {
        return (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>Your purchases will live here</Text>
            <Text style={styles.emptySub}>
              Go win an auction or two, then check back here for your purchase history.
            </Text>
          </View>
        );
      }
      return (
        <FlatList
          data={filteredOrders}
          keyExtractor={(item) => String(item.id)}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadActivity();
              }}
              tintColor={COLORS.yellow}
            />
          }
          contentContainerStyle={styles.listPad}
          renderItem={({ item }) => (
            <View style={styles.rowCard}>
              <View style={styles.rowLeft}>
                <Text style={styles.rowTitle}>Order #{item.id}</Text>
                <Text style={styles.rowSub}>
                  Status: {item.status}
                  {item.tracking_number ? ` • ${item.tracking_number}` : ''}
                </Text>
                <Text style={styles.rowMuted}>{item.city || 'Standard Shipping'}</Text>
              </View>
              <Text style={styles.rowPrice}>${Number(item.total_amount).toFixed(2)}</Text>
            </View>
          )}
        />
      );
    }

    if (activeTab === 'Bids') {
      if (bids.length === 0) {
        return (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>No bids placed yet</Text>
            <Text style={styles.emptySub}>
              Join any live show from Home and swipe to place your first bid!
            </Text>
          </View>
        );
      }
      return (
        <FlatList
          data={bids}
          keyExtractor={(item) => String(item.bid_id)}
          contentContainerStyle={styles.listPad}
          renderItem={({ item }) => (
            <View style={styles.rowCard}>
              <Text style={styles.itemEmoji}>{item.product_image || '📦'}</Text>
              <View style={styles.rowLeft}>
                <Text style={styles.rowTitle}>{item.product_name}</Text>
                <Text style={styles.rowSub}>
                  My Bid: ${Number(item.my_bid_amount).toFixed(2)} • Top: $
                  {Number(item.current_bid).toFixed(2)}
                </Text>
                <Text style={styles.rowMuted}>
                  {item.auction_status} • @{item.seller_name}
                </Text>
              </View>
            </View>
          )}
        />
      );
    }

    if (activeTab === 'Offers') {
      if (wins.length === 0) {
        return (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>Won auctions & offers</Text>
            <Text style={styles.emptySub}>
              When you win a live auction, claim and track it right here.
            </Text>
          </View>
        );
      }
      return (
        <FlatList
          data={wins}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listPad}
          renderItem={({ item }) => (
            <View style={styles.rowCard}>
              <Text style={styles.itemEmoji}>{item.product_image || '🏆'}</Text>
              <View style={styles.rowLeft}>
                <Text style={styles.rowTitle}>{item.product_name}</Text>
                <Text style={styles.rowSub}>
                  Won at ${Number(item.current_bid).toFixed(2)} • @{item.seller_name}
                </Text>
                <Text style={styles.rowMuted}>
                  {item.claimed_order_id ? `Claimed Order #${item.claimed_order_id}` : 'Ready to claim'}
                </Text>
              </View>
            </View>
          )}
        />
      );
    }

    if (savedStreams.length === 0) {
      return (
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyTitle}>No saved shows yet</Text>
          <Text style={styles.emptySub}>
            Tap the bookmark icon inside any live show to save it for later.
          </Text>
        </View>
      );
    }

    return (
      <FlatList
        data={savedStreams}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.listPad}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.rowCard}
            onPress={() => navigation.navigate('LiveRoom', { streamId: item.id })}
          >
            <Text style={styles.itemEmoji}>{item.thumbnail || '🎥'}</Text>
            <View style={styles.rowLeft}>
              <Text style={styles.rowTitle}>{item.title}</Text>
              <Text style={styles.rowSub}>
                @{item.seller_name} • {item.category}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textSecondary} />
          </TouchableOpacity>
        )}
      />
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header matching Screenshot 6 */}
      <View style={styles.header}>
        <Text style={styles.title}>Activity</Text>
        <View style={styles.headerRight}>
          <TouchableOpacity
            style={styles.findFriendsPill}
            onPress={() => Alert.alert('Find Friends', 'Invite friends and earn referral credits!')}
          >
            <Ionicons name="people-outline" size={15} color="#FFFFFF" />
            <Text style={styles.findFriendsText}>Find Friends</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.giftBtn}
            onPress={() => Alert.alert('Rewards', 'Refer friends to unlock up to $200 in credits.')}
          >
            <Ionicons name="gift-outline" size={18} color={COLORS.yellowText} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Underlined tabs */}
      <View style={styles.tabsRow}>
        {(['Purchases', 'Bids', 'Offers', 'Saved'] as ActivityTab[]).map((tab) => {
          const active = activeTab === tab;
          return (
            <TouchableOpacity
              key={tab}
              style={[styles.tabItem, active && styles.tabItemActive]}
              onPress={() => setActiveTab(tab)}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Filter pills */}
      <HorizontalScroll
        style={styles.chipScroll}
        contentContainerStyle={styles.chipRow}
      >
        {(['All', 'Presale', 'In Progress', 'Completed', 'Refunds'] as StatusFilter[]).map((chip) => {
          const active = statusFilter === chip;
          return (
            <TouchableOpacity
              key={chip}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setStatusFilter(chip)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{chip}</Text>
            </TouchableOpacity>
          );
        })}
      </HorizontalScroll>

      {/* Orange referral banner matching Screenshot 6 */}
      <LinearGradient
        colors={[COLORS.promoOrangeStart, COLORS.promoOrangeEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0.5 }}
        style={styles.promoCard}
      >
        <View style={styles.promoLeft}>
          <Text style={styles.promoText}>Earn up to $200 towards your next purchase!</Text>
          <TouchableOpacity
            style={styles.referBtn}
            onPress={() =>
              Alert.alert('Referral Link', `Share your code "${user?.name || 'whatsnow'}" with friends!`)
            }
          >
            <Text style={styles.referBtnText}>Refer Friends</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.coinCircle}>
          <Ionicons name="gift" size={34} color="#FFFFFF" />
        </View>
      </LinearGradient>

      <View style={{ flex: 1 }}>{renderBody()}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 10,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '800',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  findFriendsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  findFriendsText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  giftBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabsRow: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.lg,
    gap: 22,
    borderBottomWidth: 1,
    borderBottomColor: '#232326',
  },
  tabItem: {
    paddingVertical: 10,
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: '#FFFFFF',
  },
  tabText: {
    color: COLORS.textSecondary,
    fontSize: 15,
    fontWeight: '700',
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  chipScroll: {
    maxHeight: 54,
  },
  chipRow: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: 12,
    gap: 8,
    alignItems: 'center',
  },
  chip: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
  },
  chipActive: {
    backgroundColor: '#FFFFFF',
  },
  chipText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  chipTextActive: {
    color: '#111111',
  },
  promoCard: {
    marginHorizontal: SPACING.lg,
    marginTop: 6,
    borderRadius: RADIUS.lg,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  promoLeft: {
    flex: 1,
    paddingRight: 12,
  },
  promoText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 22,
    marginBottom: 12,
  },
  referBtn: {
    backgroundColor: '#FFFFFF',
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
  },
  referBtnText: {
    color: '#111111',
    fontSize: 12,
    fontWeight: '800',
  },
  coinCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptySub: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 19,
  },
  listPad: {
    padding: SPACING.lg,
    gap: 10,
  },
  rowCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  itemEmoji: {
    fontSize: 28,
  },
  rowLeft: {
    flex: 1,
  },
  rowTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  rowSub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  rowMuted: {
    color: COLORS.accentBlue,
    fontSize: 11,
    marginTop: 2,
  },
  rowPrice: {
    color: COLORS.green,
    fontSize: 15,
    fontWeight: '800',
  },
});
