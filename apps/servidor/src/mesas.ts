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
import type { EstadoMesa, EstadoParaJugador, InfoMesa } from './protocolo.js';

/** Errores "normales" (mesa llena, código malo...). Se muestran al jugador tal cual. */
export class ErrorMesa extends Error {
  override name = 'ErrorMesa';
}

export interface Jugador {
  /** Por ahora es el id de la conexión. Con cuentas de usuario será el id de la base de datos. */
  readonly id: string;
  readonly nombre: string;
}

interface Sentado extends Jugador {
  conectado: boolean;
}

interface Mesa {
  readonly codigo: string;
  readonly config: ConfigPartida;
  readonly asientos: (Sentado | null)[];
  partida: EstadoPartida | null;
  version: number;
}

/** Sin letras que se confunden (I, L, O) ni números parecidos (0, 1). */
const ALFABETO_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export class GestorMesas {
  private readonly mesas = new Map<string, Mesa>();
  /** Para encontrar rápido la mesa de un jugador. */
  private readonly mesaDeJugador = new Map<string, string>();

  constructor(private readonly aleatorio: Aleatorio = aleatorioSeguro) {}

  crearMesa(jugador: Jugador, modo: ModoJuego, opciones: OpcionesConfig): { codigo: string; asiento: number } {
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

    this.mesas.set(codigo, { codigo, config, asientos, partida: null, version: 0 });
    this.mesaDeJugador.set(jugador.id, codigo);
    return { codigo, asiento: 0 };
  }

  /** Se sienta en el primer asiento libre. Si la mesa se llena, empieza la partida. */
  unirse(jugador: Jugador, codigo: string): { asiento: number; empezo: boolean } {
    this.exigirQueNoEsteEnMesa(jugador.id);
    const mesa = this.mesas.get(codigo);
    if (!mesa) throw new ErrorMesa('No existe una mesa con ese código.');
    if (mesa.partida) throw new ErrorMesa('Esa partida ya empezó.');

    const asiento = mesa.asientos.indexOf(null);
    if (asiento === -1) throw new ErrorMesa('La mesa está llena.');

    mesa.asientos[asiento] = { ...jugador, conectado: true };
    this.mesaDeJugador.set(jugador.id, codigo);

    const empezo = !mesa.asientos.includes(null);
    if (empezo) mesa.partida = iniciarPartida(mesa.config, this.aleatorio);
    mesa.version++;
    return { asiento, empezo };
  }

  /**
   * El jugador se va (o se desconectó).
   * - Si la partida no ha empezado, libera el asiento.
   * - Si está jugando, queda como desconectado (más adelante: un bot juega por él).
   * - Si ya no queda nadie conectado, la mesa se borra.
   * Devuelve la mesa si sigue existiendo, para avisar a los demás.
   */
  salir(jugadorId: string): Mesa | null {
    const mesa = this.mesaDe(jugadorId);
    if (!mesa) return null;
    this.mesaDeJugador.delete(jugadorId);

    const asiento = mesa.asientos.findIndex((s) => s?.id === jugadorId);
    if (!mesa.partida) {
      mesa.asientos[asiento] = null;
    } else {
      const sentado = mesa.asientos[asiento];
      if (sentado) sentado.conectado = false;
    }
    mesa.version++;

    if (mesa.asientos.every((s) => !s?.conectado)) {
      this.borrarMesa(mesa);
      return null;
    }
    return mesa;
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
      asientos: mesa.asientos.map((s, asiento) =>
        s ? { nombre: s.nombre, asiento, conectado: s.conectado } : null,
      ),
      estado: estadoDe(mesa),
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
