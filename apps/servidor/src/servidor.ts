/**
 * La capa de red: conecta Socket.IO con el GestorMesas.
 *
 * Cada evento sigue los mismos pasos:
 *   1. Validar los datos con Zod (no confiamos en el cliente).
 *   2. Pedirle al GestorMesas que haga el cambio (la lógica de verdad).
 *   3. Responder al que preguntó (ok / error) y avisar a los demás jugadores.
 *
 * Además, cada mesa tiene UN reloj que decide qué pasa si nadie hace nada:
 *   - Mano en juego, jugador conectado     → a los `msPorTurno`, el bot juega por él.
 *   - Mano en juego, jugador desconectado  → a los `msBotDesconectado`, juega el bot.
 *   - Mano terminada                       → a los `msEntreManos`, se reparte otra.
 * Después de CADA cambio se cancela el reloj y se programa de nuevo (`huboCambio`).
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server, type Socket } from 'socket.io';
import { ZodError } from 'zod';
import { JugadaInvalida, type Aleatorio } from '@domino/juego';
import { esquemaAccion, esquemaConexion, esquemaCrearMesa, esquemaUnirse, mensajeDeError } from './esquemas.js';
import { ErrorMesa, GestorMesas } from './mesas.js';
import { Sesiones } from './sesiones.js';
import type { DatosSocket, EventosCliente, EventosServidor, Respuesta } from './protocolo.js';

export interface OpcionesServidor {
  /** 0 = el sistema elige un puerto libre (útil en tests). */
  puerto?: number;
  /** Pausa entre una mano y la siguiente, para que se vean las fichas destapadas. */
  msEntreManos?: number;
  /** Tiempo para jugar antes de que el bot juegue por ti. */
  msPorTurno?: number;
  /** Cuánto "piensa" el bot cuando juega por alguien desconectado. */
  msBotDesconectado?: number;
  aleatorio?: Aleatorio;
}

export interface ServidorEnMarcha {
  puerto: number;
  gestor: GestorMesas;
  cerrar: () => Promise<void>;
}

type SocketJuego = Socket<EventosCliente, EventosServidor, Record<string, never>, DatosSocket>;

/** Sala privada de un jugador: todas sus conexiones (si tiene la app abierta dos veces) están aquí. */
const salaJugador = (jugadorId: string) => `jugador:${jugadorId}`;

export async function iniciarServidor(opciones: OpcionesServidor = {}): Promise<ServidorEnMarcha> {
  const {
    puerto = 3000,
    msEntreManos = 4000,
    msPorTurno = 20_000,
    msBotDesconectado = 1500,
    aleatorio,
  } = opciones;

  const gestor = new GestorMesas(aleatorio);
  const sesiones = new Sesiones();
  const relojes = new Map<string, NodeJS.Timeout>();
  /** Cuántas conexiones abiertas tiene cada jugador. Solo se "desconecta" al llegar a 0. */
  const conexiones = new Map<string, number>();

  const http = createServer();
  const io = new Server<EventosCliente, EventosServidor, Record<string, never>, DatosSocket>(http, {
    // La app móvil no necesita CORS; esto es para probar desde el navegador en desarrollo.
    cors: { origin: '*' },
  });

  // --- Middleware: se ejecuta UNA vez al conectar, antes de cualquier evento ---
  io.use((socket, next) => {
    const r = esquemaConexion.safeParse(socket.handshake.auth);
    if (!r.success) return next(new Error(mensajeDeError(r.error)));
    // Con el token recuperamos la sesión anterior; sin token (o uno desconocido), sesión nueva.
    const { sesion, reconectado } = sesiones.abrir(r.data.nombre, r.data.token);
    socket.data = { jugadorId: sesion.jugadorId, nombre: sesion.nombre, token: sesion.token, reconectado };
    next();
  });

  // -------------------------------------------------------------------------
  // Avisos y reloj
  // -------------------------------------------------------------------------

  /** Manda a cada jugador conectado SU estado (cada uno ve cosas distintas). */
  function avisarMesa(codigo: string): void {
    const mesa = gestor.buscar(codigo);
    if (!mesa) return; // la mesa ya se borró
    io.to(codigo).emit('mesa:actualizada', gestor.infoMesa(mesa));
    if (!mesa.partida) return;
    for (const { id, asiento } of gestor.conectados(mesa)) {
      io.to(salaJugador(id)).emit('partida:estado', gestor.estadoParaJugador(mesa, asiento));
    }
  }

  /** Llamar después de CUALQUIER cambio en una mesa: reprograma su reloj y avisa a todos. */
  function huboCambio(codigo: string): void {
    programarReloj(codigo);
    avisarMesa(codigo);
  }

  function programarReloj(codigo: string): void {
    clearTimeout(relojes.get(codigo));
    relojes.delete(codigo);
    gestor.fijarTurnoVence(codigo, null);

    const mesa = gestor.buscar(codigo);
    const partida = mesa?.partida;
    if (!mesa || !partida) return;

    if (partida.ganador !== null) {
      gestor.borrarSiNoQuedaNadie(mesa);
      return;
    }

    if (partida.mano.resultado) {
      poner(codigo, msEntreManos, () => gestor.siguienteMano(codigo));
      return;
    }

    const turno = gestor.turno(codigo);
    if (!turno) return;
    const espera = turno.conectado ? msPorTurno : msBotDesconectado;
    // Solo mostramos la cuenta regresiva si es una persona la que está pensando.
    if (turno.conectado) gestor.fijarTurnoVence(codigo, Date.now() + espera);
    poner(codigo, espera, () => gestor.jugarAutomatico(codigo));
  }

  /** Programa `accion` para dentro de `ms`; si cambió algo, avisa (lo que reprograma el reloj). */
  function poner(codigo: string, ms: number, accion: () => boolean): void {
    const t = setTimeout(() => {
      relojes.delete(codigo);
      try {
        if (accion()) huboCambio(codigo);
      } catch (e) {
        console.error(`Error en el reloj de la mesa ${codigo}:`, e);
      }
    }, ms);
    relojes.set(codigo, t);
  }

  // -------------------------------------------------------------------------
  // Conexiones
  // -------------------------------------------------------------------------

  io.on('connection', (socket: SocketJuego) => {
    const { jugadorId, nombre, token, reconectado } = socket.data;
    void socket.join(salaJugador(jugadorId));
    conexiones.set(jugadorId, (conexiones.get(jugadorId) ?? 0) + 1);

    socket.emit('sesion:iniciada', { jugadorId, nombre, token, reconectado });

    // ¿Volvió alguien que estaba en una partida? Le devolvemos su asiento.
    const mesa = gestor.reconectar(jugadorId);
    if (mesa) {
      void socket.join(mesa.codigo);
      huboCambio(mesa.codigo);
    }

    const jugador = () => ({ id: jugadorId, nombre });

    socket.on('mesa:crear', (datos, responder) =>
      manejar(responder, () => {
        const { modo, ...opcionesConfig } = esquemaCrearMesa.parse(datos);
        const r = gestor.crearMesa(jugador(), modo, opcionesConfig);
        void socket.join(r.codigo);
        huboCambio(r.codigo);
        return r;
      }),
    );

    socket.on('mesa:unirse', (datos, responder) =>
      manejar(responder, () => {
        const { codigo } = esquemaUnirse.parse(datos);
        const r = gestor.unirse(jugador(), codigo);
        void socket.join(codigo);
        huboCambio(codigo);
        return { codigo, asiento: r.asiento };
      }),
    );

    socket.on('mesa:salir', (responder) =>
      manejar(responder, () => {
        const codigo = gestor.mesaDe(jugadorId)?.codigo;
        if (!codigo) throw new ErrorMesa('No estás en ninguna mesa.');
        gestor.salir(jugadorId);
        // Sacamos de la sala TODAS sus conexiones, no solo esta.
        io.in(salaJugador(jugadorId)).socketsLeave(codigo);
        huboCambio(codigo);
        return {};
      }),
    );

    socket.on('juego:accion', (datos, responder) =>
      manejar(responder, () => {
        const accion = esquemaAccion.parse(datos);
        const { mesa } = gestor.accion(jugadorId, accion);
        huboCambio(mesa.codigo);
        return {};
      }),
    );

    socket.on('disconnect', () => {
      const quedan = (conexiones.get(jugadorId) ?? 1) - 1;
      if (quedan > 0) {
        conexiones.set(jugadorId, quedan);
        return; // todavía tiene otra conexión abierta
      }
      conexiones.delete(jugadorId);
      const codigo = gestor.mesaDe(jugadorId)?.codigo;
      if (!codigo) return;
      gestor.desconectar(jugadorId);
      huboCambio(codigo);
    });
  });

  await new Promise<void>((resolver) => http.listen(puerto, resolver));
  const puertoReal = (http.address() as AddressInfo).port;

  return {
    puerto: puertoReal,
    gestor,
    cerrar: async () => {
      for (const t of relojes.values()) clearTimeout(t);
      relojes.clear();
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
