import React, { useRef } from 'react';
import { Platform, ScrollView, ScrollViewProps, StyleProp, ViewStyle } from 'react-native';

interface HorizontalScrollProps extends ScrollViewProps {
  children: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
}

/**
 * Horizontal ScrollView that supports touch swipe on Android
 * AND mouse-wheel / scrollbar horizontal scrolling on desktop web preview.
 */
export function HorizontalScroll({
  children,
  contentContainerStyle,
  style,
  ...rest
}: HorizontalScrollProps) {
  const scrollRef = useRef<any>(null);
  const offsetRef = useRef(0);

  const webProps: any =
    Platform.OS === 'web'
      ? {
          onWheel: (e: any) => {
            const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
            if (delta !== 0) {
              e.preventDefault();
              const nextX = Math.max(0, offsetRef.current + delta);
              offsetRef.current = nextX;
              scrollRef.current?.scrollTo({ x: nextX, animated: false });
            }
          },
        }
      : {};

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={Platform.OS === 'web'}
      scrollEventThrottle={16}
      onScroll={(e) => {
        offsetRef.current = e.nativeEvent.contentOffset.x;
        rest.onScroll?.(e);
      }}
      style={style}
      contentContainerStyle={contentContainerStyle}
      {...webProps}
      {...rest}
    >
      {children}
    </ScrollView>
  );
}
