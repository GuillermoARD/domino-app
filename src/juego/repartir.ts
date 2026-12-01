import { barajar, aleatorioSeguro, type Aleatorio } from './barajar.js';
import { crearFichas, type Ficha } from './fichas.js';
import { REGLAS_MODO, type ModoJuego } from './modos.js';

export interface Reparto {
  /** Una mano por jugador. manos[0] es el jugador del asiento 0, y así. */
  readonly manos: Ficha[][];
  /**
   * Las fichas que sobran. En 2v2 siempre está vacío.
   * En 1v1 (14) y pintintín (7) es el pozo para robar.
   * Si la partida es "sin robo", estas fichas simplemente no se usan.
   */
  readonly pozo: Ficha[];
}

/**
 * Baraja las 28 fichas y las reparte según el modo.
 * Se reparten en bloques de 7 seguidas, como cuando cada jugador
 * toma sus fichas de la mesa: ya están barajadas, así que es igual de justo.
 */
export function repartir(modo: ModoJuego, aleatorio: Aleatorio = aleatorioSeguro): Reparto {
  const { jugadores, fichasPorJugador } = REGLAS_MODO[modo];
  const mazo = barajar(crearFichas(), aleatorio);

  const manos: Ficha[][] = [];
  for (let j = 0; j < jugadores; j++) {
    const inicio = j * fichasPorJugador;
    manos.push(mazo.slice(inicio, inicio + fichasPorJugador));
  }
  const pozo = mazo.slice(jugadores * fichasPorJugador);

  return { manos, pozo };
}
