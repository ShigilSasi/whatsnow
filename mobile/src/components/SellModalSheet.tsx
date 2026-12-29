import React, { forwardRef, useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import BottomSheet, { BottomSheetBackdrop, BottomSheetView } from '@gorhom/bottom-sheet';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS, SPACING } from '../theme/whatnot';

interface SellModalSheetProps {
  onGetStarted: () => void;
  onFaq?: () => void;
}

export const SellModalSheet = forwardRef<BottomSheet, SellModalSheetProps>(
  ({ onGetStarted, onFaq }, ref) => {
    const snapPoints = useMemo(() => ['56%'], []);

    return (
      <BottomSheet
        ref={ref}
        index={-1}
        snapPoints={snapPoints}
        enablePanDownToClose
        backgroundStyle={styles.sheetBg}
        handleIndicatorStyle={styles.handle}
        backdropComponent={(props) => (
          <BottomSheetBackdrop
            {...props}
            disappearsOnIndex={-1}
            appearsOnIndex={0}
            opacity={0.7}
          />
        )}
      >
        <BottomSheetView style={styles.content}>
          {/* Collectible showcase row matching Screenshot 4 */}
          <View style={styles.showcaseRow}>
            {['🪙', '👟', '🃏', '🎸'].map((emoji, idx) => (
              <View key={idx} style={styles.showcaseBadge}>
                <Text style={styles.showcaseEmoji}>{emoji}</Text>
              </View>
            ))}
          </View>

          <Text style={styles.title}>Interested in Selling?</Text>

          <View style={styles.bullets}>
            <View style={styles.bulletRow}>
              <View style={styles.iconCircle}>
                <Ionicons name="stopwatch-outline" size={20} color={COLORS.pink} />
              </View>
              <View style={styles.bulletCopy}>
                <Text style={styles.bulletTitle}>Sell in seconds, not days or weeks</Text>
                <Text style={styles.bulletSub}>
                  Selling live means selling fast. Earn more per hour than on any other marketplace.
                </Text>
              </View>
            </View>

            <View style={styles.bulletRow}>
              <View style={styles.iconCircle}>
                <Ionicons name="pricetag-outline" size={20} color={COLORS.pink} />
              </View>
              <View style={styles.bulletCopy}>
                <Text style={styles.bulletTitle}>Lowest rates in the industry</Text>
                <Text style={styles.bulletSub}>
                  Your commission rate drops as your sales grow, as low as 3%.
                </Text>
              </View>
            </View>

            <View style={styles.bulletRow}>
              <View style={styles.iconCircle}>
                <Ionicons name="cash-outline" size={20} color={COLORS.pink} />
              </View>
              <View style={styles.bulletCopy}>
                <Text style={styles.bulletTitle}>Double your first $150</Text>
                <Text style={styles.bulletSub}>
                  Go live and we'll match your first $150 in sales.
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.actions}>
            <TouchableOpacity style={styles.faqBtn} onPress={onFaq}>
              <Text style={styles.faqText}>FAQ</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.startBtn} onPress={onGetStarted}>
              <Text style={styles.startText}>Get Started</Text>
            </TouchableOpacity>
          </View>
        </BottomSheetView>
      </BottomSheet>
    );
  }
);

const styles = StyleSheet.create({
  sheetBg: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  handle: {
    backgroundColor: COLORS.borderLight,
    width: 44,
  },
  content: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.lg,
  },
  showcaseRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 4,
    marginBottom: 14,
  },
  showcaseBadge: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: COLORS.surfacePink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showcaseEmoji: {
    fontSize: 32,
  },
  title: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 18,
  },
  bullets: {
    gap: 14,
    flex: 1,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surfacePink,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  bulletCopy: {
    flex: 1,
  },
  bulletTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  bulletSub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  faqBtn: {
    paddingHorizontal: 24,
    height: 48,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faqText: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '700',
  },
  startBtn: {
    flex: 1,
    height: 48,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.pink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  startText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
