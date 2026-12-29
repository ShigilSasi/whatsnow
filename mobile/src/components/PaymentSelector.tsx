import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS } from '../theme/whatnot';
import { PaymentMethod } from '../types/models';

const METHODS: Array<{
  id: PaymentMethod;
  label: string;
  sub: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { id: 'UPI', label: 'UPI', sub: 'Instant', icon: 'flash-outline' },
  { id: 'Card', label: 'Card', sub: 'Visa / MC', icon: 'card-outline' },
  { id: 'Wallet', label: 'Wallet', sub: 'Credits', icon: 'wallet-outline' },
  { id: 'COD', label: 'COD', sub: 'On Delivery', icon: 'cash-outline' },
];

interface PaymentSelectorProps {
  value: PaymentMethod;
  onChange: (method: PaymentMethod) => void;
  details: string;
  onDetailsChange: (text: string) => void;
}

export function PaymentSelector({
  value,
  onChange,
  details,
  onDetailsChange,
}: PaymentSelectorProps) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>Payment Method (Free Built-in Checkout)</Text>
      <View style={styles.grid}>
        {METHODS.map((m) => {
          const active = value === m.id;
          return (
            <TouchableOpacity
              key={m.id}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onChange(m.id)}
            >
              <Ionicons
                name={m.icon}
                size={16}
                color={active ? COLORS.yellowText : '#FFFFFF'}
              />
              <Text style={[styles.chipTitle, active && styles.chipTitleActive]}>{m.label}</Text>
              <Text style={[styles.chipSub, active && styles.chipSubActive]}>{m.sub}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {value !== 'COD' && (
        <TextInput
          style={styles.input}
          value={details}
          onChangeText={onDetailsChange}
          placeholder={
            value === 'UPI'
              ? 'UPI ID (e.g. buyer@okaxis)'
              : value === 'Card'
                ? 'Card last 4 digits (e.g. 4242)'
                : 'Wallet note (optional)'
          }
          placeholderTextColor={COLORS.textMuted}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, marginTop: 4 },
  label: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  grid: { flexDirection: 'row', gap: 6 },
  chip: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 2,
  },
  chipActive: {
    backgroundColor: COLORS.yellow,
    borderColor: COLORS.yellow,
  },
  chipTitle: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  chipTitleActive: { color: COLORS.yellowText },
  chipSub: { color: COLORS.textSecondary, fontSize: 9, fontWeight: '600' },
  chipSubActive: { color: '#3B3400' },
  input: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    color: '#FFFFFF',
    height: 42,
    paddingHorizontal: 12,
    fontSize: 13,
  },
});
