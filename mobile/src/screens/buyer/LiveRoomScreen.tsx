import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { LiveBadge } from '../../components/LiveBadge';
import { PaymentSelector } from '../../components/PaymentSelector';
import { ProductVisual } from '../../components/ProductVisual';
import { StreamMediaView } from '../../components/StreamMediaView';
import { SwipeToBid } from '../../components/SwipeToBid';
import { apiRequest, buildWsUrl } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SPACING } from '../../theme/whatnot';
import { LiveStream, PaymentMethod, StreamMessage } from '../../types/models';
import { showNotice } from '../../utils/notify';

export function LiveRoomScreen() {
  const { apiUrl, token, user } = useAuth();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const streamId: number = route.params?.streamId;

  const [stream, setStream] = useState<LiveStream | null>(null);
  const [messages, setMessages] = useState<StreamMessage[]>([]);
  const [viewerCount, setViewerCount] = useState(1);
  const [broadcasterOnline, setBroadcasterOnline] = useState(false);
  const [currentBid, setCurrentBid] = useState<number>(0);
  const [auctionStatus, setAuctionStatus] = useState<string>('');
  const [highestBidder, setHighestBidder] = useState<string | null>(null);
  const [winnerId, setWinnerId] = useState<number | null>(null);
  const [winClaimed, setWinClaimed] = useState(false);
  const [countdown, setCountdown] = useState<string>('');
  const [chatText, setChatText] = useState('');
  const [saved, setSaved] = useState(false);
  const [floatingReaction, setFloatingReaction] = useState<string | null>(null);
  const [checkoutMode, setCheckoutMode] = useState<'buy' | 'claim'>('buy');
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [phone, setPhone] = useState('9876543210');
  const [address, setAddress] = useState('221B Baker Street');
  const [city, setCity] = useState('Bengaluru');
  const [pincode, setPincode] = useState('560001');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [paymentDetails, setPaymentDetails] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);

  const loadStream = useCallback(async () => {
    try {
      const data = await apiRequest<LiveStream>(apiUrl, `/api/streams/${streamId}`, { token });
      setStream(data);
      setMessages(data.messages || []);
      setViewerCount(data.viewer_count || 1);
      if (data.auction) {
        setCurrentBid(Number(data.auction.current_bid || data.auction.starting_price || 1));
        setAuctionStatus(data.auction.status);
        setHighestBidder(data.auction.winner_name || null);
        setWinnerId(data.auction.winner_id ?? null);
        setWinClaimed(Boolean(data.auction.claimed_order_id));
      }
    } catch (err: any) {
      Alert.alert('Stream unavailable', err?.message || 'Could not load live stream.');
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  }, [apiUrl, navigation, streamId, token]);

  useEffect(() => {
    loadStream();
  }, [loadStream]);

  // Real-time stream + auction WebSocket connection
  useEffect(() => {
    const wsUrl = buildWsUrl(apiUrl, `/ws/streams/${streamId}`, token);
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'connected') {
          setViewerCount(msg.viewer_count || 1);
          setBroadcasterOnline(Boolean(msg.broadcaster_online));
        } else if (msg.type === 'viewer_count') {
          setViewerCount(msg.viewer_count || 1);
        } else if (msg.type === 'broadcaster_status') {
          setBroadcasterOnline(Boolean(msg.broadcaster_online));
        } else if (msg.type === 'chat_message' && msg.data) {
          setMessages((prev) => [...prev.slice(-49), msg.data]);
        } else if (msg.type === 'reaction') {
          setFloatingReaction(`${msg.emoji} ${msg.sender_name}`);
          setTimeout(() => setFloatingReaction(null), 1800);
        } else if (msg.type === 'featured_product_updated') {
          setStream((prev) =>
            prev
              ? {
                  ...prev,
                  featured_product: msg.featured_product,
                  auction: msg.auction,
                }
              : prev
          );
          if (msg.auction) {
            setCurrentBid(Number(msg.auction.current_bid || msg.auction.starting_price || 1));
            setAuctionStatus(msg.auction.status);
            setHighestBidder(msg.auction.winner_name || null);
            setWinnerId(msg.auction.winner_id ?? null);
            setWinClaimed(Boolean(msg.auction.claimed_order_id));
          }
        } else if (msg.type === 'auction_bid_update' && msg.data) {
          setCurrentBid(Number(msg.data.current_bid));
          setHighestBidder(msg.data.bidder_name || null);
        } else if (msg.type === 'auction_started') {
          setAuctionStatus('Active');
        } else if (msg.type === 'auction_ended') {
          setAuctionStatus('Ended');
          setWinnerId(msg.winner_id ?? null);
          if (msg.winner_name) setHighestBidder(msg.winner_name);
          if (msg.final_price !== undefined && msg.final_price !== null) {
            setCurrentBid(Number(msg.final_price));
          }
          if (user?.id && msg.winner_id === user.id) {
            showNotice(
              '🏆 You Won the Auction!',
              `Congratulations! You won for $${Number(msg.final_price ?? currentBid).toFixed(2)}. Tap "Pay & Claim Win" below to complete checkout.`
            );
          }
        }
      } catch {
        // Ignore malformed payloads
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [apiUrl, streamId, token]);

  // Auction countdown timer
  useEffect(() => {
    const endsAt = stream?.auction?.ends_at;
    if (!endsAt || auctionStatus === 'Ended') {
      setCountdown(auctionStatus === 'Ended' ? 'SOLD' : '');
      return;
    }
    const tick = () => {
      const diff = new Date(endsAt).getTime() - Date.now();
      if (diff <= 0) {
        setCountdown('00:00');
        return;
      }
      const mins = Math.floor(diff / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      setCountdown(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [stream?.auction?.ends_at, auctionStatus]);

  const isBuyer = user?.role === 'buyer';
  const didWinAuction =
    auctionStatus === 'Ended' &&
    Boolean(user) &&
    (winnerId === user?.id || (!winnerId && highestBidder === user?.name));
  const nextBidAmount = Math.ceil(currentBid + 100);

  const handlePlaceBid = async () => {
    if (!stream?.auction) return;
    if (!isBuyer) {
      showNotice('Buyer Only', 'Only Buyer accounts can place bids in live auctions.');
      return;
    }
    try {
      const res = await apiRequest<{ current_bid: number }>(
        apiUrl,
        `/api/auctions/${stream.auction.id}/bid`,
        {
          method: 'POST',
          token,
          body: { amount: nextBidAmount },
        }
      );
      setCurrentBid(Number(res.current_bid));
      setHighestBidder(user?.name || 'You');
    } catch (err: any) {
      showNotice('Bid rejected', err?.message || 'Could not place bid');
    }
  };

  const handleBuyNow = async () => {
    if (!isBuyer) {
      showNotice('Buyer Only', 'Only Buyer accounts can purchase products.');
      return;
    }
    if (checkoutMode === 'claim') {
      if (!stream?.auction) return;
      setSubmitting(true);
      try {
        const res = await apiRequest<{
          order_id: number;
          transaction_ref: string;
          payment_method: string;
          payment_status: string;
        }>(apiUrl, `/api/auctions/${stream.auction.id}/checkout`, {
          method: 'POST',
          token,
          body: {
            phone,
            address,
            city,
            pincode,
            payment_method: paymentMethod,
            payment_details: paymentDetails.trim(),
          },
        });
        setWinClaimed(true);
        setCheckoutOpen(false);
        showNotice(
          '🏆 Win Claimed!',
          `Order #${res.order_id} (${res.payment_method} • ${res.payment_status})\nRef: ${res.transaction_ref}`
        );
      } catch (err: any) {
        showNotice('Claim failed', err?.message || 'Unable to claim won auction');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!stream?.featured_product) {
      showNotice('No product pinned', 'Wait for the seller to pin a product.');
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
          phone,
          address,
          city,
          pincode,
          payment_method: paymentMethod,
          payment_details: paymentDetails.trim(),
          items: [{ product_id: stream.featured_product.id, quantity: 1 }],
        },
      });
      setCheckoutOpen(false);
      showNotice(
        'Order Confirmed!',
        `Order #${res.order_id} (${res.payment_method} • ${res.payment_status})\nRef: ${res.transaction_ref}`
      );
    } catch (err: any) {
      showNotice('Checkout failed', err?.message || 'Unable to place order');
    } finally {
      setSubmitting(false);
    }
  };

  const sendChat = async () => {
    const trimmed = chatText.trim();
    if (!trimmed) return;
    setChatText('');
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'chat', message: trimmed }));
    } else {
      await apiRequest(apiUrl, `/api/streams/${streamId}/messages`, {
        method: 'POST',
        token,
        body: { message: trimmed },
      }).catch(() => {});
    }
  };

  const sendReaction = (emoji: string) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'reaction', emoji }));
    }
  };

  const toggleSave = async () => {
    try {
      const res = await apiRequest<{ saved: boolean }>(apiUrl, `/api/streams/${streamId}/save`, {
        method: 'POST',
        token,
      });
      setSaved(res.saved);
    } catch {
      // Ignore
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator size="large" color={COLORS.yellow} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StreamMediaView
        stream={stream}
        isBroadcaster={false}
        isLive={stream?.status === 'Live'}
        broadcasterOnline={broadcasterOnline}
      />

      {/* Top Seller HUD */}
      <View style={styles.topOverlay}>
        <View style={styles.sellerPill}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {(stream?.seller_name || 'S').charAt(0).toUpperCase()}
            </Text>
          </View>
          <View>
            <Text style={styles.sellerName}>{stream?.seller_name}</Text>
            <Text style={styles.categoryTag}>{stream?.category}</Text>
          </View>
          <LiveBadge count={viewerCount} compact />
        </View>

        <View style={styles.topActions}>
          <TouchableOpacity style={styles.circleBtn} onPress={toggleSave}>
            <Ionicons
              name={saved ? 'bookmark' : 'bookmark-outline'}
              size={20}
              color={saved ? COLORS.yellow : '#FFFFFF'}
            />
          </TouchableOpacity>
          <TouchableOpacity style={styles.circleBtn} onPress={() => navigation.goBack()}>
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>

      {floatingReaction && (
        <View style={styles.reactionToast}>
          <Text style={styles.reactionToastText}>{floatingReaction}</Text>
        </View>
      )}

      {/* Bottom Chat + Pinned Product + Buyer Bidding Controls */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.bottomHud}
      >
        {/* Scrolling Live Chat */}
        <FlatList
          data={messages.slice(-8)}
          keyExtractor={(item, idx) => `${item.id}-${idx}`}
          style={styles.chatList}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => (
            <View style={styles.chatBubble}>
              <Text style={styles.chatSender}>
                {item.sender_name}: <Text style={styles.chatBody}>{item.message}</Text>
              </Text>
            </View>
          )}
        />

        {/* Reactions + Chat Input */}
        <View style={styles.chatInputRow}>
          <TextInput
            style={styles.chatInput}
            value={chatText}
            onChangeText={setChatText}
            placeholder="Say something..."
            placeholderTextColor="#B0B0B8"
            onSubmitEditing={sendChat}
          />
          <TouchableOpacity style={styles.sendBtn} onPress={sendChat}>
            <Ionicons name="send" size={16} color="#FFFFFF" />
          </TouchableOpacity>
          {['❤️', '🔥', '🎉'].map((emoji) => (
            <TouchableOpacity
              key={emoji}
              style={styles.emojiBtn}
              onPress={() => sendReaction(emoji)}
            >
              <Text style={{ fontSize: 16 }}>{emoji}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Featured Product / Auction Card */}
        {(stream?.featured_product || stream?.auction) && (
          <View style={styles.productCard}>
            <View style={styles.productLeft}>
              <ProductVisual source={stream.featured_product?.image} emojiSize={28} />
              <View style={{ flex: 1 }}>
                <Text style={styles.productTitle} numberOfLines={1}>
                  {stream.featured_product?.name || stream.auction?.product_name}
                </Text>
                {stream.auction ? (
                  <Text style={styles.auctionMeta}>
                    Top Bid: ${Number(currentBid).toFixed(2)}
                    {highestBidder ? ` (${highestBidder})` : ''}
                  </Text>
                ) : (
                  <Text style={styles.auctionMeta}>
                    Buy Now: ${Number(stream.featured_product?.price || 0).toFixed(2)}
                  </Text>
                )}
              </View>
            </View>
            {countdown ? (
              <View style={styles.timerBadge}>
                <Text style={styles.timerText}>{countdown}</Text>
              </View>
            ) : null}
          </View>
        )}

        {/* Winner / Result Banner when Auction Ends */}
        {stream?.auction && auctionStatus === 'Ended' && (
          <View style={[styles.winnerBanner, didWinAuction && styles.winnerBannerSelf]}>
            <Ionicons
              name={didWinAuction ? 'trophy' : 'ribbon-outline'}
              size={18}
              color={didWinAuction ? COLORS.yellowText : COLORS.yellow}
            />
            <Text style={[styles.winnerBannerText, didWinAuction && { color: COLORS.yellowText }]}>
              {didWinAuction
                ? winClaimed
                  ? `🏆 You won & claimed for $${Number(currentBid).toFixed(2)}!`
                  : `🏆 YOU WON for $${Number(currentBid).toFixed(2)}! Tap Pay & Claim below.`
                : highestBidder
                  ? `🏆 Auction Won by @${highestBidder} at $${Number(currentBid).toFixed(2)}`
                  : 'Auction Ended • No bids placed'}
            </Text>
          </View>
        )}

        {/* Buyer-only Bidding & Buying Bar */}
        <View style={styles.buyerBar}>
          {stream?.auction ? (
            didWinAuction && !winClaimed ? (
              <TouchableOpacity
                style={styles.claimWinBtn}
                onPress={() => {
                  setCheckoutMode('claim');
                  setCheckoutOpen(true);
                }}
              >
                <Text style={styles.claimWinText}>
                  🏆 Pay & Claim Win (${Number(currentBid).toFixed(0)})
                </Text>
              </TouchableOpacity>
            ) : (
              <SwipeToBid
                amountLabel={`$${nextBidAmount}`}
                disabled={!isBuyer || auctionStatus === 'Ended'}
                disabledLabel={
                  !isBuyer
                    ? 'Buyer Account Only'
                    : winClaimed
                      ? 'Win Claimed ✓'
                      : 'Auction Ended'
                }
                onBidConfirmed={handlePlaceBid}
              />
            )
          ) : (
            <View style={styles.noAuctionPill}>
              <Text style={styles.noAuctionText}>Showcase Mode • Buy Direct</Text>
            </View>
          )}

          {stream?.featured_product && (
            <TouchableOpacity
              style={[styles.buyNowBtn, !isBuyer && { opacity: 0.5 }]}
              onPress={() => {
                if (!isBuyer) {
                  showNotice('Buyer Only', 'Only Buyer accounts can purchase items.');
                  return;
                }
                setCheckoutMode('buy');
                setCheckoutOpen(true);
              }}
            >
              <Text style={styles.buyNowText}>
                Buy ${Number(stream.featured_product.price).toFixed(0)}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>

      {/* Instant Checkout Modal */}
      <Modal visible={checkoutOpen} transparent animationType="slide">
        <View style={styles.checkoutOverlay}>
          <View style={styles.checkoutCard}>
            <View style={styles.checkoutHeader}>
              <Text style={styles.checkoutTitle}>
                {checkoutMode === 'claim' ? '🏆 Claim Won Auction' : 'Instant Express Checkout'}
              </Text>
              <TouchableOpacity onPress={() => setCheckoutOpen(false)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <Text style={styles.checkoutItem}>
              {stream?.featured_product?.name || stream?.auction?.product_name} — $
              {Number(
                checkoutMode === 'claim' ? currentBid : stream?.featured_product?.price || 0
              ).toFixed(2)}
            </Text>

            <TextInput
              style={styles.cInput}
              value={phone}
              onChangeText={setPhone}
              placeholder="Phone"
              placeholderTextColor={COLORS.textMuted}
            />
            <TextInput
              style={styles.cInput}
              value={address}
              onChangeText={setAddress}
              placeholder="Street Address"
              placeholderTextColor={COLORS.textMuted}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                style={[styles.cInput, { flex: 1 }]}
                value={city}
                onChangeText={setCity}
                placeholder="City"
                placeholderTextColor={COLORS.textMuted}
              />
              <TextInput
                style={[styles.cInput, { width: 110 }]}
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
              style={styles.confirmOrderBtn}
              onPress={handleBuyNow}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color={COLORS.yellowText} />
              ) : (
                <Text style={styles.confirmOrderText}>Confirm Purchase</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  topOverlay: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingTop: 8,
  },
  sellerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: RADIUS.pill,
    paddingVertical: 5,
    paddingHorizontal: 8,
  },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.avatarCoral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  sellerName: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  categoryTag: {
    color: COLORS.textSecondary,
    fontSize: 10,
  },
  topActions: {
    flexDirection: 'row',
    gap: 8,
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactionToast: {
    alignSelf: 'center',
    marginTop: 14,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  reactionToastText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  bottomHud: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 12,
    paddingHorizontal: SPACING.md,
    gap: 10,
  },
  chatList: {
    maxHeight: 150,
  },
  chatBubble: {
    backgroundColor: 'rgba(0,0,0,0.48)',
    alignSelf: 'flex-start',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginBottom: 5,
  },
  chatSender: {
    color: COLORS.yellow,
    fontSize: 12,
    fontWeight: '800',
  },
  chatBody: {
    color: '#FFFFFF',
    fontWeight: '500',
  },
  chatInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chatInput: {
    flex: 1,
    height: 40,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(20,20,22,0.8)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    color: '#FFFFFF',
    paddingHorizontal: 14,
    fontSize: 13,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  productCard: {
    backgroundColor: 'rgba(22,22,26,0.92)',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  productLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  productEmoji: {
    fontSize: 30,
  },
  productTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  auctionMeta: {
    color: COLORS.yellow,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  timerBadge: {
    backgroundColor: COLORS.liveRed,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
  },
  timerText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 14,
  },
  buyerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  winnerBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(26, 26, 32, 0.94)',
    borderWidth: 1,
    borderColor: COLORS.yellow,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  winnerBannerSelf: {
    backgroundColor: COLORS.yellow,
  },
  winnerBannerText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  claimWinBtn: {
    width: 225,
    height: 54,
    borderRadius: 27,
    backgroundColor: COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  claimWinText: {
    color: COLORS.yellowText,
    fontSize: 14,
    fontWeight: '900',
  },
  noAuctionPill: {
    flex: 1,
    height: 50,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noAuctionText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  buyNowBtn: {
    flex: 1,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  buyNowText: {
    color: COLORS.text,
    fontWeight: '900',
    fontSize: 15,
  },
  checkoutOverlay: {
    flex: 1,
    backgroundColor: 'rgba(21,13,33,0.6)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  checkoutCard: {
    width: '100%',
    maxWidth: 412,
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 10,
  },
  checkoutHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  checkoutTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
  },
  checkoutItem: {
    color: COLORS.pink,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  cInput: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.text,
    height: 44,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  confirmOrderBtn: {
    backgroundColor: COLORS.yellow,
    height: 48,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  confirmOrderText: {
    color: COLORS.yellowText,
    fontWeight: '800',
    fontSize: 15,
  },
});
