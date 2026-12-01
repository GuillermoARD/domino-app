/**
 * La conexión con el servidor, compartida por toda la app (React Context).
 *
 * Aquí vive:
 * - la SESIÓN: el token (JWT) guardado en el teléfono y los datos del usuario,
 * - el socket de Socket.IO (uno solo para toda la app), que se conecta con ese token,
 * - lo último que mandó el servidor: la mesa, el estado de la partida y las monedas.
 *
 * Las pantallas no tocan el socket ni hacen fetch directamente: usan `useConexion()`
 * y llaman funciones como `iniciarSesion`, `crearMesa` o `jugar`.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Accion } from '@domino/juego';
import type { ModoJuego } from '@domino/juego';
import type {
  CiudadPublica,
  DatosContraIA,
  DatosCrearMesa,
  EstadoCola,
  EstadoParaJugador,
  EventosCliente,
  EventosServidor,
  InfoMesa,
  RespuestaAuth,
  RespuestaBono,
  RespuestaCiudades,
  RespuestaYo,
  UsuarioPublico,
} from '@domino/servidor/protocolo';
import { ErrorDeApi, llamarApi } from './api';
import { urlServidor } from './url';

type SocketJuego = Socket<EventosServidor, EventosCliente>;
export type EstadoConexion = 'conectando' | 'conectado' | 'sin-conexion';

interface ValorConexion {
  /** undefined = todavía leyendo el teléfono; null = no ha iniciado sesión. */
  usuario: UsuarioPublico | null | undefined;
  bonos: RespuestaYo['bonos'];
  registrarse: (nombre: string, contrasena: string) => Promise<boolean>;
  iniciarSesion: (nombre: string, contrasena: string) => Promise<boolean>;
  cerrarSesion: () => Promise<void>;
  cobrarBono: (tipo: 'diario' | 'rescate') => Promise<void>;
  estadoConexion: EstadoConexion;
  ciudades: CiudadPublica[];
  /** Si estás esperando en la cola de una ciudad. */
  cola: EstadoCola | null;
  entrarCola: (ciudad: string, modo: ModoJuego) => Promise<void>;
  salirCola: () => Promise<void>;
  jugarContraIA: (datos: DatosContraIA) => Promise<void>;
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

const CLAVE_TOKEN = 'domino:token';
const SIN_BONOS = { bonoDiario: false, rescate: false };

export function ConexionProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [usuario, setUsuario] = useState<UsuarioPublico | null | undefined>(undefined);
  const [bonos, setBonos] = useState<RespuestaYo['bonos']>(SIN_BONOS);
  const [estadoConexion, setEstadoConexion] = useState<EstadoConexion>('conectando');
  const [ciudades, setCiudades] = useState<CiudadPublica[]>([]);
  const [cola, setCola] = useState<EstadoCola | null>(null);
  const [mesa, setMesa] = useState<InfoMesa | null>(null);
  const [partida, setPartida] = useState<EstadoParaJugador | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const socketRef = useRef<SocketJuego | null>(null);
  const enviandoRef = useRef(false);

  // 1. Al abrir la app: ¿hay una sesión guardada? Si la hay, preguntamos quiénes somos.
  useEffect(() => {
    void (async () => {
      const guardado = await AsyncStorage.getItem(CLAVE_TOKEN);
      if (!guardado) {
        setToken(null);
        setUsuario(null);
        return;
      }
      try {
        const yo = await llamarApi<RespuestaYo>('/api/yo', { token: guardado });
        setUsuario(yo.usuario);
        setBonos(yo.bonos);
        setToken(guardado);
      } catch (e) {
        // 401 = la sesión venció o el usuario ya no existe: hay que entrar otra vez.
        if (e instanceof ErrorDeApi && e.estado === 401) {
          await AsyncStorage.removeItem(CLAVE_TOKEN);
          setToken(null);
          setUsuario(null);
        } else {
          // Servidor apagado: dejamos la sesión y el socket reintentará conectar.
          setError((e as Error).message);
          setToken(guardado);
          setUsuario(null);
        }
      }
    })();
  }, []);

  // 2. Con sesión, nos conectamos al tiempo real (y traemos la lista de ciudades).
  useEffect(() => {
    if (!token) return;
    llamarApi<RespuestaCiudades>('/api/ciudades')
      .then((r) => setCiudades(r.ciudades))
      .catch(() => {});

    const socket: SocketJuego = io(urlServidor(), {
      transports: ['websocket'],
      auth: { token },
    });
    socketRef.current = socket;
    setEstadoConexion('conectando');

    socket.on('connect', () => setEstadoConexion('conectado'));
    socket.on('disconnect', () => setEstadoConexion('sin-conexion'));
    socket.on('connect_error', (e) => {
      setEstadoConexion('sin-conexion');
      if (e.message.includes('Inicia sesión')) void cerrarSesion();
    });

    socket.on('sesion:iniciada', (s) => {
      setUsuario(s.usuario);
      setCola(null);
      if (!s.reconectado) {
        setMesa(null);
        setPartida(null);
      }
    });
    socket.on('cuenta:actualizada', (u) => {
      setUsuario(u);
      void refrescarBonos(token);
    });
    socket.on('cola:estado', setCola);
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
    // cerrarSesion y refrescarBonos solo usan setters: no hace falta reconectar si cambian.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // Los errores se borran solos a los 4 segundos.
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error]);

  async function refrescarBonos(t: string) {
    try {
      setBonos((await llamarApi<RespuestaYo>('/api/yo', { token: t })).bonos);
    } catch {
      // no pasa nada: los botones de bono se actualizarán la próxima vez
    }
  }

  async function entrar(ruta: '/api/registro' | '/api/login', nombre: string, contrasena: string): Promise<boolean> {
    try {
      const r = await llamarApi<RespuestaAuth>(ruta, { metodo: 'POST', cuerpo: { nombre, contrasena } });
      await AsyncStorage.setItem(CLAVE_TOKEN, r.token);
      setUsuario(r.usuario);
      setToken(r.token);
      await refrescarBonos(r.token);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }

  async function cerrarSesion() {
    await AsyncStorage.removeItem(CLAVE_TOKEN);
    setToken(null);
    setUsuario(null);
    setMesa(null);
    setPartida(null);
    setCola(null);
    setBonos(SIN_BONOS);
  }

  async function cobrarBono(tipo: 'diario' | 'rescate') {
    if (!token) return;
    try {
      const r = await llamarApi<RespuestaBono>(`/api/bonos/${tipo}`, { metodo: 'POST', token });
      setUsuario((u) => (u ? { ...u, monedas: r.monedas } : u));
      await refrescarBonos(token);
    } catch (e) {
      setError((e as Error).message);
    }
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

  async function entrarCola(ciudad: string, modo: ModoJuego): Promise<void> {
    const s = socketListo();
    if (!s) return;
    const r = await s.emitWithAck('cola:entrar', { ciudad, modo });
    if (!r.ok) setError(r.error);
  }

  async function salirCola(): Promise<void> {
    const s = socketListo();
    if (s) await s.emitWithAck('cola:salir');
    setCola(null);
  }

  async function jugarContraIA(datos: DatosContraIA): Promise<void> {
    const s = socketListo();
    if (!s) return;
    const r = await s.emitWithAck('mesa:contraIA', datos);
    if (!r.ok) setError(r.error);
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
        usuario: token === undefined ? undefined : usuario,
        bonos,
        registrarse: (n, c) => entrar('/api/registro', n, c),
        iniciarSesion: (n, c) => entrar('/api/login', n, c),
        cerrarSesion,
        cobrarBono,
        estadoConexion,
        ciudades,
        cola,
        entrarCola,
        salirCola,
        jugarContraIA,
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
