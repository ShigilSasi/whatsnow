import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { HorizontalScroll } from '../../components/HorizontalScroll';
import { LiveBadge } from '../../components/LiveBadge';
import { apiRequest } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SPACING } from '../../theme/whatnot';
import { LiveStream } from '../../types/models';

const CATEGORY_CARDS = [
  { id: 'For You', label: 'For You', emoji: '👤' },
  { id: 'Electronics', label: 'Electronics', emoji: '🎧' },
  { id: 'Fashion', label: 'Fashion', emoji: '👟' },
  { id: 'Watches', label: 'Watches', emoji: '⌚' },
  { id: 'Toys & Hobbies', label: 'Toys & Games', emoji: '🎮' },
];

const CARD_GRADIENTS: [string, string][] = [
  ['#122C5B', '#0B1221'],
  ['#3B2618', '#151211'],
  ['#4A1842', '#170E1A'],
  ['#123E3B', '#0B1718'],
];

export function HomeScreen() {
  const { apiUrl, token } = useAuth();
  const navigation = useNavigation<any>();
  const [streams, setStreams] = useState<LiveStream[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('For You');

  const fetchStreams = useCallback(async () => {
    try {
      const data = await apiRequest<{ streams: LiveStream[] }>(apiUrl, '/api/streams', { token });
      setStreams(data.streams || []);
    } catch {
      // Keep previous list if offline
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    fetchStreams();
  }, [fetchStreams]);

  const filteredStreams = useMemo(() => {
    return streams.filter((s) => {
      const matchesCategory =
        selectedCategory === 'For You' ||
        s.category?.toLowerCase().includes(selectedCategory.toLowerCase());
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        s.title.toLowerCase().includes(q) ||
        s.seller_name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [streams, selectedCategory, search]);

  const renderStreamCard = ({ item, index }: { item: LiveStream; index: number }) => {
    const gradient = CARD_GRADIENTS[index % CARD_GRADIENTS.length];
    const startPrice =
      item.auction?.current_bid ?? item.auction?.starting_price ?? item.featured_product?.price;

    return (
      <TouchableOpacity
        style={styles.cardWrap}
        activeOpacity={0.88}
        onPress={() => navigation.navigate('LiveRoom', { streamId: item.id })}
      >
        <View style={styles.sellerRow}>
          <View style={styles.sellerAvatar}>
            <Text style={styles.sellerInitial}>
              {(item.seller_name || 'S').charAt(0).toUpperCase()}
            </Text>
          </View>
          <Text style={styles.sellerHandle} numberOfLines={1}>
            {item.seller_name}
          </Text>
        </View>

        <LinearGradient colors={gradient} style={styles.coverBox}>
          <View style={styles.coverTopRow}>
            <LiveBadge count={item.viewer_count || 1} />
          </View>

          <View style={styles.coverCenter}>
            <Text style={styles.coverEmoji}>
              {item.featured_product?.image || item.thumbnail || '🎥'}
            </Text>
            <View style={styles.liveTag}>
              <Text style={styles.liveTagText}>
                {item.status === 'Live' ? 'LIVE SHOW' : 'UPCOMING'}
              </Text>
            </View>
          </View>

          {item.featured_product ? (
            <View style={styles.coverFooterPill}>
              <Text style={styles.coverFooterText} numberOfLines={1}>
                {item.featured_product.name}
              </Text>
            </View>
          ) : null}
        </LinearGradient>

        <Text style={styles.streamTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.streamMeta} numberOfLines={1}>
          {item.category}
          {startPrice ? ` • $${Number(startPrice).toFixed(0)} Starts` : ' • Instant Deals'}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Top Search & Action Bar matching Screenshot 2 */}
      <View style={styles.topBar}>
        <View style={styles.searchPill}>
          <Ionicons name="search" size={18} color={COLORS.textSecondary} />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Search WhatsNow"
            placeholderTextColor={COLORS.textSecondary}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={16} color={COLORS.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          style={styles.iconAction}
          onPress={() => navigation.navigate('Activity')}
        >
          <Ionicons name="chatbox-ellipses-outline" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.iconAction}
          onPress={() => navigation.navigate('Activity')}
        >
          <Ionicons name="notifications-outline" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.giftBtn}
          onPress={() => navigation.navigate('Activity')}
        >
          <Ionicons name="gift-outline" size={18} color={COLORS.yellowText} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.yellow} />
        </View>
      ) : (
        <FlatList
          style={{ flex: 1 }}
          data={filteredStreams}
          keyExtractor={(item) => String(item.id)}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchStreams();
              }}
              tintColor={COLORS.yellow}
            />
          }
          ListHeaderComponent={
            <HorizontalScroll contentContainerStyle={styles.catStrip}>
              {CATEGORY_CARDS.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    style={[styles.catCard, active && styles.catCardActive]}
                    onPress={() => setSelectedCategory(cat.id)}
                  >
                    <Text style={styles.catTitle} numberOfLines={2}>
                      {cat.label}
                    </Text>
                    <View style={styles.catAvatarCircle}>
                      <Text style={styles.catEmoji}>{cat.emoji}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </HorizontalScroll>
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>No live shows match "{selectedCategory}"</Text>
              <Text style={styles.emptySub}>Pull down to refresh or pick another category.</Text>
            </View>
          }
          renderItem={renderStreamCard}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    gap: 10,
  },
  searchPill: {
    flex: 1,
    height: 42,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: '#19191B',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
  },
  iconAction: {
    padding: 4,
  },
  giftBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catStrip: {
    paddingHorizontal: SPACING.md,
    paddingTop: 4,
    paddingBottom: 14,
    gap: 10,
  },
  catCard: {
    width: 96,
    height: 104,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  catCardActive: {
    borderColor: '#FFFFFF',
    backgroundColor: '#1E1E22',
  },
  catTitle: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },
  catAvatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#2E2E33',
    alignItems: 'center',
    justifyContent: 'center',
  },
  catEmoji: {
    fontSize: 22,
  },
  listContent: {
    paddingBottom: 24,
  },
  gridRow: {
    paddingHorizontal: SPACING.md,
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  cardWrap: {
    width: '48.5%',
  },
  sellerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  sellerAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#35353C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellerInitial: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  sellerHandle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  coverBox: {
    width: '100%',
    aspectRatio: 0.76,
    borderRadius: RADIUS.md,
    padding: 8,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  coverTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  coverCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverEmoji: {
    fontSize: 54,
  },
  liveTag: {
    marginTop: 8,
    backgroundColor: 'rgba(255,229,0,0.92)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  liveTagText: {
    color: '#111111',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  coverFooterPill: {
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  coverFooterText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  streamTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    marginTop: 7,
    lineHeight: 17,
  },
  streamMeta: {
    color: COLORS.accentBlue,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 3,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  emptySub: {
    color: COLORS.textSecondary,
    fontSize: 13,
    marginTop: 6,
    textAlign: 'center',
  },
});
