import 'react-native-gesture-handler';
import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/context/AuthContext';
import { AppNavigator } from './src/navigation/AppNavigator';

export default function App() {
  const content = (
    <GestureHandlerRootView style={{ flex: 1, minHeight: 0 }}>
      <SafeAreaProvider style={{ flex: 1, minHeight: 0 }}>
        <AuthProvider>
          <StatusBar style="light" />
          <AppNavigator />
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );

  if (Platform.OS === 'web') {
    return (
      <View style={styles.webBackdrop}>
        <View style={styles.phoneFrame}>{content}</View>
      </View>
    );
  }

  return content;
}

const styles = StyleSheet.create({
  webBackdrop: {
    flex: 1,
    height: '100vh' as any,
    maxHeight: '100vh' as any,
    backgroundColor: '#09090B',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  phoneFrame: {
    width: '100%',
    maxWidth: 412,
    flex: 1,
    minHeight: 0,
    maxHeight: 860,
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#2C2C32',
    backgroundColor: '#141414',
  },
});
