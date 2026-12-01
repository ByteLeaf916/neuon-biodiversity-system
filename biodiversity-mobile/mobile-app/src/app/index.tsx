import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { ActionButton, ErrorMessage, palette } from '@/components/ui';
import { API_URL, request, Session } from '@/lib/api';
import { useSession } from '@/hooks/useSession';

export default function LoginScreen() {
  const { session, isLoading, signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (!isLoading && session) router.replace('/home'); }, [isLoading, session]);
  const login = async () => {
    setSubmitting(true); setError('');
    try {
      const result = await request<Session>('/login', undefined, { method: 'POST', body: JSON.stringify({ email: email.trim().toLowerCase(), password }) });
      await signIn(result); router.replace('/home');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not sign in.'); }
    finally { setSubmitting(false); }
  };
  if (isLoading) return <View style={styles.center}><ActivityIndicator color="#166534" /></View>;
  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}><View style={styles.glowOne} /><View style={styles.glowTwo} /><View style={styles.brandMark}><Text style={styles.brandLetter}>N</Text></View><Text style={styles.brand}>NEUONAI</Text><Text style={styles.product}>Biodiversity field operations</Text><View style={styles.card}><Text style={styles.title}>Welcome back</Text><Text style={styles.subtitle}>Sign in to capture and review field observations.</Text><ErrorMessage message={error} /><Text style={styles.label}>Email address</Text><TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="name@example.com" placeholderTextColor="#98a2b3" autoCapitalize="none" keyboardType="email-address" /><Text style={styles.label}>Password</Text><TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder="Enter your password" placeholderTextColor="#98a2b3" secureTextEntry /><ActionButton onPress={() => void login()} disabled={submitting || !email.trim() || !password}>{submitting ? 'Signing in…' : 'Sign in securely'}</ActionButton><Text style={styles.api}>Connected to {API_URL}</Text></View><Text style={styles.footer}>Ground-truthing biodiversity data for Sarawak</Text></KeyboardAvoidingView>;
}
const styles = StyleSheet.create({ container: { flex: 1, justifyContent: 'center', backgroundColor: palette.forest, padding: 22, overflow: 'hidden' }, center: { flex: 1, justifyContent: 'center' }, glowOne: { position: 'absolute', width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(34,197,94,.12)', top: -80, right: -100 }, glowTwo: { position: 'absolute', width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(255,255,255,.06)', bottom: -110, left: -80 }, brandMark: { alignSelf: 'center', width: 54, height: 54, borderRadius: 17, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 9 }, brandLetter: { color: palette.forest, fontSize: 29, fontWeight: '900' }, brand: { color: '#fff', fontSize: 16, letterSpacing: 2.4, fontWeight: '900', textAlign: 'center' }, product: { color: '#bbf7d0', textAlign: 'center', marginTop: 3, marginBottom: 26 }, card: { backgroundColor: '#fff', padding: 22, borderRadius: 24, shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8 }, title: { fontSize: 24, fontWeight: '900', color: palette.ink }, subtitle: { color: palette.muted, marginTop: 5, marginBottom: 22, lineHeight: 19 }, label: { color: '#344054', fontWeight: '700', fontSize: 12, marginBottom: 6 }, input: { borderWidth: 1, borderColor: '#d0d5dd', borderRadius: 13, padding: 14, marginBottom: 14, backgroundColor: '#f9fafb', color: palette.ink }, api: { color: '#98a2b3', fontSize: 10, textAlign: 'center', marginTop: 10 }, footer: { color: 'rgba(255,255,255,.65)', textAlign: 'center', fontSize: 11, marginTop: 20 } });
