import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { MenuCard, palette } from '@/components/ui';
import { queuedRecordCount, syncQueuedRecords } from '@/lib/api';
import { useSession } from '@/hooks/useSession';

export default function HomeScreen() {
  const { session, isLoading, signOut } = useSession(); const [queued, setQueued] = useState(0); const [syncing, setSyncing] = useState(false); const syncInProgress = useRef(false);
  useEffect(() => { if (!isLoading && !session) router.replace('/'); else void queuedRecordCount().then(setQueued); }, [isLoading, session]);
  const sync = useCallback(async (showResult = true) => {
    if (!session || syncInProgress.current) return;
    syncInProgress.current = true; setSyncing(true);
    try {
      const result = await syncQueuedRecords(session.accessToken); setQueued(result.remaining);
      if (showResult) Alert.alert('Synchronization complete', `${result.synced} submitted, ${result.remaining} still queued.`);
    } catch (error) {
      if (showResult) Alert.alert('Synchronization failed', error instanceof Error ? error.message : 'Please try again when you are online.');
    } finally { syncInProgress.current = false; setSyncing(false); }
  }, [session]);
  useEffect(() => {
    if (!session || queued === 0) return undefined;
    const initialRetry = setTimeout(() => void sync(false), 0);
    const retry = setInterval(() => void sync(false), 30000);
    return () => { clearTimeout(initialRetry); clearInterval(retry); };
  }, [queued, session, sync]);
  if (!session) return null;
  const firstName = session.user.displayName.split(' ')[0];
  return <SafeAreaView style={styles.container} edges={['top']}><ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}><View style={styles.hero}><View style={styles.brandRow}><View style={styles.brandMark}><Text style={styles.brandIcon}>N</Text></View><Text style={styles.brand}>NEUONAI</Text><Pressable accessibilityRole="button" onPress={() => void signOut().then(() => router.replace('/'))} style={styles.logout}><Text style={styles.logoutText}>Log out</Text></Pressable></View><Text style={styles.kicker}>FIELD OPERATIONS</Text><Text style={styles.welcome}>Hello, {firstName}</Text><Text style={styles.intro}>Capture trusted biodiversity observations from the field.</Text><View style={styles.roleBadge}><View style={styles.onlineDot} /><Text style={styles.role}>{session.user.role.name}</Text></View></View><View style={styles.content}>{queued > 0 ? <Pressable onPress={() => void sync()} disabled={syncing} style={styles.syncCard}><View><Text style={styles.syncLabel}>{syncing ? 'Synchronizing records…' : `${queued} observation${queued === 1 ? '' : 's'} waiting`}</Text><Text style={styles.syncHint}>Automatic retry is active; tap to retry now</Text></View><Text style={styles.syncIcon}>↻</Text></Pressable> : null}<Text style={styles.sectionLabel}>FIELD TOOLS</Text><MenuCard accent icon="＋" title="New observation" description="Photograph a plant, capture GPS and submit field notes." onPress={() => router.push('/register')} /><MenuCard icon="🌿" title="Species catalog" description="Search the approved biodiversity knowledge base." onPress={() => router.push('/catalog')} /><MenuCard icon="🗺️" title="Field records" description="Explore submitted observations on the park map." onPress={() => router.push('/records')} /><MenuCard icon="⌗" title="Scan plant tag" description="Open a verified record from its Neuon QR code." onPress={() => router.push('/scanner')} /></View></ScrollView></SafeAreaView>;
}
const styles = StyleSheet.create({ container: { flex: 1, backgroundColor: palette.canvas }, scroll: { flexGrow: 1 }, hero: { backgroundColor: palette.forest, paddingHorizontal: 22, paddingTop: 18, paddingBottom: 30, borderBottomLeftRadius: 30, borderBottomRightRadius: 30 }, brandRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 34 }, brandMark: { width: 32, height: 32, borderRadius: 10, backgroundColor: palette.white, alignItems: 'center', justifyContent: 'center' }, brandIcon: { color: palette.forest, fontWeight: '900', fontSize: 18 }, brand: { color: palette.white, fontWeight: '900', letterSpacing: 1.6, marginLeft: 9, fontSize: 13 }, logout: { marginLeft: 'auto', borderWidth: 1, borderColor: 'rgba(255,255,255,.28)', borderRadius: 20, paddingHorizontal: 13, paddingVertical: 7 }, logoutText: { color: palette.white, fontWeight: '700', fontSize: 12 }, kicker: { color: '#86efac', letterSpacing: 1.8, fontWeight: '900', fontSize: 11 }, welcome: { color: palette.white, fontSize: 29, lineHeight: 36, fontWeight: '900', marginTop: 5 }, intro: { color: '#d1fae5', lineHeight: 20, marginTop: 5, maxWidth: 310 }, roleBadge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', marginTop: 17, backgroundColor: 'rgba(255,255,255,.12)', paddingHorizontal: 11, paddingVertical: 6, borderRadius: 18 }, onlineDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#4ade80', marginRight: 7 }, role: { color: palette.white, fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 }, content: { padding: 18, paddingTop: 23 }, sectionLabel: { color: palette.muted, fontSize: 11, letterSpacing: 1.3, fontWeight: '900', marginBottom: 11, marginLeft: 3 }, syncCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#fffbeb', borderColor: '#fde68a', borderWidth: 1, borderRadius: 16, padding: 15, marginBottom: 20 }, syncLabel: { color: '#92400e', fontWeight: '800' }, syncHint: { color: '#a16207', fontSize: 11, marginTop: 3 }, syncIcon: { color: '#b45309', fontSize: 28, fontWeight: '700' } });
