import Constants from 'expo-constants';
import { Platform } from 'react-native';

const PUERTO_SERVIDOR = 3000;

/**
 * ¿Dónde está el servidor?
 *
 * 1. Si definiste EXPO_PUBLIC_SERVIDOR_URL (en un archivo .env), se usa esa.
 *    Así será en producción: una URL https:// de verdad.
 * 2. En el navegador: la misma máquina que sirve la página, puerto 3000.
 * 3. En el celular con Expo Go: "localhost" sería el propio celular, así que
 *    usamos la IP de la PC que corre `expo start` (Expo nos la da en hostUri,
 *    ej. "192.168.1.20:8081") con el puerto del servidor.
 */
export function urlServidor(): string {
  const deEntorno = process.env.EXPO_PUBLIC_SERVIDOR_URL;
  if (deEntorno) return deEntorno;

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:${PUERTO_SERVIDOR}`;
  }

  const ipDeLaPc = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${ipDeLaPc ?? 'localhost'}:${PUERTO_SERVIDOR}`;
}
