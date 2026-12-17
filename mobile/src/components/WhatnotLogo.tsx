import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme/whatnot';

export function WhatnotLogo({ size = 46 }: { size?: number }) {
  return (
    <View
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.26),
        },
      ]}
    >
      <Text style={[styles.letter, { fontSize: Math.round(size * 0.54) }]}>W</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    backgroundColor: COLORS.yellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letter: {
    color: '#111111',
    fontWeight: '900',
    letterSpacing: -1,
  },
});
