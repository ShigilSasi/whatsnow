import { Alert, Platform } from 'react-native';

/**
 * Cross-platform alert helper: uses Alert.alert on Android/iOS
 * and window.alert on Web (where react-native-web Alert.alert is a no-op).
 */
export function showNotice(title: string, message?: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.alert === 'function') {
    window.alert(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
}
