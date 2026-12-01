/**
 * La capa de red: conecta Socket.IO con el GestorMesas.
 *
 * Cada evento sigue los mismos pasos:
 *   1. Validar los datos con Zod (no confiamos en el cliente).
 *   2. Pedirle al GestorMesas que haga el cambio (la lógica de verdad).
 *   3. Responder al que preguntó (ok / error) y avisar a los demás jugadores.
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server, type Socket } from 'socket.io';
import { ZodError } from 'zod';
import { JugadaInvalida, type Aleatorio } from '@domino/juego';
import { esquemaAccion, esquemaConexion, esquemaCrearMesa, esquemaUnirse, mensajeDeError } from './esquemas.js';
import { ErrorMesa, GestorMesas } from './mesas.js';
import type { DatosSocket, EventosCliente, EventosServidor, Respuesta } from './protocolo.js';

export interface OpcionesServidor {
  /** 0 = el sistema elige un puerto libre (útil en tests). */
  puerto?: number;
  /** Pausa entre una mano y la siguiente, para que se vean las fichas destapadas. */
  msEntreManos?: number;
  aleatorio?: Aleatorio;
}

export interface ServidorEnMarcha {
  puerto: number;
  gestor: GestorMesas;
  cerrar: () => Promise<void>;
}

type SocketJuego = Socket<EventosCliente, EventosServidor, Record<string, never>, DatosSocket>;

export async function iniciarServidor(opciones: OpcionesServidor = {}): Promise<ServidorEnMarcha> {
  const { puerto = 3000, msEntreManos = 4000, aleatorio } = opciones;
  const gestor = new GestorMesas(aleatorio);
  const temporizadores = new Set<NodeJS.Timeout>();

  const http = createServer();
  const io = new Server<EventosCliente, EventosServidor, Record<string, never>, DatosSocket>(http, {
    // La app móvil no necesita CORS; esto es para probar desde el navegador en desarrollo.
    cors: { origin: '*' },
  });

  // --- Middleware: se ejecuta UNA vez al conectar, antes de cualquier evento ---
  io.use((socket, next) => {
    const r = esquemaConexion.safeParse(socket.handshake.auth);
    if (!r.success) return next(new Error(mensajeDeError(r.error)));
    socket.data.nombre = r.data.nombre;
    next();
  });

  /** Manda a cada jugador conectado SU estado (cada uno ve cosas distintas). */
  function avisarMesa(codigo: string): void {
    const mesa = gestor.buscar(codigo);
    if (!mesa) return; // la mesa ya se borró (no queda nadie)
    io.to(codigo).emit('mesa:actualizada', gestor.infoMesa(mesa));
    if (!mesa.partida) return;
    for (const { id, asiento } of gestor.conectados(mesa)) {
      io.to(id).emit('partida:estado', gestor.estadoParaJugador(mesa, asiento));
    }
  }

  function programarSiguienteMano(codigo: string): void {
    const t = setTimeout(() => {
      temporizadores.delete(t);
      if (gestor.siguienteMano(codigo)) avisarMesa(codigo);
    }, msEntreManos);
    temporizadores.add(t);
  }

  io.on('connection', (socket: SocketJuego) => {
    socket.on('mesa:crear', (datos, responder) =>
      manejar(responder, () => {
        const d = esquemaCrearMesa.parse(datos);
        const { modo, ...opcionesConfig } = d;
        const r = gestor.crearMesa({ id: socket.id, nombre: socket.data.nombre }, modo, opcionesConfig);
        void socket.join(r.codigo);
        avisarMesa(r.codigo);
        return r;
      }),
    );

    socket.on('mesa:unirse', (datos, responder) =>
      manejar(responder, () => {
        const { codigo } = esquemaUnirse.parse(datos);
        const r = gestor.unirse({ id: socket.id, nombre: socket.data.nombre }, codigo);
        void socket.join(codigo);
        avisarMesa(codigo);
        return { codigo, asiento: r.asiento };
      }),
    );

    socket.on('mesa:salir', (responder) =>
      manejar(responder, () => {
        salirDeMesa(socket);
        return {};
      }),
    );

    socket.on('juego:accion', (datos, responder) =>
      manejar(responder, () => {
        const accion = esquemaAccion.parse(datos);
        const { mesa, manoTerminada } = gestor.accion(socket.id, accion);
        avisarMesa(mesa.codigo);
        if (manoTerminada && mesa.partida?.ganador === null) programarSiguienteMano(mesa.codigo);
        return {};
      }),
    );

    socket.on('disconnect', () => salirDeMesa(socket));
  });

  function salirDeMesa(socket: SocketJuego): void {
    const codigo = gestor.mesaDe(socket.id)?.codigo;
    if (!codigo) return;
    gestor.salir(socket.id);
    void socket.leave(codigo);
    avisarMesa(codigo);
  }

  await new Promise<void>((resolver) => http.listen(puerto, resolver));
  const puertoReal = (http.address() as AddressInfo).port;

  return {
    puerto: puertoReal,
    gestor,
    cerrar: async () => {
      for (const t of temporizadores) clearTimeout(t);
      await io.close(); // también cierra el servidor http
    },
  };
}

/**
 * Ejecuta el manejador y responde siempre con { ok: true, ... } o { ok: false, error }.
 * - Errores esperados (datos malos, jugada ilegal, mesa llena): se le explican al jugador.
 * - Errores inesperados (bugs): se registran y el jugador ve un mensaje genérico.
 */
function manejar<T extends object>(responder: unknown, fn: () => T): void {
  // Un cliente malicioso podría no mandar la función de respuesta.
  const responderSeguro = typeof responder === 'function' ? (responder as (r: Respuesta<T>) => void) : () => {};
  try {
    responderSeguro({ ok: true, ...fn() });
  } catch (e) {
    if (e instanceof ZodError) return responderSeguro({ ok: false, error: mensajeDeError(e) });
    if (e instanceof JugadaInvalida || e instanceof ErrorMesa) return responderSeguro({ ok: false, error: e.message });
    console.error('Error inesperado:', e);
    responderSeguro({ ok: false, error: 'Error interno del servidor.' });
  }
}
