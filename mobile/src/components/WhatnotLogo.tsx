import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';
import { COLORS } from '../theme/whatnot';

/**
 * ShopOn Shopping-Bag + Play icon matching the brand graphic.
 */
export function WhatnotLogo({ size = 54 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Defs>
          <LinearGradient id="shoponBag" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#FF1684" />
            <Stop offset="100%" stopColor="#FF5288" />
          </LinearGradient>
        </Defs>
        {/* Bag handle */}
        <Path
          d="M22 21 C22 11, 42 11, 42 21"
          fill="none"
          stroke="#FF1684"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        {/* Shopping bag body */}
        <Rect x="10" y="20" width="44" height="36" rx="10" fill="url(#shoponBag)" />
        {/* Crisp white Play triangle */}
        <Polygon points="27,30 27,46 42,38" fill="#FFFFFF" />
      </Svg>
    </View>
  );
}

/**
 * Full "Watch on ShopOn / Every Win Matters" brand lockup with curved pink-to-coral swoosh.
 */
export function ShopOnWordmark({ compact = false }: { compact?: boolean }) {
  return (
    <View style={styles.lockup}>
      {!compact && <Text style={styles.watchOn}>Watch on</Text>}
      <Text style={[styles.brandRow, compact && { fontSize: 22 }]}>
        <Text style={styles.brandShop}>Shop</Text>
        <Text style={styles.brandOn}>On</Text>
      </Text>
      <Text style={[styles.tagline, compact && { fontSize: 11 }]}>
        <Text style={styles.tagInk}>Every </Text>
        <Text style={styles.tagPink}>Win</Text>
        <Text style={styles.tagInk}> Matters</Text>
      </Text>
      <Svg width={compact ? 110 : 185} height={compact ? 10 : 14} viewBox="0 0 185 14">
        <Defs>
          <LinearGradient id="swoosh" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor="#FF1684" />
            <Stop offset="100%" stopColor="#FF7555" />
          </LinearGradient>
        </Defs>
        <Path d="M4 12 Q92 -1 181 11 Q92 4 4 12 Z" fill="url(#swoosh)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  lockup: {
    alignItems: 'center',
  },
  watchOn: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginBottom: -4,
  },
  brandRow: {
    fontSize: 38,
    fontWeight: '900',
    letterSpacing: -1.2,
  },
  brandShop: {
    color: COLORS.text,
  },
  brandOn: {
    color: COLORS.pink,
  },
  tagline: {
    fontSize: 14,
    fontWeight: '800',
    marginTop: 1,
    marginBottom: 4,
  },
  tagInk: {
    color: COLORS.text,
  },
  tagPink: {
    color: COLORS.pink,
  },
});
