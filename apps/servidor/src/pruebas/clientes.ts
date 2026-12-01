/**
 * Ayudas para los tests de integración: clientes Socket.IO reales contra un servidor de verdad.
 * (Esta carpeta no se compila para producción.)
 */
import { io as conectarCliente, type Socket } from 'socket.io-client';
import type { Accion } from '@domino/juego';
import type { EstadoParaJugador, EventosCliente, EventosServidor, InfoSesion } from '../protocolo.js';

export type Cliente = Socket<EventosServidor, EventosCliente>;

export function crearClientes(puerto: () => number) {
  const abiertos: Cliente[] = [];

  /** Crea un cliente sin esperar a que conecte (para probar errores de conexión). */
  function nuevoCliente(nombre: string, token?: string): Cliente {
    const c: Cliente = conectarCliente(`http://localhost:${puerto()}`, {
      auth: token ? { nombre, token } : { nombre },
      transports: ['websocket'],
      forceNew: true,
      reconnection: false, // en los tests controlamos nosotros cuándo se reconecta
    });
    abiertos.push(c);
    return c;
  }

  /** Conecta y espera la sesión que manda el servidor. */
  async function conectar(nombre: string, token?: string): Promise<Cliente & { sesion: InfoSesion }> {
    const c = nuevoCliente(nombre, token);
    const sesion = await new Promise<InfoSesion>((ok, fallo) => {
      c.once('sesion:iniciada', ok);
      c.once('connect_error', fallo);
    });
    return Object.assign(c, { sesion });
  }

  function cerrarTodos(): void {
    for (const c of abiertos.splice(0)) c.disconnect();
  }

  return { nuevoCliente, conectar, cerrarTodos };
}

/** Espera el próximo `partida:estado` que cumpla la condición. */
export function esperarEstado(
  c: Cliente,
  condicion: (e: EstadoParaJugador) => boolean = () => true,
): Promise<EstadoParaJugador> {
  return new Promise((ok) => {
    const escuchar = (e: EstadoParaJugador) => {
      if (!condicion(e)) return;
      c.off('partida:estado', escuchar);
      ok(e);
    };
    c.on('partida:estado', escuchar);
  });
}

/** Bot muy simple del lado del cliente: juega lo primero que pueda. */
export function accionSimple(e: EstadoParaJugador): Accion {
  if (e.vista.misJugadas.length > 0) return { tipo: 'jugar', jugada: e.vista.misJugadas[0]! };
  return e.vista.puedoRobar ? { tipo: 'robar' } : { tipo: 'pasar' };
}

/**
 * Hace que un cliente juegue solo, como lo hará la app:
 * - El servidor puede mandar varios estados seguidos donde "es mi turno"
 *   (ej. otro jugador se desconectó). Si respondiéramos a todos, mandaríamos
 *   la jugada dos veces y la segunda sería rechazada ("No es tu turno").
 * - Por eso: una sola acción a la vez. Mientras esperamos la respuesta, solo
 *   guardamos el último estado; al llegar la respuesta, decidimos con ese.
 */
export function jugarSolo(c: Cliente, errores: string[]): void {
  let ultimo: EstadoParaJugador | null = null;
  let esperando = false;
  let versionJugada = -1;

  const intentar = () => {
    const e = ultimo;
    if (esperando || !e || !e.vista.esMiTurno || e.version <= versionJugada) return;
    esperando = true;
    versionJugada = e.version;
    void c.emitWithAck('juego:accion', accionSimple(e)).then((r) => {
      if (!r.ok) errores.push(r.error);
      esperando = false;
      intentar(); // por si llegó un estado nuevo mientras esperábamos (ej. después de robar)
    });
  };

  c.on('partida:estado', (e) => {
    if (!ultimo || e.version > ultimo.version) ultimo = e; // ignorar estados viejos
    intentar();
  });
}

/** Crea una mesa con el primero y sienta a los demás. Devuelve el código. */
export async function armarMesa(
  [creador, ...resto]: Cliente[],
  datos: Parameters<EventosCliente['mesa:crear']>[0],
): Promise<string> {
  const creada = await creador!.emitWithAck('mesa:crear', datos);
  if (!creada.ok) throw new Error(creada.error);
  for (const c of resto) {
    const r = await c.emitWithAck('mesa:unirse', { codigo: creada.codigo });
    if (!r.ok) throw new Error(r.error);
  }
  return creada.codigo;
}
