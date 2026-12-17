export const COLORS = {
  bg: '#141414',
  bgElevated: '#1C1C1E',
  surface: '#222224',
  surfaceLight: '#2C2C2E',
  border: '#323236',
  borderLight: '#424248',

  yellow: '#FFE500',
  yellowMuted: '#7A6F18',
  yellowText: '#111111',

  oliveCard: '#4B450F',
  oliveCardSelected: '#6D6414',
  oliveBorderSelected: '#FFE500',

  liveRed: '#E52D27',
  accentBlue: '#5FA8FF',
  green: '#34C759',
  avatarCoral: '#E93556',

  promoOrangeStart: '#E85325',
  promoOrangeEnd: '#F5931E',

  text: '#FFFFFF',
  textSecondary: '#A0A0A8',
  textMuted: '#72727A',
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
