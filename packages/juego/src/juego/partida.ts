/**
 * Una PARTIDA: varias manos seguidas hasta que un equipo llega a los puntos para ganar (200).
 *
 * Flujo pensado para el servidor:
 *   1. `iniciarPartida`    → reparte la primera mano (sale el doble más alto).
 *   2. `accionEnPartida`   → aplica cada jugada. Cuando la mano termina, cuenta los puntos.
 *   3. La app muestra las fichas destapadas y el conteo unos segundos...
 *   4. `siguienteMano`     → reparte otra vez; sale quien ganó la mano anterior.
 *   Se repite hasta que `ganador` deja de ser null.
 *
 * Los pasos 2 y 4 están separados a propósito: así el servidor decide cuándo
 * repartir (después de una pausa) y la lógica no depende de timers.
 */
import type { Aleatorio } from './barajar.js';
import { aplicarAccion, iniciarMano, type Accion, type EstadoMano } from './estado-mano.js';
import type { ConfigPartida } from './modos.js';
import { numeroDeEquipos, puntuarMano, type PuntosDeMano } from './puntuacion.js';
import { repartir } from './repartir.js';

export interface EstadoPartida {
  readonly config: ConfigPartida;
  /** Puntos acumulados de cada equipo (índice = equipo). */
  readonly puntos: readonly number[];
  readonly mano: EstadoMano;
  /** Conteo de cada mano ya terminada, en orden. */
  readonly manosTerminadas: readonly PuntosDeMano[];
  /** Equipo que ganó la partida, o null si sigue. */
  readonly ganador: number | null;
}

export function iniciarPartida(config: ConfigPartida, aleatorio?: Aleatorio): EstadoPartida {
  return {
    config,
    puntos: Array.from({ length: numeroDeEquipos(config.modo) }, () => 0),
    mano: iniciarMano(config, repartir(config.modo, aleatorio), { tipo: 'primera-mano' }),
    manosTerminadas: [],
    ganador: null,
  };
}

export function accionEnPartida(partida: EstadoPartida, jugador: number, accion: Accion): EstadoPartida {
  if (partida.ganador !== null) throw new Error('La partida ya terminó.');

  const mano = aplicarAccion(partida.mano, jugador, accion);
  if (!mano.resultado) return { ...partida, mano };

  // La mano terminó: contamos y sumamos.
  const conteo = puntuarMano(mano);
  const puntos = partida.puntos.map((p, equipo) => p + (conteo.puntosPorEquipo[equipo] ?? 0));

  return {
    ...partida,
    mano,
    puntos,
    manosTerminadas: [...partida.manosTerminadas, conteo],
    ganador: decidirGanador(puntos, partida.config.puntosParaGanar, conteo.equipoGanador),
  };
}

/**
 * ¿Alguien llegó a la meta? Si llegan varios en la misma mano (puede pasar por
 * los bonos de pase), gana el que tenga más puntos; si empatan, el que ganó la mano.
 */
function decidirGanador(puntos: readonly number[], meta: number, equipoGanadorMano: number): number | null {
  const maximo = Math.max(...puntos);
  if (maximo < meta) return null;
  if (puntos[equipoGanadorMano] === maximo) return equipoGanadorMano;
  return puntos.indexOf(maximo);
}

/** Reparte la siguiente mano. Sale, con la ficha que quiera, quien ganó la mano anterior. */
export function siguienteMano(partida: EstadoPartida, aleatorio?: Aleatorio): EstadoPartida {
  if (partida.ganador !== null) throw new Error('La partida ya terminó.');
  const ultima = partida.manosTerminadas.at(-1);
  if (!partida.mano.resultado || !ultima) throw new Error('La mano actual todavía no ha terminado.');

  const { modo } = partida.config;
  return {
    ...partida,
    mano: iniciarMano(partida.config, repartir(modo, aleatorio), { tipo: 'libre', jugador: ultima.ganador }),
  };
}
