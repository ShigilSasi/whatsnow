import React, { useMemo, useState } from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { HorizontalScroll } from '../../components/HorizontalScroll';
import { COLORS, RADIUS, SELLER_CATEGORIES, SPACING, TRENDING_TODAY } from '../../theme/whatnot';

const CATEGORY_GRID_ITEMS = [
  { id: 'Electronics', label: 'Electronics', emoji: '🎧', viewers: '8.4K Viewers' },
  { id: 'Watches', label: 'Watches', emoji: '⌚', viewers: '2.7K Viewers' },
  { id: 'Jewellery', label: 'Jewellery', emoji: '💍', viewers: '13.7K Viewers' },
  { id: "Men's Fashion", label: "Men's Fashion", emoji: '🧥', viewers: '9.3K Viewers' },
  { id: 'Vintage', label: 'Vintage', emoji: '👕', viewers: '2.6K Viewers' },
  { id: 'Sneakers & Shoes', label: 'Sneakers & Shoes', emoji: '👟', viewers: '5.9K Viewers' },
  { id: 'Home & Garden', label: 'Home & Garden', emoji: '🪴', viewers: '3.1K Viewers' },
  { id: 'Food & Drink', label: 'Food & Drink', emoji: '🍬', viewers: '1.8K Viewers' },
  { id: 'Toys & Hobbies', label: 'Toys & Hobbies', emoji: '🧸', viewers: '4.4K Viewers' },
  ...SELLER_CATEGORIES.filter(
    (c) => !['Electronics', 'Watches', 'Jewellery', "Men's Fashion", 'Sneakers & Shoes', 'Toys & Hobbies'].includes(c.id)
  ).map((c) => ({
    id: c.id,
    label: c.label,
    emoji: c.id === 'Video Games' ? '🎮' : c.id === 'Beauty' ? '💄' : c.id === 'Coins & Money' ? '🪙' : '🃏',
    viewers: `${c.viewers} Viewers`,
  })),
];

export function CategoriesScreen() {
  const navigation = useNavigation<any>();
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<'Recommended' | 'Popular' | 'A-Z'>('Recommended');

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = CATEGORY_GRID_ITEMS.filter((c) => !q || c.label.toLowerCase().includes(q));
    if (filterTab === 'A-Z') {
      list = [...list].sort((a, b) => a.label.localeCompare(b.label));
    } else if (filterTab === 'Popular') {
      list = [...list].sort((a, b) => parseFloat(b.viewers) - parseFloat(a.viewers));
    }
    return list;
  }, [search, filterTab]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Top Search & Gift Bar matching Screenshot 3 */}
      <View style={styles.topBar}>
        <View style={styles.searchPill}>
          <Ionicons name="search" size={18} color={COLORS.textSecondary} />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Search"
            placeholderTextColor={COLORS.textSecondary}
          />
        </View>
        <TouchableOpacity
          style={styles.giftBtn}
          onPress={() => navigation.navigate('Activity')}
        >
          <Ionicons name="gift-outline" size={18} color={COLORS.yellowText} />
        </TouchableOpacity>
      </View>

      <FlatList
        style={{ flex: 1 }}
        data={items}
        keyExtractor={(item) => item.id}
        numColumns={3}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Trending Today</Text>
              <TouchableOpacity onPress={() => navigation.navigate('Home')}>
                <Text style={styles.showAll}>Show All ›</Text>
              </TouchableOpacity>
            </View>

            <HorizontalScroll contentContainerStyle={styles.trendingStrip}>
              {TRENDING_TODAY.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  style={styles.trendingPill}
                  onPress={() =>
                    navigation.navigate('Home', {
                      initialCategory: t.category,
                      initialFeed: 'all',
                    })
                  }
                >
                  <View style={styles.trendingIconBox}>
                    <Text style={{ fontSize: 22 }}>{t.emoji}</Text>
                  </View>
                  <View>
                    <Text style={styles.trendingTitle}>{t.title}</Text>
                    <View style={styles.viewerRow}>
                      <View style={styles.redDot}>
                        <Ionicons name="stats-chart" size={8} color="#FFFFFF" />
                      </View>
                      <Text style={styles.viewerText}>{t.viewers}</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              ))}
            </HorizontalScroll>

            <Text style={[styles.sectionTitle, { paddingHorizontal: SPACING.md, marginTop: 8 }]}>
              Categories
            </Text>

            <View style={styles.filterRow}>
              {(['Recommended', 'Popular', 'A-Z'] as const).map((tab) => {
                const active = filterTab === tab;
                return (
                  <TouchableOpacity
                    key={tab}
                    style={[styles.filterPill, active && styles.filterPillActive]}
                    onPress={() => setFilterTab(tab)}
                  >
                    <Text style={[styles.filterText, active && styles.filterTextActive]}>
                      {tab}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.catTile}
            activeOpacity={0.85}
            onPress={() =>
              navigation.navigate('Home', {
                initialCategory: item.id,
                initialFeed: 'all',
              })
            }
          >
            <Text style={styles.catLabel} numberOfLines={2}>
              {item.label}
            </Text>
            <Text style={styles.catEmoji}>{item.emoji}</Text>
            <View style={styles.viewerRow}>
              <View style={styles.redDot}>
                <Ionicons name="stats-chart" size={8} color="#FFFFFF" />
              </View>
              <Text style={styles.tileViewers}>{item.viewers}</Text>
            </View>
          </TouchableOpacity>
        )}
      />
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
  giftBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    marginTop: 4,
    marginBottom: 10,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
  },
  showAll: {
    color: COLORS.pink,
    fontSize: 13,
    fontWeight: '700',
  },
  trendingStrip: {
    paddingHorizontal: SPACING.md,
    gap: 10,
    paddingBottom: 14,
  },
  trendingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 10,
    minWidth: 155,
  },
  trendingIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trendingTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  viewerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  redDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: COLORS.pink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerText: {
    color: COLORS.textSecondary,
    fontSize: 11,
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: SPACING.md,
    gap: 8,
    marginTop: 12,
    marginBottom: 14,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surface,
  },
  filterPillActive: {
    backgroundColor: COLORS.pink,
  },
  filterText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    paddingBottom: 24,
  },
  gridRow: {
    paddingHorizontal: SPACING.md,
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  catTile: {
    width: '31.5%',
    aspectRatio: 0.78,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: 10,
    justifyContent: 'space-between',
  },
  catLabel: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 15,
  },
  catEmoji: {
    fontSize: 42,
    textAlign: 'center',
  },
  tileViewers: {
    color: COLORS.textSecondary,
    fontSize: 10,
  },
});
