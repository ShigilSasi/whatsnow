import React from 'react';
import { Image, ImageStyle, StyleProp, Text, TextStyle } from 'react-native';
import { useAuth } from '../context/AuthContext';

interface ProductVisualProps {
  source?: string | null;
  emojiSize?: number;
  imageStyle?: StyleProp<ImageStyle>;
  emojiStyle?: StyleProp<TextStyle>;
  fallback?: string;
}

/**
 * Renders an uploaded backend image (/api/images/...), remote URL, data URI, or emoji fallback.
 */
export function ProductVisual({
  source,
  emojiSize = 40,
  imageStyle,
  emojiStyle,
  fallback = '📦',
}: ProductVisualProps) {
  const { apiUrl } = useAuth();
  const value = (source || '').trim();

  let resolvedUri: string | null = null;
  if (/^(https?:\/\/|data:image\/)/i.test(value)) {
    resolvedUri = value;
  } else if (value.startsWith('/')) {
    resolvedUri = `${apiUrl.replace(/\/+$/, '')}${value}`;
  }

  if (resolvedUri) {
    return (
      <Image
        source={{ uri: resolvedUri }}
        resizeMode="cover"
        style={[{ width: emojiSize * 1.5, height: emojiSize * 1.5, borderRadius: 10 }, imageStyle]}
      />
    );
  }

  return (
    <Text style={[{ fontSize: emojiSize }, emojiStyle]}>
      {value || fallback}
    </Text>
  );
}
