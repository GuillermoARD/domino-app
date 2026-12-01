/**
 * La conexión con el servidor, compartida por toda la app (React Context).
 *
 * Aquí vive:
 * - el socket de Socket.IO (uno solo para toda la app),
 * - el nombre y el TOKEN de sesión guardados en el teléfono (AsyncStorage),
 * - lo último que mandó el servidor: la mesa y el estado de la partida.
 *
 * Las pantallas no tocan el socket directamente: usan `useConexion()` y llaman
 * funciones como `crearMesa` o `jugar`. Si mañana cambia el protocolo, solo se
 * toca este archivo.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Accion } from '@domino/juego';
import type {
  DatosCrearMesa,
  EstadoParaJugador,
  EventosCliente,
  EventosServidor,
  InfoMesa,
  InfoSesion,
} from '@domino/servidor/protocolo';
import { urlServidor } from './url';

type SocketJuego = Socket<EventosServidor, EventosCliente>;
export type EstadoConexion = 'conectando' | 'conectado' | 'sin-conexion';

interface ValorConexion {
  /** null = todavía no ha escrito su nombre. undefined = cargando del teléfono. */
  nombre: string | null | undefined;
  guardarNombre: (nombre: string) => Promise<void>;
  estadoConexion: EstadoConexion;
  sesion: InfoSesion | null;
  mesa: InfoMesa | null;
  partida: EstadoParaJugador | null;
  /** Último error para mostrar (se borra solo). */
  error: string | null;
  crearMesa: (datos: DatosCrearMesa) => Promise<boolean>;
  unirse: (codigo: string) => Promise<boolean>;
  salir: () => Promise<void>;
  jugar: (accion: Accion) => Promise<void>;
  /** true mientras esperamos la respuesta de una jugada (para no mandar dos). */
  enviando: boolean;
}

const Contexto = createContext<ValorConexion | null>(null);

const CLAVE_NOMBRE = 'domino:nombre';
const CLAVE_TOKEN = 'domino:token';

export function ConexionProvider({ children }: { children: ReactNode }) {
  const [nombre, setNombre] = useState<string | null | undefined>(undefined);
  const [estadoConexion, setEstadoConexion] = useState<EstadoConexion>('conectando');
  const [sesion, setSesion] = useState<InfoSesion | null>(null);
  const [mesa, setMesa] = useState<InfoMesa | null>(null);
  const [partida, setPartida] = useState<EstadoParaJugador | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const socketRef = useRef<SocketJuego | null>(null);
  const tokenRef = useRef<string | null>(null);
  const enviandoRef = useRef(false);

  // 1. Al abrir la app, leemos nombre y token guardados en el teléfono.
  useEffect(() => {
    void (async () => {
      const [n, t] = await Promise.all([AsyncStorage.getItem(CLAVE_NOMBRE), AsyncStorage.getItem(CLAVE_TOKEN)]);
      tokenRef.current = t;
      setNombre(n);
    })();
  }, []);

  // 2. Cuando ya sabemos el nombre, nos conectamos.
  useEffect(() => {
    if (!nombre) return;

    const socket: SocketJuego = io(urlServidor(), {
      transports: ['websocket'],
      // Función (no objeto): se vuelve a llamar en CADA reconexión, así siempre
      // mandamos el token más reciente y el servidor nos devuelve nuestro asiento.
      auth: (cb) => cb(tokenRef.current ? { nombre, token: tokenRef.current } : { nombre }),
    });
    socketRef.current = socket;
    setEstadoConexion('conectando');

    socket.on('connect', () => setEstadoConexion('conectado'));
    socket.on('disconnect', () => setEstadoConexion('sin-conexion'));
    socket.on('connect_error', () => setEstadoConexion('sin-conexion'));

    socket.on('sesion:iniciada', (s) => {
      tokenRef.current = s.token;
      void AsyncStorage.setItem(CLAVE_TOKEN, s.token);
      setSesion(s);
      // Si no volvimos a una mesa, no hay mesa (por ejemplo, el servidor se reinició).
      if (!s.reconectado) {
        setMesa(null);
        setPartida(null);
      }
    });

    socket.on('mesa:actualizada', setMesa);

    // Solo aceptamos estados MÁS NUEVOS que el que tenemos (pueden llegar desordenados).
    socket.on('partida:estado', (recibido) => {
      // Pasamos `turnoVence` de la hora del servidor a la hora de ESTE teléfono.
      const diferencia = Date.now() - recibido.horaServidor;
      const e = recibido.turnoVence === null ? recibido : { ...recibido, turnoVence: recibido.turnoVence + diferencia };
      setMesa(e.mesa);
      setPartida((actual) => (actual && actual.mesa.codigo === e.mesa.codigo && actual.version >= e.version ? actual : e));
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [nombre]);

  // Los errores se borran solos a los 3 segundos.
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 3000);
    return () => clearTimeout(t);
  }, [error]);

  async function guardarNombre(n: string) {
    await AsyncStorage.setItem(CLAVE_NOMBRE, n);
    setNombre(n);
  }

  function socketListo(): SocketJuego | null {
    const s = socketRef.current;
    if (!s?.connected) {
      setError('Sin conexión con el servidor.');
      return null;
    }
    return s;
  }

  async function crearMesa(datos: DatosCrearMesa): Promise<boolean> {
    const s = socketListo();
    if (!s) return false;
    const r = await s.emitWithAck('mesa:crear', datos);
    if (!r.ok) setError(r.error);
    return r.ok;
  }

  async function unirse(codigo: string): Promise<boolean> {
    const s = socketListo();
    if (!s) return false;
    const r = await s.emitWithAck('mesa:unirse', { codigo });
    if (!r.ok) setError(r.error);
    return r.ok;
  }

  async function salir(): Promise<void> {
    const s = socketListo();
    if (s) await s.emitWithAck('mesa:salir');
    setMesa(null);
    setPartida(null);
  }

  /**
   * Una sola jugada a la vez: si el jugador toca dos fichas muy rápido, o el
   * servidor manda dos estados seguidos, no mandamos dos acciones.
   */
  async function jugar(accion: Accion): Promise<void> {
    if (enviandoRef.current) return;
    const s = socketListo();
    if (!s) return;
    enviandoRef.current = true;
    setEnviando(true);
    try {
      const r = await s.emitWithAck('juego:accion', accion);
      if (!r.ok) setError(r.error);
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  }

  return (
    <Contexto
      value={{
        nombre,
        guardarNombre,
        estadoConexion,
        sesion,
        mesa,
        partida,
        error,
        crearMesa,
        unirse,
        salir,
        jugar,
        enviando,
      }}
    >
      {children}
    </Contexto>
  );
}

export function useConexion(): ValorConexion {
  const valor = use(Contexto);
  if (!valor) throw new Error('useConexion debe usarse dentro de <ConexionProvider>.');
  return valor;
}
