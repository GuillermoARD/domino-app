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
}

export interface DatosUnirse {
  codigo: string;
}

/**
 * Al conectarse, la app manda esto en `auth`. El token lo da el servidor la primera vez
 * (evento `sesion:iniciada`); la app lo guarda y lo manda en cada reconexión:
 *   io(url, { auth: (cb) => cb({ nombre, token: tokenGuardado }) })
 */
export interface DatosConexion {
  nombre: string;
  token?: string;
}

export interface InfoSesion {
  jugadorId: string;
  /** Secreto: la app lo guarda y no se lo enseña a nadie. */
  token: string;
  nombre: string;
  /** true si recuperó una sesión anterior (y su asiento, si estaba en una mesa). */
  reconectado: boolean;
}

export interface EventosCliente {
  'mesa:crear': (datos: DatosCrearMesa, responder: (r: Respuesta<{ codigo: string; asiento: number }>) => void) => void;
  'mesa:unirse': (datos: DatosUnirse, responder: (r: Respuesta<{ codigo: string; asiento: number }>) => void) => void;
  'mesa:salir': (responder: (r: Respuesta) => void) => void;
  'juego:accion': (accion: Accion, responder: (r: Respuesta) => void) => void;
}

// ---------------------------------------------------------------------------
// Lo que manda el servidor
// ---------------------------------------------------------------------------

export interface JugadorEnMesa {
  nombre: string;
  asiento: number;
  conectado: boolean;
}

export type EstadoMesa = 'esperando' | 'jugando' | 'terminada';

export interface InfoMesa {
  codigo: string;
  config: ConfigPartida;
  /** Un lugar por asiento; `null` si el asiento está libre. */
  asientos: (JugadorEnMesa | null)[];
  estado: EstadoMesa;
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
  /** Alguien entró, salió o se desconectó. */
  'mesa:actualizada': (mesa: InfoMesa) => void;
  /** Cambió la partida (jugada, robo, pase, mano nueva...). */
  'partida:estado': (estado: EstadoParaJugador) => void;
}

/** Datos que el servidor guarda en cada conexión (`socket.data`). Nunca se envían tal cual. */
export interface DatosSocket {
  jugadorId: string;
  nombre: string;
  token: string;
  reconectado: boolean;
}
