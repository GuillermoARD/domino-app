/**
 * Modos de juego y su configuración.
 */

/** Los tres modos. Un "union type" de strings: TypeScript avisa si escribes uno que no existe. */
export type ModoJuego = '2v2' | '1v1' | 'pintintin';

export interface ReglasModo {
  /** Cuántos jugadores se sientan en la mesa. */
  readonly jugadores: number;
  /** Fichas que recibe cada jugador al repartir. */
  readonly fichasPorJugador: number;
  /** Si es por parejas (2v2): jugadores 0 y 2 contra 1 y 3. */
  readonly parejas: boolean;
  /** Si este modo permite la opción "con robo". */
  readonly permiteRobo: boolean;
}

/**
 * Las reglas fijas de cada modo. `satisfies` comprueba que hay una entrada
 * para cada ModoJuego sin perder los tipos exactos de cada objeto.
 * El tamaño del pozo no se guarda: sale de la cuenta 28 - jugadores × fichas.
 */
export const REGLAS_MODO = {
  '2v2': { jugadores: 4, fichasPorJugador: 7, parejas: true, permiteRobo: false },
  '1v1': { jugadores: 2, fichasPorJugador: 7, parejas: false, permiteRobo: true },
  pintintin: { jugadores: 3, fichasPorJugador: 7, parejas: false, permiteRobo: true },
} as const satisfies Record<ModoJuego, ReglasModo>;

export const TOTAL_FICHAS = 28;

/** Cuántas fichas quedan en el pozo después de repartir. */
export function tamanoPozo(modo: ModoJuego): number {
  const r = REGLAS_MODO[modo];
  return TOTAL_FICHAS - r.jugadores * r.fichasPorJugador;
}

/**
 * Cómo se cuentan los puntos en el pintintín (tranque y dominada).
 * PENDIENTE: el dueño del proyecto todavía no ha decidido la regla.
 * Por eso es configurable. Ver la pregunta en CLAUDE.md.
 */
export type PuntajePintintin =
  /** El ganador se lleva los puntos de las manos de los otros dos. */
  | 'suma-rivales'
  /** El ganador se lleva solo los puntos de la mano más alta de los rivales. */
  | 'mano-mas-alta';

/** Configuración de una partida concreta (la elige quien crea la mesa). */
export interface ConfigPartida {
  readonly modo: ModoJuego;
  /** Solo cuenta en 1v1 y pintintín. En 2v2 siempre es false. */
  readonly conRobo: boolean;
  /** Puntos para ganar la partida. Por defecto, 200. */
  readonly puntosParaGanar: number;
  /** Solo se usa en pintintín. */
  readonly puntajePintintin: PuntajePintintin;
}

export const PUNTOS_PARA_GANAR_POR_DEFECTO = 200;

/**
 * Crea una configuración con valores por defecto y la valida.
 * Lanza un error si la combinación no tiene sentido (por ejemplo, 2v2 con robo).
 */
export function crearConfig(
  modo: ModoJuego,
  opciones: Partial<Omit<ConfigPartida, 'modo'>> = {},
): ConfigPartida {
  const config: ConfigPartida = {
    modo,
    conRobo: opciones.conRobo ?? false,
    puntosParaGanar: opciones.puntosParaGanar ?? PUNTOS_PARA_GANAR_POR_DEFECTO,
    puntajePintintin: opciones.puntajePintintin ?? 'suma-rivales',
  };

  if (config.conRobo && !REGLAS_MODO[modo].permiteRobo) {
    throw new Error(`El modo ${modo} no se puede jugar con robo (no tiene pozo).`);
  }
  if (!Number.isInteger(config.puntosParaGanar) || config.puntosParaGanar <= 0) {
    throw new Error('puntosParaGanar debe ser un entero mayor que 0.');
  }
  return config;
}
