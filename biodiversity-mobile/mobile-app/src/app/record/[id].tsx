import { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import * as FileSystem from 'expo-file-system/legacy';
import { ErrorMessage, Loading, palette } from '@/components/ui';
import { apiOrigin, PlantRecord, request } from '@/lib/api';
import { useSession } from '@/hooks/useSession';

function RecordPhoto({ url, token, index }: { url: string; token?: string; index: number }) {
  const [failed, setFailed] = useState(false);
  const [localUri, setLocalUri] = useState('');
  const uri = url.startsWith('/') ? `${apiOrigin}${url}` : url;
  useEffect(() => {
    let active = true;
    const filename = url.split('/').pop()?.replace(/[^A-Za-z0-9._-]/g, '') || `record-${index}.jpg`;
    const destination = `${FileSystem.cacheDirectory}neuon-${filename}`;
    void FileSystem.downloadAsync(uri, destination, { headers: token ? { Authorization: `Bearer ${token}` } : undefined })
      .then(result => { if (active && result.status >= 200 && result.status < 300) setLocalUri(result.uri); else if (active) setFailed(true); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [index, token, uri, url]);
  if (failed) return <View style={styles.photoFallback}><Text style={styles.photoFallbackIcon}>🌿</Text><Text style={styles.photoFallbackText}>Photograph unavailable</Text></View>;
  if (!localUri) return <View style={styles.photoFallback}><Text style={styles.photoFallbackText}>Loading photograph…</Text></View>;
  return <View style={styles.photoSlide}><Image source={{ uri: localUri }} style={styles.photo} resizeMode="cover" onError={() => setFailed(true)} /><Text style={styles.photoCaption}>{index === 0 ? 'Primary photograph' : `Organ photograph ${index + 1}`}</Text></View>;
}

export default function RecordDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useSession();
  const [record, setRecord] = useState<PlantRecord>();
  const [error, setError] = useState('');
  useEffect(() => { if (session && id) void request<{ data: PlantRecord }>(`/plant-records/${id}`, session.accessToken).then(result => setRecord(result.data)).catch(reason => setError(reason instanceof Error ? reason.message : 'Could not load record.')); }, [id, session]);
  if (!record && !error) return <Loading label="Loading record…" />;
  if (!record) return <View style={styles.container}><ErrorMessage message={error} /></View>;
  const qrValue = `neuon:record:${record.id}`;
  const photos = record.photoUrls?.length ? record.photoUrls : record.photoUrl ? [record.photoUrl] : [];
  return <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}><ErrorMessage message={error} />{photos.length ? <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={styles.photoGallery}>{photos.map((url, index) => <RecordPhoto key={`${url}-${index}`} url={url} token={session?.accessToken} index={index} />)}</ScrollView> : <View style={styles.photoFallback}><Text style={styles.photoFallbackIcon}>🌿</Text><Text style={styles.photoFallbackText}>No field photographs</Text></View>}<View style={styles.identity}><Text style={styles.eyebrow}>FIELD RECORD #{record.id}</Text><Text style={styles.title}>{record.species?.commonName || record.scientificNameGuess || 'Unidentified plant'}</Text><Text style={styles.scientific}>{record.species?.scientificName || record.scientificNameGuess}</Text><Text style={[styles.badge, styles[record.status]]}>{record.status.toUpperCase()}</Text></View><View style={styles.details}><Text style={styles.cardTitle}>Observation details</Text><View style={styles.detailRow}><Text style={styles.detailLabel}>Observer</Text><Text style={styles.detailValue}>{record.botanistName}</Text></View><View style={styles.detailRow}><Text style={styles.detailLabel}>Location</Text><Text style={styles.detailValue}>{record.locationZone}</Text></View><View style={styles.detailRow}><Text style={styles.detailLabel}>Coordinates</Text><Text style={styles.detailValue}>{Number(record.latitude).toFixed(6)}, {Number(record.longitude).toFixed(6)}</Text></View><View style={styles.detailRow}><Text style={styles.detailLabel}>Observed</Text><Text style={styles.detailValue}>{new Date(record.observedAt).toLocaleString()}</Text></View>{record.heightCm !== null && <View style={styles.detailRow}><Text style={styles.detailLabel}>Height</Text><Text style={styles.detailValue}>{record.heightCm} cm</Text></View>}{record.morphologyNotes && <View style={styles.notes}><Text style={styles.detailLabel}>Morphology notes</Text><Text style={styles.notesText}>{record.morphologyNotes}</Text></View>}</View><View style={styles.qr}><Text style={styles.cardTitle}>Verified plant tag</Text><Text style={styles.qrIntro}>Scan this code to reopen the authenticated field record.</Text><View style={styles.qrCode}><QRCode value={qrValue} size={190} /></View><Text style={styles.qrText}>{qrValue}</Text></View></ScrollView>;
}

const styles = StyleSheet.create({ container: { padding: 18, paddingBottom: 36, backgroundColor: palette.canvas, flexGrow: 1 }, photoGallery: { marginBottom: 18 }, photoSlide: { width: 340, marginRight: 10 }, photo: { width: 340, height: 250, borderRadius: 22, backgroundColor: palette.pale }, photoCaption: { marginTop: 6, color: palette.muted, fontSize: 11, fontWeight: '700' }, photoFallback: { width: 340, height: 180, borderRadius: 22, marginBottom: 18, backgroundColor: palette.pale, alignItems: 'center', justifyContent: 'center' }, photoFallbackIcon: { fontSize: 40 }, photoFallbackText: { color: palette.forest, fontWeight: '700', marginTop: 7 }, identity: { marginBottom: 15 }, eyebrow: { color: palette.emerald, fontSize: 10, letterSpacing: 1.2, fontWeight: '900' }, title: { fontSize: 26, lineHeight: 32, fontWeight: '900', color: palette.ink, marginTop: 4 }, scientific: { fontStyle: 'italic', color: '#475467', fontSize: 16, marginTop: 2 }, badge: { alignSelf: 'flex-start', marginTop: 12, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, fontWeight: '900', fontSize: 10, overflow: 'hidden' }, pending: { backgroundColor: '#fef3c7', color: '#92400e' }, approved: { backgroundColor: palette.mint, color: palette.forest }, rejected: { backgroundColor: '#fee2e2', color: '#991b1b' }, details: { backgroundColor: palette.white, borderRadius: 20, padding: 17, borderWidth: 1, borderColor: palette.line }, cardTitle: { alignSelf: 'stretch', color: palette.ink, fontWeight: '900', fontSize: 18, marginBottom: 13 }, detailRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 18, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#f2f4f7' }, detailLabel: { color: palette.muted, fontSize: 12, fontWeight: '700' }, detailValue: { color: palette.ink, flex: 1, textAlign: 'right', fontSize: 12, fontWeight: '600' }, notes: { paddingTop: 13 }, notesText: { color: '#344054', lineHeight: 20, marginTop: 7 }, qr: { alignItems: 'center', backgroundColor: palette.white, marginTop: 14, padding: 20, borderRadius: 20, borderWidth: 1, borderColor: palette.line }, qrIntro: { color: palette.muted, textAlign: 'center', lineHeight: 18, marginTop: -7, marginBottom: 17 }, qrCode: { padding: 14, borderWidth: 1, borderColor: palette.line, borderRadius: 14 }, qrText: { fontFamily: 'monospace', color: palette.muted, marginTop: 12, fontSize: 11 } });
