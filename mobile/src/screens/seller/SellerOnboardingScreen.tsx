import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { WhatnotLogo } from '../../components/WhatnotLogo';
import { apiRequest } from '../../config/api';
import { useAuth } from '../../context/AuthContext';
import { COLORS, RADIUS, SELLER_CATEGORIES, SPACING } from '../../theme/whatnot';

export function SellerOnboardingScreen() {
  const { apiUrl, token } = useAuth();
  const navigation = useNavigation<any>();
  const [selected, setSelected] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const toggleCategory = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async () => {
    if (selected.length === 0) return;
    setSubmitting(true);
    try {
      await apiRequest(apiUrl, '/api/seller/apply', {
        method: 'POST',
        token,
        body: { categories: selected },
      });
      Alert.alert(
        'Application Submitted!',
        'Your seller categories have been sent to Admin for approval. Once approved, log back in to unlock Go Live Studio!',
        [{ text: 'Done', onPress: () => navigation.goBack() }]
      );
    } catch (err: any) {
      Alert.alert('Could not submit', err?.message || 'Try again later');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {/* Top nav matching Screenshot 5 */}
      <View style={styles.topRow}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={26} color={COLORS.text} />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Ionicons name="close" size={26} color={COLORS.text} />
        </TouchableOpacity>
      </View>

      <FlatList
        style={{ flex: 1 }}
        data={SELLER_CATEGORIES}
        keyExtractor={(item) => item.id}
        numColumns={3}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.listPad}
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <Text style={styles.heading}>Which category will you sell in most often?</Text>
            <Text style={styles.subheading}>You can always add more later.</Text>
          </View>
        }
        renderItem={({ item }) => {
          const isSelected = selected.includes(item.id);
          return (
            <TouchableOpacity
              style={[styles.catCard, isSelected && styles.catCardSelected]}
              activeOpacity={0.85}
              onPress={() => toggleCategory(item.id)}
            >
              <View style={styles.iconCenter}>
                <Ionicons
                  name={item.icon}
                  size={38}
                  color={isSelected ? COLORS.pink : '#A96B8E'}
                />
              </View>
              <Text style={styles.catLabel} numberOfLines={2}>
                {item.label}
              </Text>
              {isSelected && (
                <View style={styles.checkBadge}>
                  <Ionicons name="checkmark" size={12} color={COLORS.yellowText} />
                </View>
              )}
            </TouchableOpacity>
          );
        }}
      />

      {/* Sticky Footer matching Screenshot 5 */}
      <View style={styles.footer}>
        <View style={styles.promoRow}>
          <WhatnotLogo size={36} />
          <View style={{ flex: 1 }}>
            <Text style={styles.promoTitle}>You're almost there!</Text>
            <Text style={styles.promoSub}>
              Complete the application to unlock exclusive new seller offers.
            </Text>
          </View>
          <Ionicons name="chevron-up" size={20} color={COLORS.text} />
        </View>

        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              { width: selected.length > 0 ? '68%' : '22%' },
            ]}
          />
        </View>

        <View style={styles.nextRow}>
          <TouchableOpacity
            style={[
              styles.nextBtn,
              selected.length > 0 ? styles.nextBtnActive : styles.nextBtnDisabled,
            ]}
            disabled={selected.length === 0 || submitting}
            onPress={handleSubmit}
          >
            {submitting ? (
              <ActivityIndicator color={COLORS.yellowText} />
            ) : (
              <Text
                style={[
                  styles.nextText,
                  selected.length > 0 ? styles.nextTextActive : styles.nextTextDisabled,
                ]}
              >
                Next
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
  },
  headerBlock: {
    paddingHorizontal: SPACING.md,
    marginBottom: 18,
  },
  heading: {
    color: COLORS.text,
    fontSize: 23,
    fontWeight: '800',
    lineHeight: 29,
  },
  subheading: {
    color: COLORS.textSecondary,
    fontSize: 14,
    marginTop: 6,
  },
  listPad: {
    paddingBottom: 20,
  },
  gridRow: {
    paddingHorizontal: SPACING.md,
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  catCard: {
    width: '31.5%',
    aspectRatio: 0.9,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.oliveCard,
    padding: 9,
    justifyContent: 'space-between',
    borderWidth: 1.5,
    borderColor: COLORS.border,
    position: 'relative',
  },
  catCardSelected: {
    backgroundColor: COLORS.oliveCardSelected,
    borderColor: COLORS.oliveBorderSelected,
  },
  iconCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catLabel: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 15,
  },
  checkBadge: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    backgroundColor: COLORS.bg,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingTop: 12,
    paddingBottom: 14,
  },
  promoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  promoTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
  },
  promoSub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 16,
  },
  progressTrack: {
    height: 3,
    backgroundColor: COLORS.surfaceLight,
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.yellow,
  },
  nextRow: {
    alignItems: 'flex-end',
  },
  nextBtn: {
    paddingHorizontal: 26,
    height: 44,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextBtnDisabled: {
    backgroundColor: COLORS.surfaceLight,
  },
  nextBtnActive: {
    backgroundColor: COLORS.yellow,
  },
  nextText: {
    fontSize: 15,
    fontWeight: '800',
  },
  nextTextDisabled: {
    color: COLORS.textMuted,
  },
  nextTextActive: {
    color: COLORS.yellowText,
  },
});
