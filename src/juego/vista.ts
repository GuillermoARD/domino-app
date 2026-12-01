/**
 * Lo que VE cada jugador.
 *
 * El servidor tiene el estado completo (todas las manos y el pozo), pero a cada
 * cliente le manda SOLO su vista. Si mandáramos el estado entero, cualquiera
 * podría abrir las herramientas de desarrollo y ver las fichas de los demás.
 * Esta es la regla de oro anti-trampas: "nunca envíes al cliente lo que no debe saber".
 */
import type { Ficha } from './fichas.js';
import type { Jugada, Mesa } from './mesa.js';
import type { ConfigPartida } from './modos.js';
import {
  jugadasDelTurno,
  puedePasar,
  puedeRobar,
  type EstadoMano,
  type Resultado,
} from './estado-mano.js';

/** Igual que Evento, pero el robo de OTRO jugador no dice qué ficha fue. */
export type EventoVisible =
  | { readonly tipo: 'jugo'; readonly jugador: number; readonly jugada: Jugada }
  | { readonly tipo: 'robo'; readonly jugador: number; readonly ficha?: Ficha }
  | { readonly tipo: 'paso'; readonly jugador: number };

export interface VistaJugador {
  readonly config: ConfigPartida;
  readonly yo: number;
  readonly miMano: readonly Ficha[];
  /** Cuántas fichas tiene cada jugador (no cuáles). */
  readonly fichasPorJugador: readonly number[];
  readonly fichasEnPozo: number;
  readonly mesa: Mesa;
  readonly turno: number;
  readonly esMiTurno: boolean;
  /** Solo si es mi turno. Así la app puede resaltar las fichas jugables. */
  readonly misJugadas: readonly Jugada[];
  readonly puedoRobar: boolean;
  readonly puedoPasar: boolean;
  readonly historial: readonly EventoVisible[];
  readonly resultado: Resultado | null;
  /** Al terminar la mano se destapan todas las fichas (para contar). Antes, `null`. */
  readonly manosReveladas: readonly (readonly Ficha[])[] | null;
}

export function vistaJugador(estado: EstadoMano, yo: number): VistaJugador {
  const miMano = estado.manos[yo];
  if (!miMano) throw new Error(`No existe el jugador ${yo}.`);
  const esMiTurno = estado.turno === yo && !estado.resultado;

  return {
    config: estado.config,
    yo,
    miMano,
    fichasPorJugador: estado.manos.map((m) => m.length),
    fichasEnPozo: estado.pozo.length,
    mesa: estado.mesa,
    turno: estado.turno,
    esMiTurno,
    misJugadas: esMiTurno ? jugadasDelTurno(estado) : [],
    puedoRobar: esMiTurno && puedeRobar(estado),
    puedoPasar: esMiTurno && puedePasar(estado),
    historial: estado.historial.map((e) =>
      e.tipo === 'robo' && e.jugador !== yo ? { tipo: 'robo', jugador: e.jugador } : e,
    ),
    resultado: estado.resultado,
    manosReveladas: estado.resultado ? estado.manos : null,
  };
}
