import { useState } from 'react';
import { Alert, Button, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { palette } from '@/components/ui';

function parsePlantTag(data: string) {
  const taggedPlant = data.trim().match(/^neuon:plant:([0-9a-f-]{36})$/i);
  if (taggedPlant) return { type: 'plant' as const, value: taggedPlant[1] };
  const legacyRecord = data.trim().match(/^(?:neuon:record:|.*\/record\/)([1-9]\d*)$/);
  if (legacyRecord) return { type: 'record' as const, value: legacyRecord[1] };
}

export default function ScannerScreen() {
  const [permission, requestPermission] = useCameraPermissions(); const [scanned, setScanned] = useState(false);
  if (!permission) return <View />;
  if (!permission.granted) return <View style={styles.center}><Text style={styles.message}>Camera access is required to scan record tags.</Text><Button title="Grant camera permission" color="#166534" onPress={() => void requestPermission()} /></View>;
  return <View style={styles.container}><CameraView style={styles.camera} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={scanned ? undefined : ({ data }) => { setScanned(true); const tag = parsePlantTag(data); if (tag?.type === 'plant') router.replace({ pathname: '/plant/[uuid]', params: { uuid: tag.value } }); else if (tag?.type === 'record') router.replace({ pathname: '/record/[id]', params: { id: tag.value } }); else Alert.alert('Unsupported QR code', 'This is not a Neuon tagged-plant code.', [{ text: 'Scan again', onPress: () => setScanned(false) }]); }} /><View pointerEvents="none" style={styles.overlay}><View style={styles.topCopy}><Text style={styles.kicker}>NEUON PLANT TAG</Text><Text style={styles.title}>Scan a tagged plant</Text><Text style={styles.subtitle}>Open its history and add a follow-up observation.</Text></View><View style={styles.box}><View style={[styles.corner, styles.topLeft]} /><View style={[styles.corner, styles.topRight]} /><View style={[styles.corner, styles.bottomLeft]} /><View style={[styles.corner, styles.bottomRight]} /></View><View style={styles.secureBadge}><Text style={styles.secureText}>●  Secure plant lookup</Text></View></View></View>;
}
const styles = StyleSheet.create({ container: { flex: 1, backgroundColor: '#000' }, camera: { flex: 1 }, center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: palette.canvas }, message: { textAlign: 'center', color: palette.ink, lineHeight: 21, marginBottom: 16 }, overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,.5)', justifyContent: 'center', alignItems: 'center', padding: 24 }, topCopy: { position: 'absolute', top: 54, alignItems: 'center' }, kicker: { color: '#86efac', fontSize: 10, letterSpacing: 1.5, fontWeight: '900' }, title: { color: '#fff', fontSize: 25, fontWeight: '900', marginTop: 5 }, subtitle: { color: '#d1d5db', marginTop: 4 }, box: { width: 258, height: 258, borderRadius: 26, backgroundColor: 'rgba(255,255,255,.06)' }, corner: { position: 'absolute', width: 44, height: 44, borderColor: '#4ade80' }, topLeft: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 22 }, topRight: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 22 }, bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 22 }, bottomRight: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 22 }, secureBadge: { marginTop: 24, backgroundColor: 'rgba(20,83,45,.84)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18 }, secureText: { color: '#dcfce7', fontSize: 11, fontWeight: '800' } });
