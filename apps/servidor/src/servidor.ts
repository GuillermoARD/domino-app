/**
 * El servidor: API HTTP (Express) + tiempo real (Socket.IO) sobre el mismo puerto.
 *
 * Cada evento de Socket.IO sigue los mismos pasos:
 *   1. Validar los datos con Zod (no confiamos en el cliente).
 *   2. Pedirle al GestorMesas (partida) o al Banco (monedas) que haga el cambio.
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
import { JugadaInvalida, REGLAS_MODO, type Aleatorio, type ModoJuego } from '@domino/juego';
import type { BaseDatos } from './bd/conexion.js';
import type { Firmador } from './cuentas/tokens.js';
import { buscarUsuario, usuarioPublico } from './cuentas/usuarios.js';
import { ErrorParaUsuario } from './errores.js';
import {
  esquemaAccion,
  esquemaCola,
  esquemaConexion,
  esquemaContraIA,
  esquemaCrearMesa,
  esquemaUnirse,
  mensajeDeError,
} from './esquemas.js';
import { crearApiHttp } from './http.js';
import { ErrorMesa, GestorMesas } from './mesas.js';
import { Banco } from './monedas/banco.js';
import { buscarCiudad } from './progreso/ciudades.js';
import { ColasEmparejamiento, type EnCola } from './progreso/emparejamiento.js';
import { nivelDesdeXp } from './progreso/niveles.js';
import type { DatosSocket, EventosCliente, EventosServidor, Respuesta } from './protocolo.js';

export interface OpcionesServidor {
  bd: BaseDatos;
  firmador: Firmador;
  /** 0 = el sistema elige un puerto libre (útil en tests). */
  puerto?: number;
  /** Pausa entre una mano y la siguiente, para que se vean las fichas destapadas. */
  msEntreManos?: number;
  /** Tiempo para jugar antes de que el bot juegue por ti. */
  msPorTurno?: number;
  /** Cuánto "piensa" el bot cuando juega por alguien desconectado. */
  msBotDesconectado?: number;
  /** Cuánto "piensa" la IA en las mesas de práctica. */
  msBot?: number;
  /** Límite de intentos de login/registro (los tests lo suben). */
  limiteAcceso?: { maximo: number; ventanaMs: number };
  aleatorio?: Aleatorio;
}

export interface ServidorEnMarcha {
  puerto: number;
  gestor: GestorMesas;
  banco: Banco;
  cerrar: () => Promise<void>;
}

/** Reglas de las mesas por ciudad (todas iguales para que las colas no se dividan). */
const CONFIG_CIUDAD = { conRobo: false, puntosParaGanar: 200 } as const;

type SocketJuego = Socket<EventosCliente, EventosServidor, Record<string, never>, DatosSocket>;

/** Sala privada de un jugador: todas sus conexiones (si tiene la app abierta dos veces) están aquí. */
const salaJugador = (usuarioId: number | string) => `jugador:${usuarioId}`;

export async function iniciarServidor(opciones: OpcionesServidor): Promise<ServidorEnMarcha> {
  const {
    bd,
    firmador,
    puerto = 3000,
    msEntreManos = 4000,
    msPorTurno = 20_000,
    msBotDesconectado = 1500,
    msBot = 900,
    aleatorio,
  } = opciones;

  const gestor = new GestorMesas(aleatorio);
  const banco = new Banco(bd);
  const colas = new ColasEmparejamiento();
  const relojes = new Map<string, NodeJS.Timeout>();
  /** Cuántas conexiones abiertas tiene cada jugador. Solo se "desconecta" al llegar a 0. */
  const conexiones = new Map<number, number>();

  /** Manda al jugador su cuenta actualizada (monedas, nivel...). */
  function avisarCuenta(usuarioId: number): void {
    buscarUsuario(bd, usuarioId)
      .then((u) => {
        if (u) io.to(salaJugador(usuarioId)).emit('cuenta:actualizada', usuarioPublico(u));
      })
      .catch((e: unknown) => console.error('No se pudo leer la cuenta:', e));
  }

  const app = crearApiHttp({
    bd,
    banco,
    firmador,
    avisarCuenta,
    estaEnMesa: (usuarioId) => gestor.mesaDe(String(usuarioId)) !== null,
    ...(opciones.limiteAcceso ? { limiteAcceso: opciones.limiteAcceso } : {}),
  });
  const http = createServer(app);
  const io = new Server<EventosCliente, EventosServidor, Record<string, never>, DatosSocket>(http, {
    // La app móvil no necesita CORS; esto es para probar desde el navegador en desarrollo.
    cors: { origin: '*' },
  });

  // --- Middleware: se ejecuta UNA vez al conectar, antes de cualquier evento ---
  io.use(async (socket, next) => {
    const r = esquemaConexion.safeParse(socket.handshake.auth);
    if (!r.success) return next(new Error(mensajeDeError(r.error)));
    const usuarioId = await firmador.verificar(r.data.token);
    const usuario = usuarioId ? await buscarUsuario(bd, usuarioId) : null;
    if (!usuario) return next(new Error('Tu sesión venció. Inicia sesión otra vez.'));
    socket.data = { usuarioId: usuario.id, nombre: usuario.nombre };
    next();
  });

  // -------------------------------------------------------------------------
  // Avisos, cobros y reloj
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

  /** Llamar después de CUALQUIER cambio en una mesa: paga si terminó, reprograma su reloj y avisa a todos. */
  function huboCambio(codigo: string): void {
    pagarSiTermino(codigo);
    programarReloj(codigo);
    avisarMesa(codigo);
  }

  /** La mesa se llenó: cobrar las entradas (todas o ninguna) y repartir las fichas. */
  async function empezarPartida(codigo: string): Promise<void> {
    const mesa = gestor.buscar(codigo);
    if (!mesa) return;
    const jugadores = gestor.jugadoresSentados(mesa).map((j) => ({ ...j, usuarioId: Number(j.id) }));
    try {
      const { partidaId } = await banco.cobrarEntradas(codigo, mesa.config.modo, mesa.apuesta, jugadores, mesa.ciudad);
      gestor.empezar(codigo, partidaId);
      if (mesa.apuesta > 0) for (const j of jugadores) avisarCuenta(j.usuarioId);
    } catch (e) {
      gestor.cancelarInicio(codigo);
      throw e;
    }
  }

  function pagarSiTermino(codigo: string): void {
    const mesa = gestor.buscar(codigo);
    // marcarPagada devuelve true una sola vez: imposible pagar dos veces.
    if (!mesa?.partida || mesa.partida.ganador === null || !gestor.marcarPagada(codigo)) return;
    if (mesa.partidaId === null) return; // contra la IA: no hay nada que pagar
    const jugadores = gestor.jugadoresSentados(mesa);
    banco
      .pagarPremio(mesa.partidaId, mesa.partida.ganador)
      .then(() => {
        // Todos ganaron experiencia, y los ganadores además monedas.
        for (const j of jugadores) avisarCuenta(Number(j.id));
      })
      .catch((e: unknown) => console.error(`No se pudo pagar el premio de la mesa ${codigo}:`, e));
  }

  async function exigirSaldo(usuarioId: number, apuesta: number): Promise<void> {
    if (apuesta > 0 && (await banco.saldo(usuarioId)) < apuesta) {
      throw new ErrorParaUsuario(`Necesitas ${apuesta} monedas para entrar a esta mesa.`, 409);
    }
  }

  /** Avisa a todos los que esperan en una cola cuántos son. */
  function avisarCola(ciudad: string, modo: ModoJuego): void {
    const esperando = colas.esperando(ciudad, modo);
    for (const j of esperando) {
      io.to(salaJugador(j.id)).emit('cola:estado', {
        ciudad,
        modo,
        esperando: esperando.length,
        necesarios: REGLAS_MODO[modo].jugadores,
      });
    }
  }

  /** Saca a alguien de la cola (si estaba) y avisa a los que siguen esperando. */
  function sacarDeCola(jugadorId: string): void {
    const donde = colas.salir(jugadorId);
    if (!donde) return;
    io.to(salaJugador(jugadorId)).emit('cola:estado', null);
    avisarCola(donde.ciudad, donde.modo);
  }

  /** Se juntaron suficientes jugadores en una cola: mesa, cobro y a jugar. */
  async function armarMesaDeCiudad(grupo: readonly EnCola[], ciudadId: string, modo: ModoJuego): Promise<void> {
    const ciudad = buscarCiudad(ciudadId)!;
    for (const j of grupo) io.to(salaJugador(j.id)).emit('cola:estado', null);
    const codigo = gestor.crearMesaLlena(grupo, modo, CONFIG_CIUDAD, { apuesta: ciudad.entrada, ciudad: ciudad.nombre });
    for (const j of grupo) io.in(salaJugador(j.id)).socketsJoin(codigo);
    try {
      await empezarPartida(codigo);
    } catch (e) {
      // Raro (el saldo se revisó al entrar a la cola): deshacemos la mesa.
      for (const j of grupo) {
        gestor.salir(j.id);
        io.in(salaJugador(j.id)).socketsLeave(codigo);
      }
      throw e;
    }
    huboCambio(codigo);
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
    const espera = turno.esBot ? msBot : turno.conectado ? msPorTurno : msBotDesconectado;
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

  io.on('connection', async (socket: SocketJuego) => {
    const { usuarioId, nombre } = socket.data;
    const jugadorId = String(usuarioId); // el GestorMesas usa ids de texto
    void socket.join(salaJugador(usuarioId));
    conexiones.set(usuarioId, (conexiones.get(usuarioId) ?? 0) + 1);

    const jugador = () => ({ id: jugadorId, nombre });

    socket.on('cola:entrar', (datos, responder) =>
      manejar(responder, async () => {
        const { ciudad: ciudadId, modo } = esquemaCola.parse(datos);
        const ciudad = buscarCiudad(ciudadId);
        if (!ciudad) throw new ErrorParaUsuario('Esa ciudad no existe.');
        if (gestor.mesaDe(jugadorId)) throw new ErrorMesa('Ya estás en una mesa.');
        const usuario = await buscarUsuario(bd, usuarioId);
        if (!usuario || nivelDesdeXp(usuario.xp) < ciudad.nivelMinimo) {
          throw new ErrorParaUsuario(`${ciudad.nombre} se desbloquea en el nivel ${ciudad.nivelMinimo}.`, 403);
        }
        await exigirSaldo(usuarioId, ciudad.entrada);

        const grupo = colas.entrar({ id: jugadorId, nombre }, ciudad.id, modo);
        if (grupo) await armarMesaDeCiudad(grupo, ciudad.id, modo);
        else avisarCola(ciudad.id, modo);
        return {};
      }),
    );

    socket.on('cola:salir', (responder) =>
      manejar(responder, async () => {
        sacarDeCola(jugadorId);
        return {};
      }),
    );

    socket.on('mesa:contraIA', (datos, responder) =>
      manejar(responder, async () => {
        const { modo, ...opcionesConfig } = esquemaContraIA.parse(datos);
        sacarDeCola(jugadorId);
        const codigo = gestor.crearMesaLlena([{ id: jugadorId, nombre }], modo, opcionesConfig, { contraIA: true });
        gestor.empezar(codigo); // sin cobro: es de práctica
        void socket.join(codigo);
        huboCambio(codigo);
        return { codigo };
      }),
    );

    socket.on('mesa:crear', (datos, responder) =>
      manejar(responder, async () => {
        const { modo, apuesta = 0, ...opcionesConfig } = esquemaCrearMesa.parse(datos);
        sacarDeCola(jugadorId);
        await exigirSaldo(usuarioId, apuesta);
        const r = gestor.crearMesa(jugador(), modo, opcionesConfig, apuesta);
        void socket.join(r.codigo);
        huboCambio(r.codigo);
        return r;
      }),
    );

    socket.on('mesa:unirse', (datos, responder) =>
      manejar(responder, async () => {
        const { codigo } = esquemaUnirse.parse(datos);
        sacarDeCola(jugadorId);
        const mesa = gestor.buscar(codigo);
        if (mesa) await exigirSaldo(usuarioId, mesa.apuesta);
        const r = gestor.unirse(jugador(), codigo);
        void socket.join(codigo);
        if (r.llena) {
          try {
            await empezarPartida(codigo);
          } catch (e) {
            // No se pudo cobrar (raro: revisamos el saldo al entrar). El que acaba de entrar sale.
            gestor.salir(jugadorId);
            void socket.leave(codigo);
            huboCambio(codigo);
            throw e;
          }
        }
        huboCambio(codigo);
        return { codigo, asiento: r.asiento };
      }),
    );

    socket.on('mesa:salir', (responder) =>
      manejar(responder, async () => {
        const codigo = gestor.mesaDe(jugadorId)?.codigo;
        if (!codigo) throw new ErrorMesa('No estás en ninguna mesa.');
        gestor.salir(jugadorId);
        // Sacamos de la sala TODAS sus conexiones, no solo esta.
        io.in(salaJugador(usuarioId)).socketsLeave(codigo);
        huboCambio(codigo);
        return {};
      }),
    );

    socket.on('juego:accion', (datos, responder) =>
      manejar(responder, async () => {
        const accion = esquemaAccion.parse(datos);
        const { mesa } = gestor.accion(jugadorId, accion);
        huboCambio(mesa.codigo);
        return {};
      }),
    );

    socket.on('disconnect', () => {
      const quedan = (conexiones.get(usuarioId) ?? 1) - 1;
      if (quedan > 0) {
        conexiones.set(usuarioId, quedan);
        return; // todavía tiene otra conexión abierta
      }
      conexiones.delete(usuarioId);
      sacarDeCola(jugadorId); // nadie quiere que le armen una mesa con alguien que ya no está
      const codigo = gestor.mesaDe(jugadorId)?.codigo;
      if (!codigo) return;
      gestor.desconectar(jugadorId);
      huboCambio(codigo);
    });

    // ¿Volvió alguien que estaba en una partida? Le devolvemos su asiento.
    const mesa = gestor.reconectar(jugadorId);
    if (mesa) {
      void socket.join(mesa.codigo);
      huboCambio(mesa.codigo);
    }
    const usuario = await buscarUsuario(bd, usuarioId);
    if (!usuario) return void socket.disconnect(true);
    socket.emit('sesion:iniciada', { jugadorId, usuario: usuarioPublico(usuario), reconectado: mesa !== null });
  });

  await new Promise<void>((resolver) => http.listen(puerto, resolver));
  const puertoReal = (http.address() as AddressInfo).port;

  return {
    puerto: puertoReal,
    gestor,
    banco,
    cerrar: async () => {
      for (const t of relojes.values()) clearTimeout(t);
      relojes.clear();
      await io.close(); // también cierra el servidor http
    },
  };
}

/**
 * Ejecuta el manejador y responde siempre con { ok: true, ... } o { ok: false, error }.
 * - Errores esperados (datos malos, jugada ilegal, mesa llena, sin monedas): se le explican al jugador.
 * - Errores inesperados (bugs): se registran y el jugador ve un mensaje genérico.
 */
async function manejar<T extends object>(responder: unknown, fn: () => Promise<T>): Promise<void> {
  // Un cliente malicioso podría no mandar la función de respuesta.
  const responderSeguro = typeof responder === 'function' ? (responder as (r: Respuesta<T>) => void) : () => {};
  try {
    responderSeguro({ ok: true, ...(await fn()) });
  } catch (e) {
    if (e instanceof ZodError) return responderSeguro({ ok: false, error: mensajeDeError(e) });
    if (e instanceof JugadaInvalida || e instanceof ErrorParaUsuario) return responderSeguro({ ok: false, error: e.message });
    console.error('Error inesperado:', e);
    responderSeguro({ ok: false, error: 'Error interno del servidor.' });
  }
}
