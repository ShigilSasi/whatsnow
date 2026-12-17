import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme/whatnot';
import { LiveStream } from '../types/models';

interface StreamMediaViewProps {
  stream: LiveStream | null;
  isBroadcaster?: boolean;
  cameraActive?: boolean;
  isLive?: boolean;
  broadcasterOnline?: boolean;
}

function stopWebCameraTracks() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  document.querySelectorAll('video').forEach((video) => {
    const mediaStream = video.srcObject as MediaStream | null;
    if (mediaStream && typeof mediaStream.getTracks === 'function') {
      mediaStream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }
  });
}

/**
 * Unified Android live stream media surface:
 * - For Sellers (`isBroadcaster=true`): renders real Android CameraView with flip & torch controls
 *   only when `cameraActive` is true, and releases camera tracks cleanly when turned off.
 * - For Buyers & Admin Monitor: renders the active live showcase stage & real-time WebSocket stream status.
 */
export function StreamMediaView({
  stream,
  isBroadcaster = false,
  cameraActive = true,
  isLive = false,
  broadcasterOnline = false,
}: StreamMediaViewProps) {
  const [facing, setFacing] = useState<'front' | 'back'>('back');
  const [torch, setTorch] = useState(false);
  const [camPermission, requestCamPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();

  useEffect(() => {
    if (!isBroadcaster || !cameraActive) {
      setTorch(false);
      stopWebCameraTracks();
    }
    return () => {
      stopWebCameraTracks();
    };
  }, [isBroadcaster, cameraActive]);

  if (isBroadcaster) {
    if (!cameraActive) {
      return (
        <LinearGradient
          colors={['#171821', '#111114']}
          style={[StyleSheet.absoluteFill, styles.viewerStage]}
        >
          <View style={styles.stageCenter}>
            <View style={styles.stagePulse}>
              <Ionicons name="videocam-off-outline" size={46} color={COLORS.textSecondary} />
            </View>
            <Text style={styles.stageSeller}>Camera Off</Text>
            <Text style={styles.stageMode}>
              TAP "PREVIEW CAMERA" OR "GO LIVE NOW" TO START VIDEO
            </Text>
          </View>
        </LinearGradient>
      );
    }

    const granted = camPermission?.granted && micPermission?.granted;

    if (!granted) {
      return (
        <View style={styles.permissionBox}>
          <Ionicons name="videocam-outline" size={48} color={COLORS.yellow} />
          <Text style={styles.permTitle}>Camera & Mic Required to Go Live</Text>
          <Text style={styles.permSub}>
            Only approved Sellers can broadcast live video to Buyers.
          </Text>
          <TouchableOpacity
            style={styles.permBtn}
            onPress={async () => {
              await requestCamPermission();
              await requestMicPermission();
            }}
          >
            <Text style={styles.permBtnText}>Enable Camera & Mic</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={StyleSheet.absoluteFill}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing={facing}
          enableTorch={facing === 'back' && torch}
        />
        <View style={styles.camControls}>
          <TouchableOpacity
            style={styles.camCircleBtn}
            onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))}
          >
            <Ionicons name="camera-reverse-outline" size={22} color="#FFFFFF" />
          </TouchableOpacity>
          {facing === 'back' && (
            <TouchableOpacity
              style={[styles.camCircleBtn, torch && styles.camCircleActive]}
              onPress={() => setTorch((t) => !t)}
            >
              <Ionicons
                name={torch ? 'flash' : 'flash-outline'}
                size={22}
                color={torch ? '#111111' : '#FFFFFF'}
              />
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  return (
    <LinearGradient
      colors={['#1F2438', '#141418', '#0D0D10']}
      style={[StyleSheet.absoluteFill, styles.viewerStage]}
    >
      <View style={styles.stageCenter}>
        <View style={styles.stagePulse}>
          <Text style={styles.stageEmoji}>
            {stream?.featured_product?.image || stream?.thumbnail || '🎥'}
          </Text>
        </View>
        <Text style={styles.stageSeller}>@{stream?.seller_name || 'seller'}</Text>
        <Text style={styles.stageMode}>
          {broadcasterOnline || isLive
            ? 'LIVE BROADCAST ACTIVE'
            : stream?.status === 'Scheduled'
              ? 'SHOW STARTING SOON'
              : 'SHOWCASE PREVIEW'}
        </Text>
        {stream?.pinned_message ? (
          <View style={styles.pinnedPill}>
            <Ionicons name="pin" size={13} color={COLORS.yellow} />
            <Text style={styles.pinnedText} numberOfLines={2}>
              {stream.pinned_message}
            </Text>
          </View>
        ) : null}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  permissionBox: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#111114',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  permTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    marginTop: 14,
    textAlign: 'center',
  },
  permSub: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 20,
  },
  permBtn: {
    backgroundColor: COLORS.yellow,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 999,
  },
  permBtnText: {
    color: '#111111',
    fontWeight: '800',
    fontSize: 14,
  },
  camControls: {
    position: 'absolute',
    right: 14,
    top: 112,
    gap: 10,
    zIndex: 20,
  },
  camCircleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  camCircleActive: {
    backgroundColor: COLORS.yellow,
  },
  viewerStage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageCenter: {
    alignItems: 'center',
    paddingHorizontal: 24,
    marginBottom: 90,
  },
  stagePulse: {
    width: 124,
    height: 124,
    borderRadius: 62,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 2,
    borderColor: 'rgba(255,229,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  stageEmoji: {
    fontSize: 58,
  },
  stageSeller: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  stageMode: {
    color: COLORS.yellow,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginTop: 4,
  },
  pinnedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,229,0,0.3)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    marginTop: 14,
    maxWidth: 300,
  },
  pinnedText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
});
