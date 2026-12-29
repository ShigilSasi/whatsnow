import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { PaymentSelector } from '../../components/PaymentSelector';
import { ProductVisual } from '../../components/ProductVisual';
import { SwipeToBid } from '../../components/SwipeToBid';
import { apiRequest } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SPACING } from '../../theme/whatnot';
import { Auction, PaymentMethod, Product } from '../../types/models';
import { showNotice } from '../../utils/notify';

export function ProductDetailScreen() {
  const { apiUrl, token, user } = useAuth();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const productId: number = route.params?.productId;

  const [product, setProduct] = useState<Product | null>(null);
  const [activeAuction, setActiveAuction] = useState<Auction | null>(null);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [phone, setPhone] = useState('9876543210');
  const [address, setAddress] = useState('221B Baker Street');
  const [city, setCity] = useState('Bengaluru');
  const [pincode, setPincode] = useState('560001');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [paymentDetails, setPaymentDetails] = useState('');

  const loadProduct = useCallback(async () => {
    try {
      const [prod, auctionsRes] = await Promise.all([
        apiRequest<Product>(apiUrl, `/api/products/${productId}`, { token }),
        apiRequest<{ auctions: Auction[] }>(apiUrl, '/api/auctions?status=Active', { token }).catch(
          () => ({ auctions: [] })
        ),
      ]);
      setProduct(prod);
      const matched = (auctionsRes.auctions || []).find((a) => a.product_id === productId) || null;
      setActiveAuction(matched);
    } catch (err: any) {
      Alert.alert('Product unavailable', err?.message || 'Could not load product.');
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  }, [apiUrl, navigation, productId, token]);

  useEffect(() => {
    loadProduct();
  }, [loadProduct]);

  const isBuyer = user?.role === 'buyer';

  const handlePlaceOrder = async () => {
    if (!product || !isBuyer) return;
    if (!phone.trim() || !address.trim() || !city.trim() || !pincode.trim()) {
      showNotice('Missing shipping details', 'Please fill in all delivery fields.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        order_id: number;
        transaction_ref: string;
        payment_method: string;
        payment_status: string;
      }>(apiUrl, '/api/orders', {
        method: 'POST',
        token,
        body: {
          phone: phone.trim(),
          address: address.trim(),
          city: city.trim(),
          pincode: pincode.trim(),
          payment_method: paymentMethod,
          payment_details: paymentDetails.trim(),
          items: [{ product_id: product.id, quantity: qty }],
        },
      });
      setCheckoutOpen(false);
      await loadProduct();
      showNotice(
        'Purchase Confirmed!',
        `Order #${res.order_id} (${res.payment_method} • ${res.payment_status})\nRef: ${res.transaction_ref}`
      );
    } catch (err: any) {
      showNotice('Checkout failed', err?.message || 'Could not place order');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBid = async () => {
    if (!activeAuction || !isBuyer) return;
    const nextAmount = Math.ceil(Number(activeAuction.current_bid || activeAuction.starting_price) + 100);
    try {
      const res = await apiRequest<{ current_bid: number }>(
        apiUrl,
        `/api/auctions/${activeAuction.id}/bid`,
        {
          method: 'POST',
          token,
          body: { amount: nextAmount },
        }
      );
      setActiveAuction((prev) => (prev ? { ...prev, current_bid: Number(res.current_bid) } : prev));
      showNotice('Bid Placed!', `You are the top bidder at $${Number(res.current_bid).toFixed(2)}`);
    } catch (err: any) {
      showNotice('Bid rejected', err?.message || 'Could not place bid');
    }
  };

  if (loading || !product) {
    return (
      <SafeAreaView style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={COLORS.yellow} />
      </SafeAreaView>
    );
  }

  const outOfStock = (product.stock || 0) <= 0;
  const total = Number(product.price) * qty;
  const nextBid = Math.ceil(Number(activeAuction?.current_bid || activeAuction?.starting_price || 0) + 100);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.circleBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Product Details</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent}>
        <View style={styles.heroCard}>
          <ProductVisual
            source={product.image}
            emojiSize={84}
            imageStyle={styles.heroImage}
          />
          <View style={styles.catBadge}>
            <Text style={styles.catBadgeText}>{product.category}</Text>
          </View>
        </View>

        <View style={styles.infoBlock}>
          <View style={styles.sellerRow}>
            <View style={styles.sellerAvatar}>
              <Text style={styles.sellerInitial}>
                {(product.seller_name || 'S').charAt(0).toUpperCase()}
              </Text>
            </View>
            <Text style={styles.sellerName}>@{product.seller_name || 'verified_seller'}</Text>
            <View style={[styles.stockBadge, outOfStock && styles.outBadge]}>
              <Text style={[styles.stockText, outOfStock && { color: COLORS.liveRed }]}>
                {outOfStock ? 'Out of Stock' : `${product.stock} in stock`}
              </Text>
            </View>
          </View>

          <Text style={styles.title}>{product.name}</Text>
          <Text style={styles.price}>${Number(product.price).toFixed(2)}</Text>
          <Text style={styles.desc}>
            {product.description || 'Verified seller listing available for instant Buy Now purchase.'}
          </Text>
        </View>

        {activeAuction && (
          <View style={styles.auctionBox}>
            <View style={styles.auctionHead}>
              <Text style={styles.auctionTag}>LIVE AUCTION OPEN</Text>
              <Text style={styles.auctionBid}>
                Top Bid: ${Number(activeAuction.current_bid).toFixed(2)}
              </Text>
            </View>
            {isBuyer ? (
              <View style={{ alignItems: 'center', marginTop: 10 }}>
                <SwipeToBid amountLabel={`$${nextBid}`} onBidConfirmed={handleBid} />
              </View>
            ) : (
              <Text style={styles.buyerOnlyNote}>Only Buyer accounts can place bids.</Text>
            )}
          </View>
        )}

        {isBuyer && !outOfStock && (
          <View style={styles.qtyCard}>
            <Text style={styles.qtyLabel}>Quantity</Text>
            <View style={styles.qtyControls}>
              <TouchableOpacity
                style={styles.qtyBtn}
                onPress={() => setQty((q) => Math.max(1, q - 1))}
              >
                <Ionicons name="remove" size={18} color={COLORS.text} />
              </TouchableOpacity>
              <Text style={styles.qtyVal}>{qty}</Text>
              <TouchableOpacity
                style={styles.qtyBtn}
                onPress={() => setQty((q) => Math.min(product.stock, q + 1))}
              >
                <Ionicons name="add" size={18} color={COLORS.text} />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        {isBuyer ? (
          <TouchableOpacity
            style={[styles.buyBtn, outOfStock && styles.buyBtnDisabled]}
            disabled={outOfStock}
            onPress={() => setCheckoutOpen(true)}
          >
            <Text style={[styles.buyBtnText, outOfStock && { color: COLORS.textSecondary }]}>
              {outOfStock ? 'Sold Out' : `Buy Now • $${total.toFixed(2)}`}
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.roleNoteBar}>
            <Text style={styles.roleNoteText}>
              Viewing as {user?.role?.toUpperCase()} • Switch to a Buyer account to purchase
            </Text>
          </View>
        )}
      </View>

      <Modal visible={checkoutOpen} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>Express Checkout</Text>
              <TouchableOpacity onPress={() => setCheckoutOpen(false)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalItem}>
              {qty}x {product.name} — ${total.toFixed(2)}
            </Text>

            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="Phone"
              placeholderTextColor={COLORS.textMuted}
            />
            <TextInput
              style={styles.input}
              value={address}
              onChangeText={setAddress}
              placeholder="Street Address"
              placeholderTextColor={COLORS.textMuted}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={city}
                onChangeText={setCity}
                placeholder="City"
                placeholderTextColor={COLORS.textMuted}
              />
              <TextInput
                style={[styles.input, { width: 110 }]}
                value={pincode}
                onChangeText={setPincode}
                placeholder="PIN / ZIP"
                placeholderTextColor={COLORS.textMuted}
              />
            </View>

            <PaymentSelector
              value={paymentMethod}
              onChange={setPaymentMethod}
              details={paymentDetails}
              onDetailsChange={setPaymentDetails}
            />

            <TouchableOpacity
              style={styles.confirmBtn}
              onPress={handlePlaceOrder}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color={COLORS.yellowText} />
              ) : (
                <Text style={styles.confirmText}>Confirm Purchase • ${total.toFixed(2)}</Text>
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
  center: { alignItems: 'center', justifyContent: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: { color: COLORS.text, fontSize: 16, fontWeight: '800' },
  scrollContent: { padding: SPACING.lg, gap: 16, paddingBottom: 24 },
  heroCard: {
    height: 230,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    position: 'relative',
    overflow: 'hidden',
  },
  heroImage: { width: '100%', height: '100%', borderRadius: 0 },
  catBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: 'rgba(0,0,0,0.68)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  catBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  infoBlock: { gap: 8 },
  sellerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sellerAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: COLORS.avatarCoral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellerInitial: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  sellerName: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '700', flex: 1 },
  stockBadge: {
    backgroundColor: '#E8F7EF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  outBadge: { backgroundColor: '#FCEBED' },
  stockText: { color: COLORS.green, fontSize: 11, fontWeight: '800' },
  title: { color: COLORS.text, fontSize: 22, fontWeight: '800' },
  price: { color: COLORS.pink, fontSize: 24, fontWeight: '900' },
  desc: { color: COLORS.textSecondary, fontSize: 14, lineHeight: 20 },
  auctionBox: {
    backgroundColor: COLORS.surfacePink,
    borderRadius: RADIUS.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.pink,
  },
  auctionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  auctionTag: { color: COLORS.pink, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  auctionBid: { color: COLORS.text, fontSize: 15, fontWeight: '800' },
  buyerOnlyNote: { color: COLORS.textSecondary, fontSize: 12, marginTop: 8 },
  qtyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  qtyLabel: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  qtyControls: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  qtyBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyVal: { color: COLORS.text, fontSize: 16, fontWeight: '800', minWidth: 22, textAlign: 'center' },
  footer: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  buyBtn: {
    height: 52,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buyBtnDisabled: { backgroundColor: COLORS.surface },
  buyBtnText: { color: COLORS.yellowText, fontSize: 16, fontWeight: '900' },
  roleNoteBar: {
    height: 46,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  roleNoteText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(21,13,33,0.55)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalCard: {
    width: '100%',
    maxWidth: 412,
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 10,
  },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { color: COLORS.text, fontSize: 18, fontWeight: '800' },
  modalItem: { color: COLORS.pink, fontSize: 14, fontWeight: '700', marginBottom: 4 },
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
  confirmBtn: {
    backgroundColor: COLORS.yellow,
    height: 48,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  confirmText: { color: COLORS.yellowText, fontWeight: '800', fontSize: 15 },
});
