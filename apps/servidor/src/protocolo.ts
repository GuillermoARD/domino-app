/**
 * PROTOCOLO: los mensajes que viajan entre la app y el servidor.
 *
 * Socket.IO acepta estos tipos como genéricos: `new Server<EventosCliente, EventosServidor>`.
 * Así TypeScript revisa que el servidor y la app usen los mismos nombres de evento y
 * los mismos datos. La app (paso 3) importará este archivo: `@domino/servidor/protocolo`.
 *
 * Convención de nombres: "tema:acción" (mesa:crear, juego:accion...).
 */
import type { Accion, ConfigPartida, ModoJuego, PuntosDeMano, VistaJugador } from '@domino/juego';

/** Respuesta a cada petición: o salió bien (con datos), o un error legible para mostrar. */
export type Respuesta<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

// ---------------------------------------------------------------------------
// Lo que manda la app
// ---------------------------------------------------------------------------

export interface DatosCrearMesa {
  modo: ModoJuego;
  conRobo?: boolean;
  puntosParaGanar?: number;
  /** Monedas que paga cada jugador al empezar (0 = amistosa sin apuesta). */
  apuesta?: number;
}

export interface DatosUnirse {
  codigo: string;
}

/**
 * Al conectarse, la app manda en `auth` el token (JWT) que le dio la API al
 * registrarse o iniciar sesión:  io(url, { auth: (cb) => cb({ token }) })
 */
export interface DatosConexion {
  token: string;
}

export interface InfoSesion {
  jugadorId: string;
  usuario: UsuarioPublico;
  /** true si volvió a una mesa en la que ya estaba (se le había caído la conexión). */
  reconectado: boolean;
}

/** Entrar a la cola de una ciudad: el servidor te busca rivales y arma la mesa solo. */
export interface DatosCola {
  ciudad: string;
  modo: ModoJuego;
}

/** Mesa de práctica contra la IA: gratis, sin apuesta y sin XP. */
export interface DatosContraIA {
  modo: ModoJuego;
  conRobo?: boolean;
  puntosParaGanar?: number;
}

export interface EventosCliente {
  'mesa:crear': (datos: DatosCrearMesa, responder: (r: Respuesta<{ codigo: string; asiento: number }>) => void) => void;
  'mesa:unirse': (datos: DatosUnirse, responder: (r: Respuesta<{ codigo: string; asiento: number }>) => void) => void;
  'mesa:salir': (responder: (r: Respuesta) => void) => void;
  'mesa:contraIA': (datos: DatosContraIA, responder: (r: Respuesta<{ codigo: string }>) => void) => void;
  'cola:entrar': (datos: DatosCola, responder: (r: Respuesta) => void) => void;
  'cola:salir': (responder: (r: Respuesta) => void) => void;
  'juego:accion': (accion: Accion, responder: (r: Respuesta) => void) => void;
}

// ---------------------------------------------------------------------------
// Lo que manda el servidor
// ---------------------------------------------------------------------------

export interface JugadorEnMesa {
  nombre: string;
  asiento: number;
  conectado: boolean;
  /** Asiento de la IA (en mesas contra la IA). */
  esBot: boolean;
}

export type EstadoMesa = 'esperando' | 'jugando' | 'terminada';

export interface InfoMesa {
  codigo: string;
  config: ConfigPartida;
  /** Entrada por jugador. El bote es apuesta × jugadores. */
  apuesta: number;
  /** Un lugar por asiento; `null` si el asiento está libre. */
  asientos: (JugadorEnMesa | null)[];
  estado: EstadoMesa;
  /** Nombre de la ciudad si es una mesa de emparejamiento automático; null si es privada o contra la IA. */
  ciudad: string | null;
  contraIA: boolean;
}

/** Mientras esperas en la cola de una ciudad. */
export interface EstadoCola {
  ciudad: string;
  modo: ModoJuego;
  /** Cuántos están esperando ahora (contándote). */
  esperando: number;
  /** Cuántos hacen falta para armar la mesa. */
  necesarios: number;
}

/** Todo lo que un jugador necesita para dibujar la partida. Cada jugador recibe el SUYO. */
export interface EstadoParaJugador {
  /** Sube con cada cambio. La app puede ignorar mensajes viejos que lleguen tarde. */
  version: number;
  mesa: InfoMesa;
  vista: VistaJugador;
  miEquipo: number;
  /** Puntos acumulados por equipo. */
  puntos: readonly number[];
  /** Conteo de la mano que acaba de terminar (para mostrarlo), o null mientras se juega. */
  ultimoConteo: PuntosDeMano | null;
  /** Equipo ganador de la partida, o null si sigue. */
  ganador: number | null;
  /** Momento (ms desde 1970, como Date.now()) en que se acaba el turno actual; null si no corre el reloj. */
  turnoVence: number | null;
  /**
   * La hora del SERVIDOR al enviar este mensaje. El reloj del celular nunca está
   * igual que el del servidor: la app calcula la diferencia con esto para que la
   * cuenta regresiva sea correcta.
   */
  horaServidor: number;
}

export interface EventosServidor {
  /** Justo al conectar: la identidad del jugador. */
  'sesion:iniciada': (sesion: InfoSesion) => void;
  /** Cambió tu cuenta: saldo (entrada, premio, bono...) o experiencia. */
  'cuenta:actualizada': (usuario: UsuarioPublico) => void;
  /** Tu lugar en la cola de una ciudad; null cuando sales de ella (o ya se armó tu mesa). */
  'cola:estado': (estado: EstadoCola | null) => void;
  /** Alguien entró, salió o se desconectó. */
  'mesa:actualizada': (mesa: InfoMesa) => void;
  /** Cambió la partida (jugada, robo, pase, mano nueva...). */
  'partida:estado': (estado: EstadoParaJugador) => void;
}

/** Datos que el servidor guarda en cada conexión (`socket.data`). Nunca se envían tal cual. */
export interface DatosSocket {
  usuarioId: number;
  nombre: string;
}

// ---------------------------------------------------------------------------
// API HTTP (cuentas y monedas). Todas las rutas empiezan con /api.
// Las que piden sesión llevan la cabecera  Authorization: Bearer <token>
// Si algo falla, responden con un código 4xx/5xx y { error: "mensaje" }.
// ---------------------------------------------------------------------------

export interface UsuarioPublico {
  id: number;
  nombre: string;
  monedas: number;
  nivel: number;
  xp: number;
  /** XP donde empieza tu nivel y donde empieza el siguiente (para la barra de progreso). */
  xpNivelActual: number;
  xpSiguienteNivel: number;
}

export interface CiudadPublica {
  id: string;
  nombre: string;
  entrada: number;
  nivelMinimo: number;
  descripcion: string;
}

/** GET /api/ciudades */
export interface RespuestaCiudades {
  ciudades: CiudadPublica[];
}

/** POST /api/registro y POST /api/login, con { nombre, contrasena }. */
export interface RespuestaAuth {
  token: string;
  usuario: UsuarioPublico;
}

/** GET /api/yo */
export interface RespuestaYo {
  usuario: UsuarioPublico;
  bonos: { bonoDiario: boolean; rescate: boolean };
}

/** POST /api/bonos/diario y POST /api/bonos/rescate */
export interface RespuestaBono {
  monedas: number;
}

export interface ErrorApi {
  error: string;
}
