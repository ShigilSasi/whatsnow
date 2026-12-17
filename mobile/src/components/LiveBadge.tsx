import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADIUS } from '../theme/whatnot';

interface LiveBadgeProps {
  count: number | string;
  label?: string;
  compact?: boolean;
}

export function LiveBadge({ count, label, compact = false }: LiveBadgeProps) {
  return (
    <View style={[styles.pill, compact && styles.pillCompact]}>
      <Ionicons name="stats-chart" size={compact ? 10 : 12} color="#FFFFFF" />
      <Text style={[styles.text, compact && styles.textCompact]}>
        {count}
        {label ? ` ${label}` : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.liveRed,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
    alignSelf: 'flex-start',
  },
  pillCompact: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  text: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  textCompact: {
    fontSize: 10,
  },
});
