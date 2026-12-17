import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { apiRequest } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SPACING } from '../../theme/whatnot';
import { Order, Product } from '../../types/models';

export function SellerHubScreen() {
  const { apiUrl, token } = useAuth();
  const [tab, setTab] = useState<'Products' | 'Orders'>('Products');
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('Electronics');
  const [emoji, setEmoji] = useState('🎧');
  const [stock, setStock] = useState('10');

  const loadData = useCallback(async () => {
    if (!token) return;
    try {
      const [prodRes, ordRes] = await Promise.all([
        apiRequest<{ products: Product[] }>(apiUrl, '/api/seller/products', { token }).catch(
          () => ({ products: [] })
        ),
        apiRequest<{ orders: Order[] }>(apiUrl, '/api/seller/orders', { token }).catch(() => ({
          orders: [],
        })),
      ]);
      setProducts(prodRes.products || []);
      setOrders(ordRes.orders || []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddProduct = async () => {
    if (!name.trim() || !Number(price)) {
      Alert.alert('Invalid product', 'Enter product name and valid price.');
      return;
    }
    try {
      await apiRequest(apiUrl, '/api/seller/products', {
        method: 'POST',
        token,
        body: {
          name: name.trim(),
          price: Number(price),
          category: category.trim() || 'Electronics',
          image: emoji.trim() || '📦',
          stock: Number(stock) || 10,
          description: 'Featured live show item',
        },
      });
      setModalOpen(false);
      setName('');
      setPrice('');
      loadData();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not create product');
    }
  };

  const markShipped = async (orderId: number) => {
    try {
      await apiRequest(apiUrl, `/api/seller/orders/${orderId}/shipping`, {
        method: 'PUT',
        token,
        body: {
          status: 'Shipped',
          carrier: 'ExpressCourier',
          tracking_number: `WN${orderId}8842`,
          note: 'Dispatched by seller via Android Studio',
        },
      });
      loadData();
    } catch (err: any) {
      Alert.alert('Update failed', err?.message || 'Could not update shipping');
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Seller Hub</Text>
        {tab === 'Products' && (
          <TouchableOpacity style={styles.addBtn} onPress={() => setModalOpen(true)}>
            <Ionicons name="add" size={18} color={COLORS.yellowText} />
            <Text style={styles.addBtnText}>Add Item</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.tabs}>
        {(['Products', 'Orders'] as const).map((t) => {
          const active = tab === t;
          return (
            <TouchableOpacity
              key={t}
              style={[styles.tabBtn, active && styles.tabBtnActive]}
              onPress={() => setTab(t)}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {t} ({t === 'Products' ? products.length : orders.length})
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.yellow} />
        </View>
      ) : tab === 'Products' ? (
        <FlatList
          data={products}
          keyExtractor={(item) => String(item.id)}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadData();
              }}
              tintColor={COLORS.yellow}
            />
          }
          contentContainerStyle={styles.listPad}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.emoji}>{item.image || '📦'}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{item.name}</Text>
                <Text style={styles.cardSub}>
                  {item.category} • Stock: {item.stock}
                </Text>
              </View>
              <Text style={styles.price}>${Number(item.price).toFixed(2)}</Text>
            </View>
          )}
        />
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listPad}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>
                  Order #{item.id} • {item.customer_name || 'Buyer'}
                </Text>
                <Text style={styles.cardSub}>
                  Status: {item.status} • ${Number(item.total_amount).toFixed(2)}
                </Text>
              </View>
              {item.status !== 'Shipped' && item.status !== 'Delivered' && (
                <TouchableOpacity style={styles.shipBtn} onPress={() => markShipped(item.id)}>
                  <Text style={styles.shipBtnText}>Mark Shipped</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        />
      )}

      <Modal visible={modalOpen} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>Add Catalog Product</Text>
              <TouchableOpacity onPress={() => setModalOpen(false)}>
                <Ionicons name="close" size={22} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Product Name"
              placeholderTextColor={COLORS.textMuted}
            />
            <TextInput
              style={styles.input}
              value={price}
              onChangeText={setPrice}
              keyboardType="numeric"
              placeholder="Price ($)"
              placeholderTextColor={COLORS.textMuted}
            />
            <TextInput
              style={styles.input}
              value={category}
              onChangeText={setCategory}
              placeholder="Category (e.g. Electronics)"
              placeholderTextColor={COLORS.textMuted}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={emoji}
                onChangeText={setEmoji}
                placeholder="Emoji"
                placeholderTextColor={COLORS.textMuted}
              />
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={stock}
                onChangeText={setStock}
                keyboardType="numeric"
                placeholder="Stock"
                placeholderTextColor={COLORS.textMuted}
              />
            </View>
            <TouchableOpacity style={styles.saveBtn} onPress={handleAddProduct}>
              <Text style={styles.saveBtnText}>Save Product</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 12,
  },
  title: { color: '#FFFFFF', fontSize: 23, fontWeight: '800' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.yellow,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
  },
  addBtnText: { color: COLORS.yellowText, fontWeight: '800', fontSize: 13 },
  tabs: { flexDirection: 'row', paddingHorizontal: SPACING.lg, gap: 10, marginBottom: 10 },
  tabBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surface,
  },
  tabBtnActive: { backgroundColor: '#FFFFFF' },
  tabText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  tabTextActive: { color: '#111111' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listPad: { padding: SPACING.lg, gap: 10 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  emoji: { fontSize: 30 },
  cardTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  cardSub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  price: { color: COLORS.yellow, fontSize: 15, fontWeight: '800' },
  shipBtn: {
    backgroundColor: COLORS.yellow,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  shipBtnText: { color: COLORS.yellowText, fontSize: 12, fontWeight: '800' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalCard: {
    width: '100%',
    maxWidth: 412,
    backgroundColor: '#1B1B1E',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 10,
  },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  input: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    color: '#FFFFFF',
    height: 46,
    paddingHorizontal: 12,
  },
  saveBtn: {
    backgroundColor: COLORS.yellow,
    height: 48,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  saveBtnText: { color: COLORS.yellowText, fontWeight: '800', fontSize: 15 },
});
