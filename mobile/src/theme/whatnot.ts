export const COLORS = {
  bg: '#FFFFFF',
  bgElevated: '#F8F6FA',
  surface: '#F4F1F8',
  surfaceLight: '#EAE4F2',
  surfacePink: '#FFF2F8',
  border: '#E6E0EE',
  borderLight: '#D5CCE2',

  // Primary ShopOn Hot Pink + Deep Plum Ink palette
  pink: '#FF1684',
  pinkDark: '#D90E6E',
  pinkCoral: '#FF5C77',
  pinkSoft: '#FFE3F0',
  pinkMuted: '#F59CC5',
  pinkText: '#FFFFFF',

  // Compatibility aliases kept for existing references, mapped to ShopOn palette
  yellow: '#FF1684',
  yellowMuted: '#F59CC5',
  yellowText: '#FFFFFF',

  oliveCard: '#FFF3F8',
  oliveCardSelected: '#FFE1EF',
  oliveBorderSelected: '#FF1684',

  liveRed: '#FF1684',
  accentBlue: '#D90E6E',
  green: '#129E56',
  avatarCoral: '#FF1684',

  promoOrangeStart: '#FF1684',
  promoOrangeEnd: '#FF6E6B',

  // Dark stage colors strictly for Live Video overlay screens
  stageBg: '#150D21',
  stageSurface: 'rgba(21, 13, 33, 0.86)',

  text: '#150D21',
  textSecondary: '#655D73',
  textMuted: '#948CA3',
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

export const SELLER_CATEGORIES = [
  { id: 'Electronics', label: 'Electronics', icon: 'headset' as const, viewers: '8.4K' },
  { id: 'Watches', label: 'Watches', icon: 'watch' as const, viewers: '2.7K' },
  { id: "Men's Fashion", label: "Men's Fashion", icon: 'shirt' as const, viewers: '9.3K' },
  { id: 'Trading Card Games', label: 'Trading Card Games', icon: 'albums' as const, viewers: '6.1K' },
  { id: 'Sneakers & Shoes', label: 'Sneakers & Shoes', icon: 'footsteps' as const, viewers: '5.9K' },
  { id: 'Jewellery', label: 'Jewellery', icon: 'diamond' as const, viewers: '13.7K' },
  { id: 'Video Games', label: 'Video Games', icon: 'game-controller' as const, viewers: '4.2K' },
  { id: 'Beauty', label: 'Beauty', icon: 'sparkles' as const, viewers: '3.5K' },
  { id: 'Coins & Money', label: 'Coins & Money', icon: 'cash' as const, viewers: '1.9K' },
  { id: 'Toys & Hobbies', label: 'Toys & Hobbies', icon: 'happy' as const, viewers: '4.8K' },
  { id: 'Sports Cards', label: 'Sports Cards', icon: 'basketball' as const, viewers: '7.1K' },
  { id: "Women's Fashion", label: "Women's Fashion", icon: 'bag-handle' as const, viewers: '6.4K' },
];

export const TRENDING_TODAY = [
  { id: 'Needoh', title: 'Needoh', viewers: '2.3K Viewers', emoji: '🧸', category: 'Toys & Hobbies' },
  { id: 'Perfume', title: 'Perfume', viewers: '2.2K Viewers', emoji: '🧴', category: 'Beauty' },
  { id: 'PS5', title: 'PS5', viewers: '940 Viewers', emoji: '🎮', category: 'Video Games' },
  { id: 'Sweets', title: 'Sweets', viewers: '1.4K Viewers', emoji: '🍬', category: 'Food & Drink' },
  { id: 'Nike', title: 'Nike', viewers: '4.8K Viewers', emoji: '👟', category: 'Sneakers & Shoes' },
];
