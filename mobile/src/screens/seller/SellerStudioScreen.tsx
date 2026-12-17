import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { LiveBadge } from '../../components/LiveBadge';
import { StreamMediaView } from '../../components/StreamMediaView';
import { apiRequest, buildWsUrl } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SELLER_CATEGORIES, SPACING } from '../../theme/whatnot';
import { Auction, LiveStream, Product, StreamMessage } from '../../types/models';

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
    loadProducts();
  }, [loadProducts]);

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
      Alert.alert('Add Show Title', 'Give your live stream a catchy title first.');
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
    } catch (err: any) {
      Alert.alert('Could not start stream', err?.message || 'Try again');
    } finally {
      setStarting(false);
    }
  };

  const handleLaunchTimedAuction = async (product: Product) => {
    if (!activeStream) return;
    try {
      const startsAt = new Date().toISOString();
      const endsAt = new Date(Date.now() + 90 * 1000).toISOString();
      const auctionRes = await apiRequest<{ auction: Auction }>(apiUrl, '/api/auctions', {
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
            auction_id: auctionRes.auction.id,
          },
        }
      );
      setActiveStream(featureRes.stream);
      Alert.alert('Auction Live!', `${product.name} pinned for 90s live bidding!`);
    } catch (err: any) {
      Alert.alert('Auction error', err?.message || 'Could not start auction');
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
      Alert.alert('Show Ended', 'Your live stream has ended and camera is now off.');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not end stream');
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

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.catRow}
          >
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
          </ScrollView>

          {products.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.catRow}
            >
              {products.map((p) => {
                const active = selectedProductId === p.id;
                return (
                  <TouchableOpacity
                    key={p.id}
                    style={[styles.prodChip, active && styles.prodChipActive]}
                    onPress={() => setSelectedProductId(p.id)}
                  >
                    <Text style={{ fontSize: 16 }}>{p.image || '📦'}</Text>
                    <Text style={styles.prodChipText} numberOfLines={1}>
                      {p.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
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

          <Text style={styles.pinHeading}>Tap a product to start a 90s Live Auction:</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {products.map((p) => (
              <TouchableOpacity
                key={p.id}
                style={styles.pinCard}
                onPress={() => handleLaunchTimedAuction(p)}
              >
                <Text style={{ fontSize: 22 }}>{p.image || '📦'}</Text>
                <Text style={styles.pinName} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={styles.pinAction}>Start Auction</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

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
    backgroundColor: '#000000',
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
    color: '#FFFFFF',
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
    backgroundColor: 'rgba(20,20,24,0.92)',
    borderRadius: 20,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  setupTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  input: {
    backgroundColor: COLORS.surface,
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
    backgroundColor: COLORS.surface,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  catChipActive: {
    backgroundColor: '#FFFFFF',
  },
  catChipText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  catChipTextActive: {
    color: '#111111',
  },
  prodChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: 'transparent',
    maxWidth: 150,
  },
  prodChipActive: {
    borderColor: COLORS.yellow,
    backgroundColor: COLORS.oliveCard,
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
    backgroundColor: 'rgba(18,18,22,0.88)',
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
    color: COLORS.yellow,
    fontSize: 12,
    fontWeight: '700',
  },
  pinHeading: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  pinCard: {
    width: 122,
    backgroundColor: COLORS.surface,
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
