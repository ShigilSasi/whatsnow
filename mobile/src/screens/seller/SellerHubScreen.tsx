import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { HorizontalScroll } from '../../components/HorizontalScroll';
import { ProductVisual } from '../../components/ProductVisual';
import { apiRequest } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SELLER_CATEGORIES, SPACING } from '../../theme/whatnot';
import { Auction, Order, Product, SellerPayoutSummary, TransactionRecord } from '../../types/models';
import { showNotice } from '../../utils/notify';

const QUICK_EMOJIS = ['🎧', '⌚', '👟', '📱', '🧥', '💍', '🎮', '🃏', '💄', '📦'];

export function SellerHubScreen() {
  const { apiUrl, token } = useAuth();
  const isFocused = useIsFocused();
  const [tab, setTab] = useState<'Products' | 'Orders' | 'Payouts'>('Products');
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [myAuctions, setMyAuctions] = useState<Auction[]>([]);
  const [txns, setTxns] = useState<TransactionRecord[]>([]);
  const [busyAuctionProductId, setBusyAuctionProductId] = useState<number | null>(null);
  const [payoutSummary, setPayoutSummary] = useState<SellerPayoutSummary>({
    total_earned: 0,
    pending_cod_balance: 0,
    total_fees_paid: 0,
    total_withdrawn: 0,
    available_balance: 0,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawDest, setWithdrawDest] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('Electronics');
  const [description, setDescription] = useState('');
  const [image, setImage] = useState('🎧');
  const [stock, setStock] = useState('10');

  const loadData = useCallback(async () => {
    if (!token) return;
    try {
      const [prodRes, ordRes, aucRes, txnRes] = await Promise.all([
        apiRequest<{ products: Product[] }>(apiUrl, '/api/seller/products', { token }).catch(
          () => ({ products: [] })
        ),
        apiRequest<{ orders: Order[] }>(apiUrl, '/api/seller/orders', { token }).catch(() => ({
          orders: [],
        })),
        apiRequest<{ auctions: Auction[] }>(apiUrl, '/api/auctions/my-auctions', { token }).catch(
          () => ({ auctions: [] })
        ),
        apiRequest<{ summary: SellerPayoutSummary; transactions: TransactionRecord[] }>(
          apiUrl,
          '/api/transactions/my',
          { token }
        ).catch(() => ({ summary: null, transactions: [] })),
      ]);
      setProducts(prodRes.products || []);
      setOrders(ordRes.orders || []);
      setMyAuctions(aucRes.auctions || []);
      setTxns(txnRes.transactions || []);
      if (txnRes.summary) {
        setPayoutSummary(txnRes.summary);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    if (isFocused) {
      loadData();
    }
  }, [isFocused, loadData]);

  const openAddModal = () => {
    setEditingProduct(null);
    setName('');
    setPrice('');
    setCategory('Electronics');
    setDescription('');
    setImage('🎧');
    setStock('10');
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setName(product.name);
    setPrice(String(product.price));
    setCategory(product.category || 'Electronics');
    setDescription(product.description || '');
    setImage(product.image || '📦');
    setStock(String(product.stock));
    setModalOpen(true);
  };

  const handleSaveProduct = async () => {
    const parsedPrice = Number(price);
    const parsedStock = Number(stock);
    if (!name.trim() || !parsedPrice || parsedPrice <= 0) {
      showNotice('Invalid product', 'Enter a product name and a price greater than 0.');
      return;
    }
    if (Number.isNaN(parsedStock) || parsedStock < 0) {
      showNotice('Invalid stock', 'Stock must be 0 or more.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        price: parsedPrice,
        category: category.trim() || 'Electronics',
        description: description.trim() || 'Available for direct Buy Now purchase',
        image: image.trim() || '📦',
        stock: parsedStock,
      };

      if (editingProduct) {
        await apiRequest(apiUrl, `/api/seller/products/${editingProduct.id}`, {
          method: 'PUT',
          token,
          body: payload,
        });
      } else {
        await apiRequest(apiUrl, '/api/seller/products', {
          method: 'POST',
          token,
          body: payload,
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      showNotice('Error', err?.message || 'Could not save product');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = (product: Product) => {
    const runDelete = async () => {
      try {
        await apiRequest(apiUrl, `/api/seller/products/${product.id}`, {
          method: 'DELETE',
          token,
        });
        loadData();
      } catch (err: any) {
        Alert.alert('Cannot delete', err?.message || 'Product delete failed');
      }
    };

    if (Platform.OS === 'web') {
      runDelete();
      return;
    }

    Alert.alert('Delete Product', `Remove "${product.name}" from marketplace?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: runDelete },
    ]);
  };

  const handlePickAndUploadImage = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission needed', 'Allow photo library access to upload product images.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.72,
        base64: true,
      });

      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];
      setUploadingImage(true);

      let dataBase64 = asset.base64 || '';
      if (!dataBase64 && asset.uri?.startsWith('data:')) {
        dataBase64 = asset.uri;
      } else if (!dataBase64 && asset.uri) {
        const blob = await fetch(asset.uri).then((r) => r.blob());
        dataBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read selected image'));
          reader.readAsDataURL(blob);
        });
      }

      if (!dataBase64) {
        throw new Error('Could not read image data');
      }

      const uploaded = await apiRequest<{ image_url: string }>(
        apiUrl,
        '/api/seller/upload-image',
        {
          method: 'POST',
          token,
          body: {
            filename: asset.fileName || 'product.jpg',
            content_type: asset.mimeType || 'image/jpeg',
            data_base64: dataBase64,
          },
        }
      );
      setImage(uploaded.image_url);
    } catch (err: any) {
      Alert.alert('Image upload failed', err?.message || 'Could not upload photo');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleLaunchAuction = async (product: Product) => {
    setBusyAuctionProductId(product.id);
    try {
      const startsAt = new Date(Date.now() - 2000).toISOString();
      const endsAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      await apiRequest(apiUrl, '/api/auctions', {
        method: 'POST',
        token,
        body: {
          product_id: product.id,
          starting_price: Math.max(1, Math.round(product.price * 0.5)),
          starts_at: startsAt,
          ends_at: endsAt,
        },
      });
      await loadData();
      showNotice('Auction Posted!', `"${product.name}" is now open for 15-minute bidding.`);
    } catch (err: any) {
      showNotice('Auction Error', err?.message || 'Could not create auction');
    } finally {
      setBusyAuctionProductId(null);
    }
  };

  const handleEndProductAuction = async (product: Product, auction: Auction) => {
    setBusyAuctionProductId(product.id);
    try {
      const res = await apiRequest<{ winner_name?: string | null; final_price?: number }>(
        apiUrl,
        `/api/auctions/${auction.id}/end`,
        { method: 'POST', token }
      );
      await loadData();
      showNotice(
        'Auction Closed',
        res.winner_name
          ? `Won by ${res.winner_name} at $${Number(res.final_price || 0).toFixed(2)}`
          : `Closed "${product.name}" auction with no bids.`
      );
    } catch (err: any) {
      showNotice('Could not end auction', err?.message || 'Try again');
    } finally {
      setBusyAuctionProductId(null);
    }
  };

  const updateOrderStatus = async (orderId: number, status: 'Shipped' | 'Delivered') => {
    try {
      await apiRequest(apiUrl, `/api/seller/orders/${orderId}/shipping`, {
        method: 'PUT',
        token,
        body: {
          status,
          carrier: 'ExpressCourier',
          tracking_number: `WN${orderId}8842`,
          note: `Order marked ${status} by seller`,
        },
      });
      loadData();
    } catch (err: any) {
      Alert.alert('Update failed', err?.message || 'Could not update shipping');
    }
  };

  const handleWithdraw = async () => {
    const amt = Number(withdrawAmount);
    if (!amt || amt <= 0) {
      Alert.alert('Invalid amount', 'Enter a withdrawal amount greater than 0.');
      return;
    }
    setWithdrawing(true);
    try {
      const res = await apiRequest<{ message: string }>(apiUrl, '/api/seller/withdraw', {
        method: 'POST',
        token,
        body: {
          amount: amt,
          method: 'UPI / Bank',
          destination: withdrawDest.trim() || 'Default Bank Account',
        },
      });
      setWithdrawOpen(false);
      setWithdrawAmount('');
      await loadData();
      showNotice('Withdrawal Initiated', res.message);
    } catch (err: any) {
      showNotice('Withdrawal failed', err?.message || 'Could not withdraw funds');
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Seller Catalog</Text>
          <Text style={styles.subtitle}>Post products, fulfill orders & withdraw earnings</Text>
        </View>
        {tab === 'Products' && (
          <TouchableOpacity style={styles.addBtn} onPress={openAddModal}>
            <Ionicons name="add" size={18} color={COLORS.yellowText} />
            <Text style={styles.addBtnText}>Post Product</Text>
          </TouchableOpacity>
        )}
        {tab === 'Payouts' && (
          <TouchableOpacity
            style={[styles.addBtn, payoutSummary.available_balance <= 0 && { opacity: 0.5 }]}
            disabled={payoutSummary.available_balance <= 0}
            onPress={() => {
              setWithdrawAmount(String(payoutSummary.available_balance));
              setWithdrawOpen(true);
            }}
          >
            <Ionicons name="wallet-outline" size={16} color={COLORS.yellowText} />
            <Text style={styles.addBtnText}>Withdraw</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.tabs}>
        {(['Products', 'Orders', 'Payouts'] as const).map((t) => {
          const active = tab === t;
          const label =
            t === 'Products'
              ? `Products (${products.length})`
              : t === 'Orders'
                ? `Orders (${orders.length})`
                : `Payouts ($${payoutSummary.available_balance.toFixed(0)})`;
          return (
            <TouchableOpacity
              key={t}
              style={[styles.tabBtn, active && styles.tabBtnActive]}
              onPress={() => setTab(t)}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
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
          style={{ flex: 1 }}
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
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="pricetag-outline" size={40} color={COLORS.yellow} />
              <Text style={styles.emptyTitle}>No posted products yet</Text>
              <Text style={styles.emptySub}>
                Tap "Post Product" to list items directly for Buyers to purchase anytime.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const activeAuction = myAuctions.find(
              (a) => a.product_id === item.id && a.status === 'Active'
            );
            const isBusy = busyAuctionProductId === item.id;
            return (
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.thumbBox}>
                    <ProductVisual source={item.image} emojiSize={28} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{item.name}</Text>
                    <Text style={styles.cardSub}>
                      {item.category} • Stock: {item.stock}
                    </Text>
                    {item.description ? (
                      <Text style={styles.cardDesc} numberOfLines={2}>
                        {item.description}
                      </Text>
                    ) : null}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.price}>${Number(item.price).toFixed(2)}</Text>
                    <Text style={[styles.liveTag, activeAuction && { color: COLORS.yellow }]}>
                      {activeAuction
                        ? `AUCTION $${Number(activeAuction.current_bid).toFixed(0)}`
                        : 'FOR SALE'}
                    </Text>
                  </View>
                </View>

                <View style={styles.cardActions}>
                  <TouchableOpacity style={styles.actionPill} onPress={() => openEditModal(item)}>
                    <Ionicons name="create-outline" size={14} color={COLORS.text} />
                    <Text style={styles.actionText}>Edit</Text>
                  </TouchableOpacity>
                  {activeAuction ? (
                    <TouchableOpacity
                      style={[styles.actionPill, { backgroundColor: '#FCEBED', borderColor: '#FAD4D8' }]}
                      disabled={isBusy}
                      onPress={() => handleEndProductAuction(item, activeAuction)}
                    >
                      <Ionicons name="stop-circle-outline" size={14} color={COLORS.liveRed} />
                      <Text style={[styles.actionText, { color: COLORS.liveRed }]}>
                        {isBusy ? 'Closing...' : 'End Auction'}
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={styles.actionPill}
                      disabled={isBusy}
                      onPress={() => handleLaunchAuction(item)}
                    >
                      <Ionicons name="hammer-outline" size={14} color={COLORS.pink} />
                      <Text style={[styles.actionText, { color: COLORS.pink }]}>
                        {isBusy ? 'Starting...' : 'Start Auction'}
                      </Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={[styles.actionPill, styles.deletePill]}
                    onPress={() => handleDeleteProduct(item)}
                  >
                    <Ionicons name="trash-outline" size={14} color={COLORS.liveRed} />
                    <Text style={[styles.actionText, { color: COLORS.liveRed }]}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
        />
      ) : tab === 'Orders' ? (
        <FlatList
          style={{ flex: 1 }}
          data={orders}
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
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>No orders yet</Text>
              <Text style={styles.emptySub}>
                Orders from direct Buy Now purchases and live auctions appear here.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>
                    Order #{item.id} • {item.customer_name || 'Buyer'}
                  </Text>
                  <Text style={styles.cardSub}>
                    {item.status} • ${Number(item.total_amount).toFixed(2)}
                    {item.payment_method ? ` • ${item.payment_method} (${item.payment_status || 'Paid'})` : ''}
                  </Text>
                  {item.transaction_ref ? (
                    <Text style={[styles.cardDesc, { color: COLORS.accentBlue }]}>
                      Ref: {item.transaction_ref}
                    </Text>
                  ) : null}
                  {item.city ? (
                    <Text style={styles.cardDesc}>
                      Ship to: {item.address}, {item.city} {item.pincode}
                    </Text>
                  ) : null}
                </View>
                {item.status !== 'Shipped' && item.status !== 'Delivered' ? (
                  <TouchableOpacity
                    style={styles.shipBtn}
                    onPress={() => updateOrderStatus(item.id, 'Shipped')}
                  >
                    <Text style={styles.shipBtnText}>Mark Shipped</Text>
                  </TouchableOpacity>
                ) : item.status === 'Shipped' ? (
                  <TouchableOpacity
                    style={[styles.shipBtn, { backgroundColor: COLORS.green }]}
                    onPress={() => updateOrderStatus(item.id, 'Delivered')}
                  >
                    <Text style={styles.shipBtnText}>Mark Delivered</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          )}
        />
      ) : (
        <FlatList
          style={{ flex: 1 }}
          data={txns}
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
          ListHeaderComponent={
            <View style={styles.payoutGrid}>
              <View style={styles.payoutCard}>
                <Text style={styles.payoutLabel}>Available Balance</Text>
                <Text style={[styles.payoutVal, { color: COLORS.green }]}>
                  ${payoutSummary.available_balance.toFixed(2)}
                </Text>
              </View>
              <View style={styles.payoutCard}>
                <Text style={styles.payoutLabel}>Pending COD</Text>
                <Text style={[styles.payoutVal, { color: COLORS.yellow }]}>
                  ${payoutSummary.pending_cod_balance.toFixed(2)}
                </Text>
              </View>
              <View style={styles.payoutCard}>
                <Text style={styles.payoutLabel}>Total Earned (Net)</Text>
                <Text style={styles.payoutVal}>${payoutSummary.total_earned.toFixed(2)}</Text>
              </View>
              <View style={styles.payoutCard}>
                <Text style={styles.payoutLabel}>Withdrawn</Text>
                <Text style={styles.payoutVal}>${payoutSummary.total_withdrawn.toFixed(2)}</Text>
              </View>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>No transactions yet</Text>
              <Text style={styles.emptySub}>
                Earnings from Buy Now & live auction sales appear here with automatic 5% fee breakdown.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const isWithdrawal = item.txn_type === 'seller_withdrawal';
            return (
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>
                      {isWithdrawal ? 'Payout Withdrawal' : `Sale (${item.payment_method})`} • {item.txn_ref}
                    </Text>
                    <Text style={styles.cardSub}>
                      {item.payment_status}
                      {!isWithdrawal && item.buyer_name ? ` • Buyer: ${item.buyer_name}` : ''}
                    </Text>
                    {!isWithdrawal ? (
                      <Text style={styles.cardDesc}>
                        Gross ${Number(item.gross_amount).toFixed(2)} − Fee ${Number(item.platform_fee).toFixed(2)}
                      </Text>
                    ) : (
                      <Text style={styles.cardDesc}>{item.notes}</Text>
                    )}
                  </View>
                  <Text
                    style={[
                      styles.price,
                      { color: isWithdrawal ? COLORS.liveRed : COLORS.green },
                    ]}
                  >
                    {isWithdrawal ? '-' : '+'}${Number(item.seller_net_amount).toFixed(2)}
                  </Text>
                </View>
              </View>
            );
          }}
        />
      )}

      <Modal visible={modalOpen} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>
                {editingProduct ? 'Edit Product' : 'Post Product for Sale'}
              </Text>
              <TouchableOpacity onPress={() => setModalOpen(false)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              <Text style={styles.label}>Product Title</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="e.g. Nike Dunk Low Panda"
                placeholderTextColor={COLORS.textMuted}
              />

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Price ($)</Text>
                  <TextInput
                    style={styles.input}
                    value={price}
                    onChangeText={setPrice}
                    keyboardType="numeric"
                    placeholder="99"
                    placeholderTextColor={COLORS.textMuted}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Stock</Text>
                  <TextInput
                    style={styles.input}
                    value={stock}
                    onChangeText={setStock}
                    keyboardType="numeric"
                    placeholder="10"
                    placeholderTextColor={COLORS.textMuted}
                  />
                </View>
              </View>

              <Text style={styles.label}>Category</Text>
              <HorizontalScroll contentContainerStyle={{ gap: 6 }}>
                {SELLER_CATEGORIES.map((c) => {
                  const active = category === c.id;
                  return (
                    <TouchableOpacity
                      key={c.id}
                      style={[styles.catChip, active && styles.catChipActive]}
                      onPress={() => setCategory(c.id)}
                    >
                      <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                        {c.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </HorizontalScroll>

              <Text style={styles.label}>Product Description</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={description}
                onChangeText={setDescription}
                multiline
                placeholder="Condition, size, shipping notes..."
                placeholderTextColor={COLORS.textMuted}
              />

              <Text style={styles.label}>Product Photo</Text>
              <View style={styles.uploadRow}>
                <View style={styles.previewBox}>
                  <ProductVisual
                    source={image}
                    emojiSize={34}
                    imageStyle={{ width: 64, height: 64, borderRadius: 12 }}
                  />
                </View>
                <TouchableOpacity
                  style={styles.uploadBtn}
                  onPress={handlePickAndUploadImage}
                  disabled={uploadingImage}
                >
                  {uploadingImage ? (
                    <ActivityIndicator color={COLORS.yellowText} size="small" />
                  ) : (
                    <>
                      <Ionicons name="cloud-upload-outline" size={18} color={COLORS.yellowText} />
                      <Text style={styles.uploadBtnText}>Upload from Device</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>Or pick an icon / paste URL</Text>
              <HorizontalScroll contentContainerStyle={{ gap: 6 }}>
                {QUICK_EMOJIS.map((em) => (
                  <TouchableOpacity
                    key={em}
                    style={[styles.emojiChip, image === em && styles.emojiChipActive]}
                    onPress={() => setImage(em)}
                  >
                    <Text style={{ fontSize: 18 }}>{em}</Text>
                  </TouchableOpacity>
                ))}
              </HorizontalScroll>
              <TextInput
                style={styles.input}
                value={image}
                onChangeText={setImage}
                autoCapitalize="none"
                placeholder="Uploaded path, Emoji, or https://image-url.jpg"
                placeholderTextColor={COLORS.textMuted}
              />

              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleSaveProduct}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color={COLORS.yellowText} />
                ) : (
                  <Text style={styles.saveBtnText}>
                    {editingProduct ? 'Save Changes' : 'Publish Product'}
                  </Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={withdrawOpen} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>Withdraw Seller Earnings</Text>
              <TouchableOpacity onPress={() => setWithdrawOpen(false)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <Text style={styles.cardSub}>
              Available to withdraw: ${payoutSummary.available_balance.toFixed(2)}
            </Text>
            <Text style={styles.label}>Amount ($)</Text>
            <TextInput
              style={styles.input}
              value={withdrawAmount}
              onChangeText={setWithdrawAmount}
              keyboardType="numeric"
              placeholder="Amount"
              placeholderTextColor={COLORS.textMuted}
            />
            <Text style={styles.label}>UPI ID / Bank Account</Text>
            <TextInput
              style={styles.input}
              value={withdrawDest}
              onChangeText={setWithdrawDest}
              placeholder="e.g. seller@okaxis or HDFC ****1234"
              placeholderTextColor={COLORS.textMuted}
            />
            <TouchableOpacity
              style={styles.saveBtn}
              onPress={handleWithdraw}
              disabled={withdrawing}
            >
              {withdrawing ? (
                <ActivityIndicator color={COLORS.yellowText} />
              ) : (
                <Text style={styles.saveBtnText}>Confirm Withdrawal</Text>
              )}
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
  title: { color: COLORS.text, fontSize: 22, fontWeight: '800' },
  subtitle: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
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
  tabs: { flexDirection: 'row', paddingHorizontal: SPACING.lg, gap: 10, marginBottom: 8 },
  tabBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.surface,
  },
  tabBtnActive: { backgroundColor: COLORS.pink },
  tabText: { color: COLORS.text, fontWeight: '700', fontSize: 13 },
  tabTextActive: { color: '#FFFFFF' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  listPad: { padding: SPACING.lg, gap: 12, paddingBottom: 28 },
  emptyBox: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24, gap: 8 },
  emptyTitle: { color: COLORS.text, fontSize: 17, fontWeight: '800' },
  emptySub: { color: COLORS.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 18 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumbBox: {
    width: 52,
    height: 52,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cardTitle: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  cardSub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  cardDesc: { color: COLORS.textMuted, fontSize: 11, marginTop: 3 },
  price: { color: COLORS.pink, fontSize: 15, fontWeight: '900' },
  liveTag: {
    color: COLORS.green,
    fontSize: 9,
    fontWeight: '900',
    marginTop: 3,
    letterSpacing: 0.6,
  },
  cardActions: { flexDirection: 'row', gap: 8 },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  deletePill: { backgroundColor: '#FCEBED', borderColor: '#FAD4D8' },
  actionText: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
  shipBtn: {
    backgroundColor: COLORS.yellow,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  shipBtnText: { color: COLORS.yellowText, fontSize: 12, fontWeight: '800' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(21,13,33,0.55)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalCard: {
    width: '100%',
    maxWidth: 412,
    maxHeight: '88%',
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 10,
  },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { color: COLORS.text, fontSize: 18, fontWeight: '800' },
  label: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700', marginTop: 4 },
  input: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.text,
    height: 44,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  textArea: { height: 74, paddingTop: 10, textAlignVertical: 'top' },
  catChip: {
    backgroundColor: COLORS.surface,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  catChipActive: { backgroundColor: COLORS.pink },
  catChipText: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
  catChipTextActive: { color: '#FFFFFF' },
  emojiChip: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  emojiChipActive: { borderColor: COLORS.yellow, backgroundColor: COLORS.oliveCard },
  uploadRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  previewBox: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  uploadBtn: {
    flex: 1,
    height: 46,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.yellow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  uploadBtnText: { color: COLORS.yellowText, fontWeight: '800', fontSize: 14 },
  saveBtn: {
    backgroundColor: COLORS.yellow,
    height: 48,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    marginBottom: 8,
  },
  saveBtnText: { color: COLORS.yellowText, fontWeight: '800', fontSize: 15 },
  payoutGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  payoutCard: {
    width: '48.5%',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  payoutLabel: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '700' },
  payoutVal: { color: COLORS.text, fontSize: 19, fontWeight: '900', marginTop: 4 },
});
