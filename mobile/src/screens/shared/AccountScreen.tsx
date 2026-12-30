import React, { useEffect, useState } from 'react';
import {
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
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { apiRequest } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SPACING } from '../../theme/whatnot';
import { showNotice } from '../../utils/notify';

interface AccountScreenProps {
  onOpenSellModal?: () => void;
}

export function AccountScreen({ onOpenSellModal }: AccountScreenProps) {
  const { user, token, logout, apiUrl, setApiUrl } = useAuth();
  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(apiUrl);
  const [sellerAvail, setSellerAvail] = useState<number>(0);
  const [buyerSpent, setBuyerSpent] = useState<number>(0);

  useEffect(() => {
    if (!isFocused || !token) return;
    apiRequest<{ summary: any }>(apiUrl, '/api/transactions/my', { token })
      .then((res) => {
        if (user?.role === 'seller' && res.summary) {
          setSellerAvail(Number(res.summary.available_balance || 0));
        } else if (user?.role === 'buyer' && res.summary) {
          setBuyerSpent(Number(res.summary.total_paid || 0));
        }
      })
      .catch(() => {});
  }, [apiUrl, isFocused, token, user?.role]);

  const initial = (user?.name || 'S').charAt(0).toUpperCase();
  const role = user?.role || 'buyer';

  const buyerMenu = [
    { icon: 'shield-checkmark-outline' as const, label: 'Account Health', detail: 'Good Standing' },
    { icon: 'card-outline' as const, label: 'Payments & Shipping', detail: 'Pre-authorized for Swipe-to-Bid' },
    { icon: 'storefront-outline' as const, label: 'Become a Seller', detail: 'Requires Admin approval', nav: 'SellerOnboarding' },
    { icon: 'key-outline' as const, label: 'Request Admin Approval', detail: 'Submit Admin access request to Admins', isAdminRequest: true },
    { icon: 'notifications-outline' as const, label: 'Notifications', detail: 'Outbid & Go-Live alerts' },
    { icon: 'person-add-outline' as const, label: 'Account Controls', detail: 'Server API & Sign Out', isControls: true },
  ];

  const sellerMenu = [
    { icon: 'shield-checkmark-outline' as const, label: 'Account Health', detail: 'Shipping SLA: 1.2 Days' },
    { icon: 'cube-outline' as const, label: 'Product Catalog & Inventory', detail: 'Manage pinned show items', nav: 'SellerHub' },
    { icon: 'receipt-outline' as const, label: 'Shipping Labels & Orders', detail: 'Fulfill auction winners', nav: 'SellerHub' },
    { icon: 'key-outline' as const, label: 'Request Admin Approval', detail: 'Submit Admin access request to Admins', isAdminRequest: true },
    { icon: 'wallet-outline' as const, label: 'Payouts & KYC Settings', detail: 'Bank / Instant Payout active' },
    { icon: 'person-add-outline' as const, label: 'Account Controls', detail: 'Server API & Sign Out', isControls: true },
  ];

  const adminMenu = [
    { icon: 'bar-chart-outline' as const, label: 'KPI & Revenue Charts', detail: 'GMV, Bids & Categories', nav: 'KPIs' },
    { icon: 'radio-outline' as const, label: 'Stream Moderation Monitor', detail: 'Live stream oversight', nav: 'Monitor' },
    { icon: 'people-outline' as const, label: 'Seller Approval Queue', detail: 'Approve new streamers', nav: 'Approvals' },
    { icon: 'options-outline' as const, label: 'Commission & Fee Tiers', detail: 'Current rate: 3% – 8%' },
    { icon: 'person-add-outline' as const, label: 'Account Controls', detail: 'Server API & Sign Out', isControls: true },
  ];

  const activeMenu =
    role === 'admin' ? adminMenu : role === 'seller' ? sellerMenu : buyerMenu;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scroll}>
        {/* Profile Header matching Screenshot 7 */}
        <View style={styles.profileHeader}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          <View style={styles.profileMeta}>
            <View style={styles.nameRow}>
              <Text style={styles.username}>{user?.name || 'shigilsasi'}</Text>
              <Ionicons name="chevron-down" size={18} color={COLORS.text} />
              <View style={styles.roleBadge}>
                <Text style={styles.roleBadgeText}>{role.toUpperCase()}</Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.viewProfileBtn}
              onPress={() =>
                Alert.alert(
                  user?.name || 'Profile',
                  `Email: ${user?.email}\nRole: ${role.toUpperCase()}`
                )
              }
            >
              <Text style={styles.viewProfileText}>View Profile</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Role-Adapted Featured Banner Card matching Screenshot 7 */}
        {role === 'buyer' && (
          <View style={styles.bannerCard}>
            <Text style={styles.bannerSubTop}>ShopOn Buyer Protection</Text>
            <Text style={styles.bannerTitle}>Bid & Buy Live with Confidence</Text>
            <Text style={styles.bannerBody}>
              Swipe to bid in real time or buy instantly. Every order is tracked end-to-end.
            </Text>
            <View style={styles.bannerActions}>
              <TouchableOpacity
                style={styles.whitePill}
                onPress={() => navigation.navigate('Activity')}
              >
                <Text style={styles.whitePillText}>My Activity</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.yellowPill}
                onPress={() => navigation.navigate('Home')}
              >
                <Text style={styles.yellowPillText}>Browse Live</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {role === 'seller' && (
          <View style={styles.bannerCard}>
            <Text style={styles.bannerSubTop}>Seller Studio Hub</Text>
            <Text style={styles.bannerTitle}>Ready to Stream & Auction Live</Text>
            <Text style={styles.bannerBody}>
              Your account is verified to broadcast video, pin items, and run timed auctions.
            </Text>
            <View style={styles.bannerActions}>
              <TouchableOpacity
                style={styles.whitePill}
                onPress={() => navigation.navigate('SellerHub')}
              >
                <Text style={styles.whitePillText}>Catalog</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.yellowPill}
                onPress={() => navigation.navigate('Sell')}
              >
                <Text style={styles.yellowPillText}>Go Live Now</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {role === 'admin' && (
          <View style={styles.bannerCard}>
            <Text style={styles.bannerSubTop}>Admin Monitoring Control</Text>
            <Text style={styles.bannerTitle}>Live Platform Pulse Active</Text>
            <Text style={styles.bannerBody}>
              Monitor concurrent viewers, GMV trends, category charts, and approve sellers.
            </Text>
            <View style={styles.bannerActions}>
              <TouchableOpacity
                style={styles.whitePill}
                onPress={() => navigation.navigate('Approvals')}
              >
                <Text style={styles.whitePillText}>Approvals</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.yellowPill}
                onPress={() => navigation.navigate('KPIs')}
              >
                <Text style={styles.yellowPillText}>Open KPIs</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Account Section + 2 Quick Cards matching Screenshot 7 */}
        <Text style={styles.sectionTitle}>Account</Text>

        <View style={styles.twoColRow}>
          {role === 'buyer' && (
            <>
              <TouchableOpacity
                style={styles.quickCard}
                onPress={() => navigation.navigate('Activity')}
              >
                <Ionicons name="card-outline" size={22} color={COLORS.pink} />
                <Text style={styles.quickTitle}>Total Spent</Text>
                <Text style={styles.quickGreen}>Paid: ${buyerSpent.toFixed(2)}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.quickCard}
                onPress={() => Alert.alert('Referrals & Credits', 'Current Balance: $0.00')}
              >
                <Ionicons name="ribbon-outline" size={22} color={COLORS.pink} />
                <Text style={styles.quickTitle}>Rewards & Credits</Text>
                <Text style={styles.quickMuted}>Balance: $0.00</Text>
              </TouchableOpacity>
            </>
          )}

          {role === 'seller' && (
            <>
              <TouchableOpacity
                style={styles.quickCard}
                onPress={() => navigation.navigate('SellerHub')}
              >
                <Ionicons name="wallet-outline" size={22} color={COLORS.pink} />
                <Text style={styles.quickTitle}>Payout Balance</Text>
                <Text style={styles.quickGreen}>${sellerAvail.toFixed(2)} Available</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.quickCard}
                onPress={() => navigation.navigate('SellerHub')}
              >
                <Ionicons name="star-outline" size={22} color={COLORS.yellow} />
                <Text style={styles.quickTitle}>Seller Tier</Text>
                <Text style={styles.quickMuted}>5% Commission</Text>
              </TouchableOpacity>
            </>
          )}

          {role === 'admin' && (
            <>
              <TouchableOpacity
                style={styles.quickCard}
                onPress={() => navigation.navigate('Approvals')}
              >
                <Ionicons name="person-add-outline" size={22} color={COLORS.yellow} />
                <Text style={styles.quickTitle}>Seller Queue</Text>
                <Text style={styles.quickMuted}>Review Applicants</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.quickCard}
                onPress={() => navigation.navigate('Monitor')}
              >
                <Ionicons name="pulse-outline" size={22} color={COLORS.liveRed} />
                <Text style={styles.quickTitle}>Live Monitor</Text>
                <Text style={styles.quickGreen}>System Healthy</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Menu List matching Screenshot 7 */}
        <View style={styles.menuList}>
          {activeMenu.map((item: any) => (
            <TouchableOpacity
              key={item.label}
              style={styles.menuRow}
              onPress={async () => {
                if (item.isControls) {
                  setServerUrlInput(apiUrl);
                  setServerModalOpen(true);
                } else if (item.isAdminRequest && token) {
                  try {
                    await apiRequest(apiUrl, '/api/approvals/request', {
                      method: 'POST',
                      token,
                      body: {
                        requested_role: 'admin',
                        notes: `${user?.name || 'User'} (${role}) requested Admin approval`,
                      },
                    });
                    showNotice(
                      'Admin Request Submitted',
                      'Your Admin access request was sent. Only existing Admins can approve it.'
                    );
                  } catch (err: any) {
                    showNotice('Request Failed', err?.message || 'Try again later');
                  }
                } else if (item.nav) {
                  navigation.navigate(item.nav);
                } else {
                  Alert.alert(item.label, item.detail);
                }
              }}
            >
              <View style={styles.menuIconCircle}>
                <Ionicons name={item.icon} size={20} color={COLORS.text} />
              </View>
              <Text style={styles.menuLabel}>{item.label}</Text>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textSecondary} />
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity style={styles.logoutBtn} onPress={logout}>
          <Ionicons name="log-out-outline" size={18} color={COLORS.liveRed} />
          <Text style={styles.logoutText}>Sign Out ({user?.email})</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Server URL Settings Modal */}
      <Modal visible={serverModalOpen} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Account & Server Controls</Text>
            <Text style={styles.modalSub}>Backend API URL (use LAN IP for physical phone)</Text>
            <TextInput
              style={styles.input}
              value={serverUrlInput}
              onChangeText={setServerUrlInput}
              autoCapitalize="none"
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setServerModalOpen(false)}
              >
                <Text style={{ color: COLORS.text, fontWeight: '700' }}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={async () => {
                  await setApiUrl(serverUrlInput);
                  setServerModalOpen(false);
                }}
              >
                <Text style={{ color: COLORS.yellowText, fontWeight: '800' }}>Save URL</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: SPACING.lg, paddingBottom: 32 },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 18 },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.avatarCoral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFFFFF', fontSize: 28, fontWeight: '800' },
  profileMeta: { flex: 1, gap: 6 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  username: { color: COLORS.text, fontSize: 20, fontWeight: '800' },
  roleBadge: {
    backgroundColor: COLORS.surfacePink,
    borderWidth: 1,
    borderColor: COLORS.pink,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 4,
  },
  roleBadgeText: { color: COLORS.pink, fontSize: 10, fontWeight: '900' },
  viewProfileBtn: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  viewProfileText: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  bannerCard: {
    backgroundColor: COLORS.surfacePink,
    borderRadius: RADIUS.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.pink,
    marginBottom: 20,
    alignItems: 'center',
  },
  bannerSubTop: { color: COLORS.pink, fontSize: 12, fontWeight: '700' },
  bannerTitle: { color: COLORS.text, fontSize: 18, fontWeight: '800', marginTop: 4, textAlign: 'center' },
  bannerBody: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 14,
  },
  bannerActions: { flexDirection: 'row', gap: 10, width: '100%' },
  whitePill: {
    flex: 1,
    height: 40,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  whitePillText: { color: COLORS.text, fontWeight: '800', fontSize: 14 },
  yellowPill: {
    flex: 1,
    height: 40,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  yellowPillText: { color: COLORS.yellowText, fontWeight: '800', fontSize: 14 },
  sectionTitle: { color: COLORS.text, fontSize: 18, fontWeight: '800', marginBottom: 12 },
  twoColRow: { flexDirection: 'row', gap: 10, marginBottom: 18 },
  quickCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: 14,
    gap: 5,
  },
  quickTitle: { color: COLORS.text, fontSize: 13, fontWeight: '800', marginTop: 4 },
  quickGreen: { color: COLORS.green, fontSize: 12, fontWeight: '700' },
  quickMuted: { color: COLORS.textSecondary, fontSize: 12 },
  menuList: { gap: 16 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  menuIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuLabel: { flex: 1, color: COLORS.text, fontSize: 15, fontWeight: '700' },
  logoutBtn: {
    marginTop: 26,
    height: 46,
    borderRadius: RADIUS.pill,
    backgroundColor: '#FCEBED',
    borderWidth: 1,
    borderColor: '#FAD4D8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logoutText: { color: COLORS.liveRed, fontSize: 14, fontWeight: '700' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(21,13,33,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: COLORS.bg,
    borderRadius: 20,
    padding: 20,
    gap: 10,
  },
  modalTitle: { color: COLORS.text, fontSize: 18, fontWeight: '800' },
  modalSub: { color: COLORS.textSecondary, fontSize: 12 },
  input: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: COLORS.text,
    height: 44,
    paddingHorizontal: 12,
  },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  cancelBtn: {
    flex: 1,
    height: 42,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    flex: 1,
    height: 42,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
