import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { HorizontalScroll } from '../../components/HorizontalScroll';
import { LiveBadge } from '../../components/LiveBadge';
import { ProductVisual } from '../../components/ProductVisual';
import { apiRequest } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SPACING } from '../../theme/whatnot';
import { LiveStream, Product } from '../../types/models';

const CATEGORY_CARDS = [
  { id: 'For You', label: 'For You', emoji: '👤' },
  { id: 'Electronics', label: 'Electronics', emoji: '🎧' },
  { id: 'Fashion', label: 'Fashion', emoji: '👟' },
  { id: 'Watches', label: 'Watches', emoji: '⌚' },
  { id: 'Sneakers & Shoes', label: 'Sneakers', emoji: '👟' },
  { id: 'Jewellery', label: 'Jewellery', emoji: '💍' },
  { id: 'Toys & Hobbies', label: 'Toys & Games', emoji: '🎮' },
];

const CARD_GRADIENTS: [string, string][] = [
  ['#4B113B', '#150D21'],
  ['#611240', '#1D0D26'],
  ['#391345', '#150D21'],
  ['#5A1230', '#1B0D1D'],
];

type FeedMode = 'all' | 'live' | 'products';

export function HomeScreen() {
  const { apiUrl, token } = useAuth();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const isFocused = useIsFocused();

  const [streams, setStreams] = useState<LiveStream[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('For You');
  const [feedMode, setFeedMode] = useState<FeedMode>('all');

  useEffect(() => {
    if (route.params?.initialCategory) {
      setSelectedCategory(route.params.initialCategory);
    }
    if (route.params?.initialFeed) {
      setFeedMode(route.params.initialFeed);
    }
  }, [route.params?.initialCategory, route.params?.initialFeed]);

  const fetchFeed = useCallback(async () => {
    try {
      const [streamsRes, productsRes] = await Promise.all([
        apiRequest<{ streams: LiveStream[] }>(apiUrl, '/api/streams', { token }).catch(() => ({
          streams: [],
        })),
        apiRequest<{ products: Product[] }>(apiUrl, '/api/products', { token }).catch(() => ({
          products: [],
        })),
      ]);
      setStreams(streamsRes.streams || []);
      setProducts(productsRes.products || []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    if (isFocused) {
      fetchFeed();
    }
  }, [fetchFeed, isFocused]);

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

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchesCategory =
        selectedCategory === 'For You' ||
        p.category?.toLowerCase().includes(selectedCategory.toLowerCase());
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.seller_name || '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [products, selectedCategory, search]);

  const showLive = feedMode === 'all' || feedMode === 'live';
  const showProducts = feedMode === 'all' || feedMode === 'products';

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
            placeholder="Search ShopOn"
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
          <Ionicons name="chatbox-ellipses-outline" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.iconAction}
          onPress={() => navigation.navigate('Activity')}
        >
          <Ionicons name="notifications-outline" size={22} color={COLORS.text} />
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
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchFeed();
              }}
              tintColor={COLORS.yellow}
            />
          }
        >
          {/* Category Strip matching Screenshot 2 */}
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

          {/* Feed Mode Pills: All | Live Shows | Shop Products */}
          <View style={styles.modeRow}>
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'live', label: `Live Shows (${filteredStreams.length})` },
                { id: 'products', label: `Buy Now (${filteredProducts.length})` },
              ] as const
            ).map((m) => {
              const active = feedMode === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  style={[styles.modePill, active && styles.modePillActive]}
                  onPress={() => setFeedMode(m.id)}
                >
                  <Text style={[styles.modeText, active && styles.modeTextActive]}>
                    {m.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Live Shows Section */}
          {showLive && filteredStreams.length > 0 && (
            <View>
              <Text style={styles.sectionHeading}>Live Shows</Text>
              <View style={styles.gridWrap}>
                {filteredStreams.map((item, index) => {
                  const gradient = CARD_GRADIENTS[index % CARD_GRADIENTS.length];
                  const startPrice =
                    item.auction?.current_bid ??
                    item.auction?.starting_price ??
                    item.featured_product?.price;

                  return (
                    <TouchableOpacity
                      key={item.id}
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
                          <ProductVisual
                            source={item.featured_product?.image || item.thumbnail || '🎥'}
                            emojiSize={52}
                          />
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
                })}
              </View>
            </View>
          )}

          {/* Posted Products Marketplace Section */}
          {showProducts && (
            <View style={{ marginTop: showLive && filteredStreams.length > 0 ? 8 : 0 }}>
              <Text style={styles.sectionHeading}>Shop Marketplace (Buy Now)</Text>
              {filteredProducts.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyTitle}>No products in "{selectedCategory}"</Text>
                  <Text style={styles.emptySub}>
                    Pull down to refresh or pick another category.
                  </Text>
                </View>
              ) : (
                <View style={styles.gridWrap}>
                  {filteredProducts.map((product) => {
                    const outOfStock = (product.stock || 0) <= 0;
                    return (
                      <TouchableOpacity
                        key={product.id}
                        style={styles.cardWrap}
                        activeOpacity={0.88}
                        onPress={() =>
                          navigation.navigate('ProductDetail', { productId: product.id })
                        }
                      >
                        <View style={styles.sellerRow}>
                          <View style={styles.sellerAvatar}>
                            <Text style={styles.sellerInitial}>
                              {(product.seller_name || 'S').charAt(0).toUpperCase()}
                            </Text>
                          </View>
                          <Text style={styles.sellerHandle} numberOfLines={1}>
                            {product.seller_name || 'shopon_seller'}
                          </Text>
                        </View>

                        <View style={styles.productBox}>
                          <View style={styles.productTopRow}>
                            <View style={styles.buyNowBadge}>
                              <Text style={styles.buyNowBadgeText}>
                                {outOfStock ? 'SOLD OUT' : 'BUY NOW'}
                              </Text>
                            </View>
                            <Text style={styles.pricePill}>
                              ${Number(product.price).toFixed(0)}
                            </Text>
                          </View>

                          <View style={styles.coverCenter}>
                            <ProductVisual
                              source={product.image}
                              emojiSize={52}
                              imageStyle={styles.productPhoto}
                            />
                          </View>

                          <Text style={styles.stockSub}>
                            {outOfStock ? 'Out of stock' : `${product.stock} available`}
                          </Text>
                        </View>

                        <Text style={styles.streamTitle} numberOfLines={2}>
                          {product.name}
                        </Text>
                        <Text style={styles.streamMeta} numberOfLines={1}>
                          {product.category} • ${Number(product.price).toFixed(2)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {feedMode === 'live' && filteredStreams.length === 0 && (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>No live shows match "{selectedCategory}"</Text>
              <Text style={styles.emptySub}>
                Switch to "Buy Now" to shop posted products anytime!
              </Text>
            </View>
          )}
        </ScrollView>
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
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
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
    paddingBottom: 10,
    gap: 10,
  },
  catCard: {
    width: 92,
    height: 100,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.5,
    borderColor: COLORS.border,
  },
  catCardActive: {
    borderColor: COLORS.pink,
    backgroundColor: COLORS.surfacePink,
  },
  catTitle: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },
  catAvatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catEmoji: {
    fontSize: 21,
  },
  modeRow: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.md,
    gap: 8,
    marginBottom: 12,
  },
  modePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
  },
  modePillActive: {
    backgroundColor: COLORS.yellow,
  },
  modeText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  modeTextActive: {
    color: COLORS.yellowText,
    fontWeight: '800',
  },
  sectionHeading: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
    paddingHorizontal: SPACING.md,
    marginBottom: 10,
  },
  listContent: {
    paddingBottom: 24,
  },
  gridWrap: {
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  cardWrap: {
    width: '48.5%',
    marginBottom: 18,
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
    backgroundColor: COLORS.pink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellerInitial: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  sellerHandle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  coverBox: {
    width: '100%',
    aspectRatio: 0.78,
    borderRadius: RADIUS.md,
    padding: 8,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  productBox: {
    width: '100%',
    aspectRatio: 0.85,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  productTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  buyNowBadge: {
    backgroundColor: COLORS.yellow,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  buyNowBadgeText: {
    color: COLORS.yellowText,
    fontSize: 9,
    fontWeight: '900',
  },
  pricePill: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '900',
  },
  productPhoto: {
    width: 96,
    height: 96,
    borderRadius: 12,
  },
  stockSub: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
  coverTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  coverCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveTag: {
    marginTop: 8,
    backgroundColor: COLORS.pink,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  liveTagText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  coverFooterPill: {
    backgroundColor: 'rgba(21,13,33,0.72)',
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
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '800',
    marginTop: 7,
    lineHeight: 17,
  },
  streamMeta: {
    color: COLORS.pink,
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
    paddingVertical: 36,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    color: COLORS.text,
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
