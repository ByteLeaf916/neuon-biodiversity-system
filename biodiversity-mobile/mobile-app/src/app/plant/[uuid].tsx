import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ActionButton, ErrorMessage, Loading, palette } from '@/components/ui';
import { request, TaggedPlant } from '@/lib/api';
import { useSession } from '@/hooks/useSession';

export default function TaggedPlantScreen() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const { session } = useSession();
  const [plant, setPlant] = useState<TaggedPlant>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!session || !uuid) return;
    setLoading(true); setError('');
    try { const result = await request<{ data: TaggedPlant }>(`/tagged-plants/${uuid}`, session.accessToken); setPlant(result.data); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load this tagged plant.'); }
    finally { setLoading(false); }
  }, [session, uuid]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  if (loading) return <Loading label="Loading tagged plant history…" />;
  if (!plant) return <View style={styles.center}><ErrorMessage message={error || 'Tagged plant not found.'} /></View>;
  return <ScrollView contentContainerStyle={styles.container}>
    <View style={styles.hero}><Text style={styles.code}>{plant.tagCode}</Text><Text style={styles.title}>{plant.species.commonName}</Text><Text style={styles.scientific}>{plant.species.scientificName}</Text><Text style={styles.meta}>{plant.species.family} · {plant.species.conservationStatus}</Text></View>
    <ActionButton onPress={() => router.push({ pathname: '/register', params: { taggedPlantUuid: plant.uuid } })}>＋ Add follow-up observation</ActionButton>
    <Text style={styles.section}>OBSERVATION HISTORY</Text>
    {plant.observations.length ? plant.observations.map((observation, index) => <Pressable key={observation.id} style={styles.card} onPress={() => router.push({ pathname: '/record/[id]', params: { id: String(observation.id) } })}><View style={styles.timeline}><View style={styles.dot} />{index < plant.observations.length - 1 && <View style={styles.line} />}</View><View style={styles.copy}><Text style={styles.date}>{new Date(observation.observedAt).toLocaleDateString()}</Text><Text style={styles.observer}>{observation.botanistName}</Text><Text style={styles.detail}>{observation.heightCm === null ? 'Height not recorded' : `${Number(observation.heightCm) / 100} m`} · {observation.status}</Text>{observation.morphologyNotes && <Text style={styles.notes}>{observation.morphologyNotes}</Text>}</View></Pressable>) : <Text style={styles.empty}>No observations are available.</Text>}
  </ScrollView>;
}

const styles = StyleSheet.create({ container: { padding: 18, paddingBottom: 36, backgroundColor: palette.canvas }, center: { flex: 1, padding: 20, justifyContent: 'center' }, hero: { backgroundColor: palette.forest, borderRadius: 22, padding: 20, marginBottom: 12 }, code: { color: '#86efac', fontWeight: '900', letterSpacing: 1.2, fontSize: 10 }, title: { color: palette.white, fontSize: 26, fontWeight: '900', marginTop: 5 }, scientific: { color: '#d1fae5', fontStyle: 'italic', fontSize: 16 }, meta: { color: '#bbf7d0', marginTop: 8, fontSize: 12 }, section: { color: palette.muted, fontWeight: '900', letterSpacing: 1.1, fontSize: 10, marginTop: 22, marginBottom: 10 }, card: { flexDirection: 'row', backgroundColor: palette.white, borderWidth: 1, borderColor: palette.line, borderRadius: 16, padding: 15, marginBottom: 9 }, timeline: { width: 22, alignItems: 'center' }, dot: { width: 11, height: 11, borderRadius: 6, backgroundColor: palette.green, marginTop: 4 }, line: { width: 2, flex: 1, backgroundColor: '#bbf7d0', marginTop: 4 }, copy: { flex: 1 }, date: { color: palette.emerald, fontWeight: '900', fontSize: 11 }, observer: { color: palette.ink, fontWeight: '800', marginTop: 2 }, detail: { color: palette.muted, textTransform: 'capitalize', fontSize: 12, marginTop: 3 }, notes: { color: '#344054', lineHeight: 18, marginTop: 7, fontSize: 12 }, empty: { textAlign: 'center', color: palette.muted, padding: 24 } });
