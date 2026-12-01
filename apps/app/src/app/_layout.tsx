/**
 * Layout raíz (Expo Router): envuelve TODAS las pantallas.
 * Aquí se cargan las fuentes y se pone el ConexionProvider para que
 * cualquier pantalla pueda usar `useConexion()`.
 */
import { Inter_400Regular, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ConexionProvider } from '../conexion/ConexionProvider';
import { colores } from '../tema';

// Mantener la pantalla de carga hasta que estén las fuentes (si no, el texto "salta").
void SplashScreen.preventAutoHideAsync();

export default function Layout() {
  const [fuentesListas] = useFonts({ Inter_400Regular, Inter_600SemiBold, Inter_700Bold, SpaceGrotesk_700Bold });

  useEffect(() => {
    if (fuentesListas) void SplashScreen.hideAsync();
  }, [fuentesListas]);

  if (!fuentesListas) return null;

  return (
    <ConexionProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colores.fondo } }} />
    </ConexionProvider>
  );
}
