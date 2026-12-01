/**
 * El gestor de mesas: quién está sentado dónde y el estado de cada partida.
 *
 * Esta clase NO sabe nada de sockets. Recibe "el jugador X quiere hacer Y" y
 * devuelve resultados o lanza errores. Así se puede testear sin red, y si un
 * día cambiamos Socket.IO por otra cosa, esta parte no se toca.
 *
 * Por ahora todo vive en memoria (un Map). Si el servidor se reinicia, las
 * mesas se pierden. Cuando agreguemos PostgreSQL guardaremos lo importante
 * (monedas, resultados); las partidas en curso seguirán en memoria, que es lo normal.
 */
import {
  accionEnPartida,
  aleatorioSeguro,
  elegirAccion,
  crearConfig,
  equipoDe,
  iniciarPartida,
  REGLAS_MODO,
  siguienteMano,
  vistaJugador,
  type Accion,
  type Aleatorio,
  type ConfigPartida,
  type EstadoPartida,
  type OpcionesConfig,
  type ModoJuego,
} from '@domino/juego';
import { ErrorParaUsuario } from './errores.js';
import type { EstadoMesa, EstadoParaJugador, InfoMesa } from './protocolo.js';

/** Errores "normales" (mesa llena, código malo...). Se muestran al jugador tal cual. */
export class ErrorMesa extends ErrorParaUsuario {
  override name = 'ErrorMesa';
}

export interface Jugador {
  /** El id del usuario en la base de datos (como texto). */
  readonly id: string;
  readonly nombre: string;
}

interface Sentado extends Jugador {
  conectado: boolean;
  /** Asiento de la IA: nunca se conecta, siempre juega el bot. */
  esBot?: boolean;
}

/** Nombres de los rivales de la IA (como en el diseño). */
const NOMBRES_BOTS = ['José', 'María', 'Kelvin', 'Yokasta'];

interface Mesa {
  readonly codigo: string;
  readonly config: ConfigPartida;
  readonly asientos: (Sentado | null)[];
  /** Monedas que paga cada jugador al empezar. */
  readonly apuesta: number;
  /** Nombre de la ciudad (mesas de emparejamiento automático) o null. */
  readonly ciudad: string | null;
  readonly contraIA: boolean;
  partida: EstadoPartida | null;
  /**
   * true desde que la mesa se llena hasta que se cobran las entradas (es una operación
   * en la base de datos y tarda un poco). Mientras tanto nadie puede entrar ni liberar su asiento.
   */
  empezando: boolean;
  /** Id de la partida en la base de datos (para pagar el premio al final). */
  partidaId: number | null;
  /** Para no pagar el premio dos veces. */
  pagada: boolean;
  version: number;
  /** Cuándo se acaba el turno actual (lo pone el reloj del servidor). */
  turnoVence: number | null;
}

/** Sin letras que se confunden (I, L, O) ni números parecidos (0, 1). */
const ALFABETO_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export class GestorMesas {
  private readonly mesas = new Map<string, Mesa>();
  /** Para encontrar rápido la mesa de un jugador. */
  private readonly mesaDeJugador = new Map<string, string>();

  constructor(private readonly aleatorio: Aleatorio = aleatorioSeguro) {}

  crearMesa(jugador: Jugador, modo: ModoJuego, opciones: OpcionesConfig, apuesta = 0): { codigo: string; asiento: number } {
    this.exigirQueNoEsteEnMesa(jugador.id);
    let config: ConfigPartida;
    try {
      config = crearConfig(modo, opciones);
    } catch (e) {
      throw new ErrorMesa((e as Error).message);
    }

    const codigo = this.codigoNuevo();
    const asientos: (Sentado | null)[] = Array.from({ length: REGLAS_MODO[modo].jugadores }, () => null);
    asientos[0] = { ...jugador, conectado: true };

    this.mesas.set(codigo, {
      codigo,
      config,
      asientos,
      apuesta,
      ciudad: null,
      contraIA: false,
      partida: null,
      empezando: false,
      partidaId: null,
      pagada: false,
      version: 0,
      turnoVence: null,
    });
    this.mesaDeJugador.set(jugador.id, codigo);
    return { codigo, asiento: 0 };
  }

  /**
   * Crea una mesa YA LLENA (queda `empezando`; falta cobrar y llamar a `empezar`).
   * - Mesas de ciudad: todos los jugadores salen de la cola de emparejamiento.
   * - Contra la IA: un jugador y el resto de asientos son bots.
   */
  crearMesaLlena(
    jugadores: readonly Jugador[],
    modo: ModoJuego,
    opciones: OpcionesConfig,
    extra: { apuesta?: number; ciudad?: string | null; contraIA?: boolean } = {},
  ): string {
    for (const j of jugadores) this.exigirQueNoEsteEnMesa(j.id);
    const config = crearConfig(modo, opciones);
    const total = REGLAS_MODO[modo].jugadores;
    const contraIA = extra.contraIA ?? false;
    if (!contraIA && jugadores.length !== total) throw new Error(`Hacen falta ${total} jugadores.`);

    const asientos: (Sentado | null)[] = Array.from({ length: total }, (_, i) => {
      const j = jugadores[i];
      if (j) return { ...j, conectado: true };
      return { id: `bot-${i}`, nombre: NOMBRES_BOTS[i - 1] ?? `Bot ${i}`, conectado: false, esBot: true };
    });

    const codigo = this.codigoNuevo();
    this.mesas.set(codigo, {
      codigo,
      config,
      asientos,
      apuesta: extra.apuesta ?? 0,
      ciudad: extra.ciudad ?? null,
      contraIA,
      partida: null,
      empezando: true,
      partidaId: null,
      pagada: false,
      version: 0,
      turnoVence: null,
    });
    for (const j of jugadores) this.mesaDeJugador.set(j.id, codigo);
    return codigo;
  }

  /**
   * Se sienta en el primer asiento libre. Si con él la mesa se llena, devuelve
   * `llena: true`: entonces hay que cobrar las entradas y llamar a `empezar`.
   */
  unirse(jugador: Jugador, codigo: string): { asiento: number; llena: boolean } {
    this.exigirQueNoEsteEnMesa(jugador.id);
    const mesa = this.mesas.get(codigo);
    if (!mesa) throw new ErrorMesa('No existe una mesa con ese código.');
    if (mesa.partida || mesa.empezando) throw new ErrorMesa('Esa partida ya empezó.');

    const asiento = mesa.asientos.indexOf(null);
    if (asiento === -1) throw new ErrorMesa('La mesa está llena.');

    mesa.asientos[asiento] = { ...jugador, conectado: true };
    this.mesaDeJugador.set(jugador.id, codigo);

    const llena = !mesa.asientos.includes(null);
    if (llena) mesa.empezando = true;
    mesa.version++;
    return { asiento, llena };
  }

  /** Las entradas ya se cobraron: se reparten las fichas. */
  empezar(codigo: string, partidaId: number | null = null): void {
    const mesa = this.mesas.get(codigo);
    if (!mesa || !mesa.empezando) throw new Error(`La mesa ${codigo} no estaba lista para empezar.`);
    mesa.partida = iniciarPartida(mesa.config, this.aleatorio);
    mesa.partidaId = partidaId;
    mesa.empezando = false;
    mesa.version++;
  }

  /** No se pudo cobrar: la mesa vuelve a esperar jugadores. */
  cancelarInicio(codigo: string): void {
    const mesa = this.mesas.get(codigo);
    if (mesa) mesa.empezando = false;
  }

  /** Para cobrar las entradas: quién está sentado, en qué asiento y equipo. */
  jugadoresSentados(mesa: Mesa): { id: string; nombre: string; asiento: number; equipo: number }[] {
    return mesa.asientos.flatMap((s, asiento) =>
      s && !s.esBot ? [{ id: s.id, nombre: s.nombre, asiento, equipo: equipoDe(mesa.config.modo, asiento) }] : [],
    );
  }

  /** Devuelve true SOLO la primera vez que se llama para una partida terminada. */
  marcarPagada(codigo: string): boolean {
    const mesa = this.mesas.get(codigo);
    if (!mesa?.partida || mesa.partida.ganador === null || mesa.pagada) return false;
    mesa.pagada = true;
    return true;
  }

  /**
   * El jugador se VA a propósito (botón "salir").
   * - Si la partida no ha empezado, libera el asiento.
   * - Si está jugando, abandona: el bot juega por él hasta el final y no puede volver.
   * Devuelve la mesa si sigue existiendo, para avisar a los demás.
   */
  salir(jugadorId: string): Mesa | null {
    const mesa = this.mesaDe(jugadorId);
    if (!mesa) return null;
    this.mesaDeJugador.delete(jugadorId);

    // Contra la IA no hay nada en juego: si te vas, la mesa se borra.
    if (mesa.contraIA) {
      this.borrarMesa(mesa);
      return null;
    }

    const asiento = this.asientoDe(mesa, jugadorId);
    if (!mesa.partida && !mesa.empezando) {
      mesa.asientos[asiento] = null;
    } else {
      mesa.asientos[asiento]!.conectado = false;
    }
    mesa.version++;
    return this.borrarSiNoQuedaNadie(mesa) ? null : mesa;
  }

  /**
   * Se le cayó la conexión (no es lo mismo que salir).
   * - Antes de empezar: libera el asiento (así nadie se queda esperando a un fantasma).
   * - Jugando: guarda su asiento para que pueda volver; mientras, juega el bot.
   */
  desconectar(jugadorId: string): Mesa | null {
    const mesa = this.mesaDe(jugadorId);
    if (!mesa) return null;
    if (!mesa.partida && !mesa.empezando) return this.salir(jugadorId);

    mesa.asientos[this.asientoDe(mesa, jugadorId)]!.conectado = false;
    mesa.version++;
    return this.borrarSiNoQuedaNadie(mesa) ? null : mesa;
  }

  /** Volvió (con su token): recupera su asiento. Devuelve su mesa o null si no tenía. */
  reconectar(jugadorId: string): Mesa | null {
    const mesa = this.mesaDe(jugadorId);
    if (!mesa) return null;
    mesa.asientos[this.asientoDe(mesa, jugadorId)]!.conectado = true;
    mesa.version++;
    return mesa;
  }

  /**
   * Borra la mesa si ya no hay nadie conectado y no hay nada que terminar.
   * Si la partida va por la mitad, NO se borra: los bots la terminan
   * (con monedas en juego, el resultado tiene que quedar decidido).
   */
  borrarSiNoQuedaNadie(mesa: Mesa): boolean {
    const nadie = mesa.asientos.every((s) => !s?.conectado);
    const enCurso = mesa.empezando || (mesa.partida !== null && mesa.partida.ganador === null);
    if (nadie && !enCurso) {
      this.borrarMesa(mesa);
      return true;
    }
    return false;
  }

  /**
   * Aplica una jugada. La validación de verdad la hace @domino/juego:
   * si es ilegal lanza JugadaInvalida y no cambia nada.
   */
  accion(jugadorId: string, accion: Accion): { mesa: Mesa; manoTerminada: boolean } {
    const mesa = this.mesaDe(jugadorId);
    if (!mesa) throw new ErrorMesa('No estás en ninguna mesa.');
    if (!mesa.partida) throw new ErrorMesa('La partida todavía no ha empezado.');

    const asiento = this.asientoDe(mesa, jugadorId);
    mesa.partida = accionEnPartida(mesa.partida, asiento, accion);
    mesa.version++;
    return { mesa, manoTerminada: mesa.partida.mano.resultado !== null };
  }

  /** De quién es el turno ahora, o null si no se está jugando una mano. */
  turno(codigo: string): { asiento: number; conectado: boolean; esBot: boolean } | null {
    const mano = this.mesas.get(codigo)?.partida?.mano;
    if (!mano || mano.resultado) return null;
    const sentado = this.mesas.get(codigo)!.asientos[mano.turno];
    return { asiento: mano.turno, conectado: sentado?.conectado ?? false, esBot: sentado?.esBot ?? false };
  }

  /** El bot juega por el jugador de turno (se acabó su tiempo o está desconectado). */
  jugarAutomatico(codigo: string): boolean {
    const mesa = this.mesas.get(codigo);
    const partida = mesa?.partida;
    if (!mesa || !partida || partida.mano.resultado || partida.ganador !== null) return false;
    const turno = partida.mano.turno;
    // El bot decide con la MISMA vista que vería el jugador: no hace trampa.
    const accion = elegirAccion(vistaJugador(partida.mano, turno));
    mesa.partida = accionEnPartida(partida, turno, accion);
    mesa.version++;
    return true;
  }

  fijarTurnoVence(codigo: string, momento: number | null): void {
    const mesa = this.mesas.get(codigo);
    if (mesa) mesa.turnoVence = momento;
  }

  /** Reparte la siguiente mano si toca. Devuelve false si no había nada que hacer. */
  siguienteMano(codigo: string): boolean {
    const mesa = this.mesas.get(codigo);
    const partida = mesa?.partida;
    if (!mesa || !partida || !partida.mano.resultado || partida.ganador !== null) return false;
    mesa.partida = siguienteMano(partida, this.aleatorio);
    mesa.version++;
    return true;
  }

  // -------------------------------------------------------------------------
  // Consultas
  // -------------------------------------------------------------------------

  buscar(codigo: string): Mesa | null {
    return this.mesas.get(codigo) ?? null;
  }

  mesaDe(jugadorId: string): Mesa | null {
    const codigo = this.mesaDeJugador.get(jugadorId);
    return codigo ? (this.mesas.get(codigo) ?? null) : null;
  }

  /** Jugadores conectados con su asiento (para mandarle a cada uno su estado). */
  conectados(mesa: Mesa): { id: string; asiento: number }[] {
    return mesa.asientos.flatMap((s, asiento) => (s?.conectado ? [{ id: s.id, asiento }] : []));
  }

  infoMesa(mesa: Mesa): InfoMesa {
    return {
      codigo: mesa.codigo,
      config: mesa.config,
      apuesta: mesa.apuesta,
      asientos: mesa.asientos.map((s, asiento) =>
        s ? { nombre: s.nombre, asiento, conectado: s.conectado, esBot: s.esBot ?? false } : null,
      ),
      estado: estadoDe(mesa),
      ciudad: mesa.ciudad,
      contraIA: mesa.contraIA,
    };
  }

  /** El estado que ve UN jugador. Nunca incluye las fichas de los demás (lo garantiza vistaJugador). */
  estadoParaJugador(mesa: Mesa, asiento: number): EstadoParaJugador {
    const partida = mesa.partida;
    if (!partida) throw new Error('La partida no ha empezado.');
    return {
      version: mesa.version,
      mesa: this.infoMesa(mesa),
      vista: vistaJugador(partida.mano, asiento),
      miEquipo: equipoDe(mesa.config.modo, asiento),
      puntos: partida.puntos,
      ultimoConteo: partida.mano.resultado ? (partida.manosTerminadas.at(-1) ?? null) : null,
      ganador: partida.ganador,
      turnoVence: mesa.turnoVence,
      horaServidor: Date.now(),
    };
  }

  get cantidadMesas(): number {
    return this.mesas.size;
  }

  // -------------------------------------------------------------------------
  // Privados
  // -------------------------------------------------------------------------

  private exigirQueNoEsteEnMesa(jugadorId: string): void {
    if (this.mesaDeJugador.has(jugadorId)) throw new ErrorMesa('Ya estás en una mesa. Sal de ella primero.');
  }

  private asientoDe(mesa: Mesa, jugadorId: string): number {
    const asiento = mesa.asientos.findIndex((s) => s?.id === jugadorId);
    if (asiento === -1) throw new Error('El jugador no está sentado en su mesa.');
    return asiento;
  }

  private borrarMesa(mesa: Mesa): void {
    this.mesas.delete(mesa.codigo);
    for (const s of mesa.asientos) if (s) this.mesaDeJugador.delete(s.id);
  }

  private codigoNuevo(): string {
    for (;;) {
      let codigo = '';
      for (let i = 0; i < 6; i++) codigo += ALFABETO_CODIGO[this.aleatorio(ALFABETO_CODIGO.length)];
      if (!this.mesas.has(codigo)) return codigo;
    }
  }
}

function estadoDe(mesa: Mesa): EstadoMesa {
  if (!mesa.partida) return 'esperando';
  return mesa.partida.ganador === null ? 'jugando' : 'terminada';
}
