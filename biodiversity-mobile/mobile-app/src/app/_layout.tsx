import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SessionProvider } from '@/context/SessionContext';
import { palette } from '@/components/ui';

export default function RootLayout() {
  return <SessionProvider><StatusBar style="dark" /><Stack screenOptions={{ headerTintColor: palette.forest, headerTitleStyle: { fontWeight: '800' }, headerShadowVisible: false, headerStyle: { backgroundColor: palette.white }, contentStyle: { backgroundColor: palette.canvas } }}><Stack.Screen name="index" options={{ headerShown: false }} /><Stack.Screen name="home" options={{ headerShown: false }} /><Stack.Screen name="register" options={{ title: 'New observation' }} /><Stack.Screen name="catalog" options={{ title: 'Species catalog' }} /><Stack.Screen name="records" options={{ title: 'Field records' }} /><Stack.Screen name="scanner" options={{ title: 'Scan plant tag' }} /><Stack.Screen name="plant/[uuid]" options={{ title: 'Tagged plant history' }} /><Stack.Screen name="record/[id]" options={{ title: 'Record details' }} /></Stack></SessionProvider>;
}
