/**
 * Ayudas para los tests de integración: un servidor de verdad (con PGlite) y
 * clientes Socket.IO reales que crean su cuenta por la API, igual que la app.
 * (Esta carpeta no se compila para producción.)
 */
import { io as conectarCliente, type Socket } from 'socket.io-client';
import type { Accion } from '@domino/juego';
import type { BaseDatos } from '../bd/conexion.js';
import { crearFirmador } from '../cuentas/tokens.js';
import type { EstadoParaJugador, EventosCliente, EventosServidor, InfoSesion, RespuestaAuth } from '../protocolo.js';
import { iniciarServidor, type OpcionesServidor, type ServidorEnMarcha } from '../servidor.js';
import { crearBdPrueba } from './bd.js';

export type Cliente = Socket<EventosServidor, EventosCliente>;
export type ClienteConectado = Cliente & { sesion: InfoSesion; token: string };

/** Arranca un servidor de prueba con su propia base de datos vacía. */
export async function servidorDePrueba(
  opciones: Partial<Omit<OpcionesServidor, 'bd' | 'firmador'>> = {},
): Promise<ServidorEnMarcha & { bd: BaseDatos; url: string }> {
  const bd = await crearBdPrueba();
  const s = await iniciarServidor({
    bd,
    firmador: crearFirmador('secreto-de-pruebas-'.repeat(3)),
    puerto: 0,
    // Los tests crean muchas cuentas desde la misma IP: subimos el límite.
    limiteAcceso: { maximo: 10_000, ventanaMs: 60_000 },
    ...opciones,
  });
  return {
    ...s,
    bd,
    url: `http://localhost:${s.puerto}`,
    cerrar: async () => {
      await s.cerrar();
      await bd.cerrar();
    },
  };
}

/** Llama a la API HTTP. Devuelve el código de estado y el JSON. */
export async function api<T = unknown>(
  url: string,
  ruta: string,
  { metodo = 'GET', cuerpo, token }: { metodo?: string; cuerpo?: unknown; token?: string } = {},
): Promise<{ estado: number; datos: T }> {
  const r = await fetch(url + ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
  });
  return { estado: r.status, datos: (await r.json()) as T };
}

export function crearClientes(url: () => string) {
  const abiertos: Cliente[] = [];
  let contador = 0;

  /** Crea una cuenta nueva. Al nombre se le agrega un número para que nunca se repita. */
  async function crearCuenta(nombre: string): Promise<RespuestaAuth> {
    const r = await api<RespuestaAuth>(url(), '/api/registro', {
      metodo: 'POST',
      cuerpo: { nombre: `${nombre}${++contador}`, contrasena: 'contrasena-de-prueba' },
    });
    if (r.estado !== 201) throw new Error(`No se pudo crear la cuenta: ${JSON.stringify(r.datos)}`);
    return r.datos;
  }

  /** Crea un cliente sin esperar a que conecte (para probar errores de conexión). */
  function nuevoCliente(token: string | undefined): Cliente {
    const c: Cliente = conectarCliente(url(), {
      auth: token ? { token } : {},
      transports: ['websocket'],
      forceNew: true,
      reconnection: false, // en los tests controlamos nosotros cuándo se reconecta
    });
    abiertos.push(c);
    return c;
  }

  /** Conecta con un token y espera la sesión que manda el servidor. */
  async function conectarConToken(token: string): Promise<ClienteConectado> {
    const c = nuevoCliente(token);
    const sesion = await new Promise<InfoSesion>((ok, fallo) => {
      c.once('sesion:iniciada', ok);
      c.once('connect_error', fallo);
    });
    return Object.assign(c, { sesion, token });
  }

  /** Crea una cuenta y se conecta con ella. */
  async function conectar(nombre: string): Promise<ClienteConectado> {
    const { token } = await crearCuenta(nombre);
    return conectarConToken(token);
  }

  function cerrarTodos(): void {
    for (const c of abiertos.splice(0)) c.disconnect();
  }

  return { crearCuenta, nuevoCliente, conectarConToken, conectar, cerrarTodos };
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
    c.emitWithAck('juego:accion', accionSimple(e))
      .then((r) => {
        if (!r.ok) errores.push(r.error);
        esperando = false;
        intentar(); // por si llegó un estado nuevo mientras esperábamos (ej. después de robar)
      })
      .catch(() => {}); // el test ya terminó y desconectó al cliente: no importa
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
