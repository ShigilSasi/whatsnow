import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { HorizontalScroll } from '../../components/HorizontalScroll';
import { LiveBadge } from '../../components/LiveBadge';
import { ProductVisual } from '../../components/ProductVisual';
import { StreamMediaView } from '../../components/StreamMediaView';
import { apiRequest, buildWsUrl } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SELLER_CATEGORIES, SPACING } from '../../theme/whatnot';
import { LiveStream, Product, StreamMessage } from '../../types/models';
import { showNotice } from '../../utils/notify';

export function SellerStudioScreen() {
  const { apiUrl, token, user } = useAuth();
  const isFocused = useIsFocused();
  const [products, setProducts] = useState<Product[]>([]);
  const [activeStream, setActiveStream] = useState<LiveStream | null>(null);
  const [previewCamera, setPreviewCamera] = useState(false);
  const [title, setTitle] = useState('Live Flash Deals & Drops!');
  const [category, setCategory] = useState('Electronics');
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [viewerCount, setViewerCount] = useState(1);
  const [messages, setMessages] = useState<StreamMessage[]>([]);
  const [starting, setStarting] = useState(false);
  const [launchingAuctionId, setLaunchingAuctionId] = useState<number | null>(null);
  const [auctionCountdown, setAuctionCountdown] = useState('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);

  const loadProducts = useCallback(async () => {
    if (!token || user?.role !== 'seller') return;
    try {
      const res = await apiRequest<{ products: Product[] }>(apiUrl, '/api/seller/products', {
        token,
      });
      setProducts(res.products || []);
      if (res.products?.length && !selectedProductId) {
        setSelectedProductId(res.products[0].id);
      }
    } catch {
      // Ignore
    }
  }, [apiUrl, selectedProductId, token, user?.role]);

  useEffect(() => {
    if (isFocused) {
      loadProducts();
    }
  }, [isFocused, loadProducts]);

  // Countdown for active live auction inside studio
  useEffect(() => {
    const endsAt = activeStream?.auction?.ends_at;
    if (!endsAt || activeStream?.auction?.status === 'Ended') {
      setAuctionCountdown('');
      return;
    }
    const tick = () => {
      const diff = new Date(endsAt).getTime() - Date.now();
      if (diff <= 0) {
        setAuctionCountdown('00:00');
        return;
      }
      const mins = Math.floor(diff / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      setAuctionCountdown(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeStream?.auction?.ends_at, activeStream?.auction?.status]);

  // Connect WebSocket when activeStream is created
  useEffect(() => {
    if (!activeStream) return;
    const wsUrl = buildWsUrl(apiUrl, `/ws/streams/${activeStream.id}`, token);
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'broadcaster_ready', stream_mode: 'camera' }));
    };

      ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'viewer_count' || msg.type === 'connected') {
          setViewerCount(msg.viewer_count || 1);
        } else if (msg.type === 'chat_message' && msg.data) {
          setMessages((prev) => [...prev.slice(-29), msg.data]);
        } else if (msg.type === 'auction_bid_update' && msg.data) {
          setActiveStream((prev) =>
            prev?.auction
              ? {
                  ...prev,
                  auction: {
                    ...prev.auction,
                    current_bid: Number(msg.data.current_bid),
                    winner_name: msg.data.bidder_name || prev.auction.winner_name,
                  },
                }
              : prev
          );
        } else if (msg.type === 'auction_ended') {
          setActiveStream((prev) =>
            prev?.auction
              ? {
                  ...prev,
                  auction: {
                    ...prev.auction,
                    status: 'Ended',
                    winner_name: msg.winner_name || prev.auction.winner_name,
                  },
                }
              : prev
          );
        }
      } catch {
        // Ignore
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [activeStream, apiUrl, token]);

  if (user?.role !== 'seller') {
    return (
      <SafeAreaView style={styles.blocked}>
        <Ionicons name="lock-closed" size={44} color={COLORS.yellow} />
        <Text style={styles.blockedTitle}>Seller Streaming Only</Text>
        <Text style={styles.blockedSub}>
          Only approved Seller accounts can go live and broadcast video.
        </Text>
      </SafeAreaView>
    );
  }

  const handleGoLive = async () => {
    if (!title.trim()) {
      showNotice('Add Show Title', 'Give your live stream a catchy title first.');
      return;
    }
    setStarting(true);
    try {
      const res = await apiRequest<{ stream: LiveStream }>(apiUrl, '/api/streams', {
        method: 'POST',
        token,
        body: {
          title: title.trim(),
          category,
          featured_product_id: selectedProductId,
          stream_mode: 'camera',
          go_live_now: true,
        },
      });
      setActiveStream(res.stream);
      setMessages(res.stream.messages || []);
      setStatusNotice('You are LIVE! Tap any product below to start an auction.');
    } catch (err: any) {
      showNotice('Could not start stream', err?.message || 'Try again');
    } finally {
      setStarting(false);
    }
  };

  const handleLaunchTimedAuction = async (product: Product) => {
    if (!activeStream) return;
    setLaunchingAuctionId(product.id);
    try {
      const startsAt = new Date(Date.now() - 2000).toISOString();
      const endsAt = new Date(Date.now() + 90 * 1000).toISOString();
      const auctionRes = await apiRequest<{ auction_id: number }>(apiUrl, '/api/auctions', {
        method: 'POST',
        token,
        body: {
          product_id: product.id,
          starting_price: Math.max(1, Math.round(product.price * 0.25)),
          starts_at: startsAt,
          ends_at: endsAt,
        },
      });

      const featureRes = await apiRequest<{ stream: LiveStream }>(
        apiUrl,
        `/api/streams/${activeStream.id}/feature-product`,
        {
          method: 'POST',
          token,
          body: {
            product_id: product.id,
            auction_id: auctionRes.auction_id,
          },
        }
      );
      setActiveStream(featureRes.stream);
      setStatusNotice(`Live Auction Started: ${product.name} (90s)`);
    } catch (err: any) {
      showNotice('Auction error', err?.message || 'Could not start auction');
    } finally {
      setLaunchingAuctionId(null);
    }
  };

  const handleEndAuctionEarly = async () => {
    const auctionId = activeStream?.auction?.id;
    if (!auctionId) return;
    try {
      const res = await apiRequest<{ winner_name?: string | null; final_price?: number }>(
        apiUrl,
        `/api/auctions/${auctionId}/end`,
        { method: 'POST', token }
      );
      setActiveStream((prev) =>
        prev?.auction
          ? {
              ...prev,
              auction: {
                ...prev.auction,
                status: 'Ended',
                winner_name: res.winner_name || prev.auction.winner_name,
              },
            }
          : prev
      );
      setStatusNotice(
        res.winner_name
          ? `Auction Ended! Winner: ${res.winner_name} ($${Number(res.final_price || 0).toFixed(2)})`
          : 'Auction Ended with no bids.'
      );
    } catch (err: any) {
      showNotice('Could not end auction', err?.message || 'Try again');
    }
  };

  const handleEndStream = async () => {
    if (!activeStream) return;
    try {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'broadcaster_stopped' }));
      }
      await apiRequest(apiUrl, `/api/streams/${activeStream.id}/end`, {
        method: 'POST',
        token,
      });
      setActiveStream(null);
      setPreviewCamera(false);
      setMessages([]);
      setStatusNotice(null);
      showNotice('Show Ended', 'Your live stream has ended and camera is now off.');
    } catch (err: any) {
      showNotice('Error', err?.message || 'Could not end stream');
    }
  };

  const cameraActive = isFocused && (Boolean(activeStream) || previewCamera);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StreamMediaView
        stream={activeStream}
        isBroadcaster
        cameraActive={cameraActive}
        isLive={Boolean(activeStream)}
      />

      {/* Top Studio Status Bar */}
      <View style={styles.topBar}>
        <View style={styles.studioPill}>
          <View style={[styles.dot, activeStream && styles.dotLive]} />
          <Text style={styles.studioLabel}>
            {activeStream ? 'LIVE STUDIO' : previewCamera ? 'CAMERA PREVIEW' : 'CAMERA OFF'}
          </Text>
        </View>
        {activeStream ? (
          <LiveBadge count={viewerCount} label="Viewers" />
        ) : (
          <TouchableOpacity
            style={[
              styles.previewToggleBtn,
              previewCamera && { backgroundColor: COLORS.yellow },
            ]}
            onPress={() => setPreviewCamera((p) => !p)}
          >
            <Ionicons
              name={previewCamera ? 'videocam' : 'videocam-outline'}
              size={15}
              color={previewCamera ? COLORS.yellowText : '#FFFFFF'}
            />
            <Text style={[styles.previewToggleText, previewCamera && { color: COLORS.yellowText }]}>
              {previewCamera ? 'Stop Preview' : 'Preview Camera'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {!activeStream ? (
        <View style={styles.setupCard}>
          <Text style={styles.setupTitle}>Set Up Your Live Show</Text>
          <TextInput
            style={styles.input}
            value={title}
            onChangeText={setTitle}
            placeholder="Show title (e.g. $1 Starts Sneakers!)"
            placeholderTextColor={COLORS.textMuted}
          />

          <HorizontalScroll contentContainerStyle={styles.catRow}>
            {SELLER_CATEGORIES.slice(0, 6).map((c) => {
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

          {products.length > 0 && (
            <HorizontalScroll contentContainerStyle={styles.catRow}>
              {products.map((p) => {
                const active = selectedProductId === p.id;
                return (
                  <TouchableOpacity
                    key={p.id}
                    style={[styles.prodChip, active && styles.prodChipActive]}
                    onPress={() => setSelectedProductId(p.id)}
                  >
                    <ProductVisual source={p.image} emojiSize={16} />
                    <Text style={styles.prodChipText} numberOfLines={1}>
                      {p.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </HorizontalScroll>
          )}

          <TouchableOpacity style={styles.goLiveBtn} onPress={handleGoLive} disabled={starting}>
            {starting ? (
              <ActivityIndicator color={COLORS.yellowText} />
            ) : (
              <>
                <Ionicons name="radio" size={18} color={COLORS.yellowText} />
                <Text style={styles.goLiveText}>Go Live Now</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.liveControls}>
          <FlatList
            data={messages.slice(-5)}
            keyExtractor={(item, idx) => `${item.id}-${idx}`}
            style={{ maxHeight: 110 }}
            renderItem={({ item }) => (
              <View style={styles.chatLine}>
                <Text style={styles.chatSender}>
                  {item.sender_name}: <Text style={{ color: '#FFFFFF' }}>{item.message}</Text>
                </Text>
              </View>
            )}
          />

          {statusNotice && (
            <View style={styles.noticePill}>
              <Text style={styles.noticeText}>{statusNotice}</Text>
            </View>
          )}

          {activeStream.auction && (
            <View style={styles.activeAuctionCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.activeAuctionTag}>
                  {activeStream.auction.status === 'Ended' ? 'AUCTION ENDED' : 'LIVE AUCTION RUNNING'}
                </Text>
                <Text style={styles.activeAuctionTitle} numberOfLines={1}>
                  {activeStream.featured_product?.name || activeStream.auction.product_name || 'Featured Item'}
                </Text>
                <Text style={styles.activeAuctionBid}>
                  Current Bid: ${Number(activeStream.auction.current_bid || activeStream.auction.starting_price).toFixed(2)}
                  {activeStream.auction.winner_name ? ` (${activeStream.auction.winner_name})` : ''}
                </Text>
              </View>
              {activeStream.auction.status !== 'Ended' && (
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  {auctionCountdown ? (
                    <View style={styles.timerBadge}>
                      <Text style={styles.timerText}>{auctionCountdown}</Text>
                    </View>
                  ) : null}
                  <TouchableOpacity style={styles.endAucBtn} onPress={handleEndAuctionEarly}>
                    <Text style={styles.endAucText}>End Auction</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}

          <Text style={styles.pinHeading}>Tap a product to start a 90s Live Auction:</Text>
          <HorizontalScroll contentContainerStyle={{ gap: 8 }}>
            {products.map((p) => {
              const isLaunching = launchingAuctionId === p.id;
              return (
                <TouchableOpacity
                  key={p.id}
                  style={styles.pinCard}
                  disabled={isLaunching}
                  onPress={() => handleLaunchTimedAuction(p)}
                >
                  <ProductVisual source={p.image} emojiSize={22} />
                  <Text style={styles.pinName} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={styles.pinAction}>
                    {isLaunching ? 'Starting...' : 'Start Auction'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </HorizontalScroll>

          <TouchableOpacity style={styles.endBtn} onPress={handleEndStream}>
            <Text style={styles.endBtnText}>End Live Stream</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.stageBg,
    justifyContent: 'space-between',
  },
  blocked: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  blockedTitle: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '800',
    marginTop: 14,
  },
  blockedSub: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingTop: 10,
  },
  studioPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: COLORS.textSecondary,
  },
  dotLive: {
    backgroundColor: COLORS.liveRed,
  },
  studioLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  previewToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  previewToggleText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  setupCard: {
    margin: SPACING.md,
    backgroundColor: 'rgba(21,13,33,0.92)',
    borderRadius: 20,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  setupTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  input: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: RADIUS.md,
    height: 44,
    paddingHorizontal: 12,
    color: '#FFFFFF',
    fontSize: 14,
  },
  catRow: {
    gap: 8,
  },
  catChip: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  catChipActive: {
    backgroundColor: COLORS.pink,
  },
  catChipText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  catChipTextActive: {
    color: '#FFFFFF',
  },
  prodChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: 'transparent',
    maxWidth: 150,
  },
  prodChipActive: {
    borderColor: COLORS.pink,
    backgroundColor: 'rgba(255,22,132,0.24)',
  },
  prodChipText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  goLiveBtn: {
    height: 50,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.yellow,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  goLiveText: {
    color: COLORS.yellowText,
    fontSize: 16,
    fontWeight: '900',
  },
  liveControls: {
    margin: SPACING.md,
    backgroundColor: 'rgba(21,13,33,0.9)',
    borderRadius: 20,
    padding: 14,
    gap: 10,
  },
  chatLine: {
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginBottom: 4,
    alignSelf: 'flex-start',
  },
  chatSender: {
    color: COLORS.pink,
    fontSize: 12,
    fontWeight: '700',
  },
  pinHeading: {
    color: '#D5CCE2',
    fontSize: 12,
    fontWeight: '700',
  },
  pinCard: {
    width: 122,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: RADIUS.md,
    padding: 10,
    alignItems: 'center',
    gap: 4,
  },
  pinName: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  pinAction: {
    color: COLORS.yellow,
    fontSize: 11,
    fontWeight: '800',
  },
  noticePill: {
    backgroundColor: 'rgba(52, 199, 89, 0.16)',
    borderWidth: 1,
    borderColor: COLORS.green,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  noticeText: {
    color: '#A6F4C5',
    fontSize: 12,
    fontWeight: '700',
  },
  activeAuctionCard: {
    backgroundColor: 'rgba(34, 34, 42, 0.96)',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.yellow,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  activeAuctionTag: {
    color: COLORS.yellow,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  activeAuctionTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  activeAuctionBid: {
    color: COLORS.green,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  timerBadge: {
    backgroundColor: COLORS.liveRed,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  timerText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  endAucBtn: {
    backgroundColor: '#2E2E36',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  endAucText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  endBtn: {
    height: 46,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.liveRed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
