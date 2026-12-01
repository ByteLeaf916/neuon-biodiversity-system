import { useCallback, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import MapView, { Callout, Marker, Region } from 'react-native-maps';
import { WebView } from 'react-native-webview';
import { ErrorMessage, Loading, palette } from '@/components/ui';
import { PlantRecord, request } from '@/lib/api';
import { useSession } from '@/hooks/useSession';

function createAndroidMapHtml(records: PlantRecord[], region: Region) {
  const markers = records.map(item => ({
    latitude: Number(item.latitude),
    longitude: Number(item.longitude),
    label: item.species?.commonName || item.scientificNameGuess || 'Unidentified plant',
    status: item.status,
  }));
  const serializedMarkers = JSON.stringify(markers).replace(/</g, '\\u003c');
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"><style>html,body,#map{height:100%;margin:0}body{background:#e5e7eb}.leaflet-control-attribution{font-size:9px}</style></head><body><div id="map"></div><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script><script>const markers=${serializedMarkers};const map=L.map('map').setView([${region.latitude},${region.longitude}],12);L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors, Tiles style by HOT'}).addTo(map);const bounds=[];markers.forEach(item=>{L.marker([item.latitude,item.longitude]).addTo(map).bindPopup('<b>'+item.label.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))+'</b><br>'+item.status);bounds.push([item.latitude,item.longitude])});if(bounds.length)map.fitBounds(bounds,{padding:[30,30],maxZoom:16});</script></body></html>`;
}

export default function RecordsScreen() {
  const { session } = useSession(); const [records, setRecords] = useState<PlantRecord[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const load = useCallback(async () => { if (!session) return; setLoading(true); try { const result = await request<{ data: PlantRecord[] }>('/plant-records', session.accessToken); setRecords(result.data); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load records.'); } finally { setLoading(false); } }, [session]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  if (loading) return <Loading label="Loading field records…" />;
  const mappedRecords = records.filter(item => {
    const latitude = Number(item.latitude); const longitude = Number(item.longitude);
    return Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  });
  const initialRegion: Region = mappedRecords.length ? (() => {
    const latitudes = mappedRecords.map(item => Number(item.latitude));
    const longitudes = mappedRecords.map(item => Number(item.longitude));
    const minimumLatitude = Math.min(...latitudes); const maximumLatitude = Math.max(...latitudes);
    const minimumLongitude = Math.min(...longitudes); const maximumLongitude = Math.max(...longitudes);
    return {
      latitude: (minimumLatitude + maximumLatitude) / 2,
      longitude: (minimumLongitude + maximumLongitude) / 2,
      latitudeDelta: Math.max((maximumLatitude - minimumLatitude) * 1.5, 0.01),
      longitudeDelta: Math.max((maximumLongitude - minimumLongitude) * 1.5, 0.01),
    };
  })() : { latitude: 3.82, longitude: 113.7667, latitudeDelta: 0.08, longitudeDelta: 0.08 };
  const androidMapHtml = createAndroidMapHtml(mappedRecords, initialRegion);
  const list = <FlatList data={records} keyExtractor={item => String(item.id)} ListEmptyComponent={<Text style={styles.empty}>No records have been submitted.</Text>} renderItem={({ item }) => <Pressable style={styles.card} onPress={() => router.push({ pathname: '/record/[id]', params: { id: String(item.id) } })}><Text style={styles.title}>{item.species?.commonName || item.scientificNameGuess || 'Unidentified plant'}</Text><Text style={styles.meta}>{item.locationZone} · {item.status}</Text></Pressable>} />;
  const map = Platform.OS === 'android'
    ? <WebView style={styles.map} source={{ html: androidMapHtml, baseUrl: 'https://localhost' }} originWhitelist={['https://*']} />
    : <MapView style={styles.map} initialRegion={initialRegion}>{mappedRecords.map(item => <Marker key={item.id} coordinate={{ latitude: Number(item.latitude), longitude: Number(item.longitude) }}><Callout onPress={() => router.push({ pathname: '/record/[id]', params: { id: String(item.id) } })}><View><Text style={styles.title}>{item.species?.commonName || item.scientificNameGuess || 'Unidentified plant'}</Text><Text>{item.status}</Text></View></Callout></Marker>)}</MapView>;
  return <View style={styles.container}><View style={styles.summary}><View><Text style={styles.summaryEyebrow}>FIELD COLLECTION</Text><Text style={styles.summaryTitle}>{records.length} observation{records.length === 1 ? '' : 's'}</Text></View><View style={styles.mapBadge}><Text style={styles.mapBadgeText}>⌖ {mappedRecords.length} mapped</Text></View></View><ErrorMessage message={error} />{Platform.OS === 'web' ? <View style={styles.webList}>{list}</View> : <>{map}<View style={styles.list}><Text style={styles.listLabel}>RECENT RECORDS</Text>{list}</View></>}</View>;
}
const styles = StyleSheet.create({ container: { flex: 1, backgroundColor: palette.canvas }, summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: palette.white, paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: palette.line }, summaryEyebrow: { color: palette.emerald, fontSize: 9, letterSpacing: 1.1, fontWeight: '900' }, summaryTitle: { color: palette.ink, fontSize: 18, fontWeight: '900', marginTop: 2 }, mapBadge: { backgroundColor: palette.pale, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14 }, mapBadgeText: { color: palette.forest, fontWeight: '800', fontSize: 11 }, map: { flex: 1, minHeight: 260 }, list: { maxHeight: '43%', padding: 12, backgroundColor: palette.canvas, borderTopLeftRadius: 22, borderTopRightRadius: 22 }, webList: { flex: 1, padding: 14 }, listLabel: { color: palette.muted, fontSize: 10, letterSpacing: 1.1, fontWeight: '900', marginBottom: 9, marginLeft: 3 }, card: { backgroundColor: palette.white, padding: 15, borderRadius: 16, marginBottom: 9, borderWidth: 1, borderColor: palette.line }, title: { fontWeight: '900', color: palette.ink, fontSize: 15 }, meta: { color: palette.muted, marginTop: 4, textTransform: 'capitalize', fontSize: 12 }, empty: { textAlign: 'center', color: palette.muted, padding: 24 } });
