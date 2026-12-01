/**
 * Cuenta los puntos de una mano terminada.
 *
 * Reglas (acordadas con el dueño del proyecto):
 * - DOMINADA: el ganador (o su pareja en 2v2) se lleva la suma de TODAS las
 *   fichas que quedan en las manos de todos.
 * - CAPICÚA: +30 si la última ficha pegaba en las dos puntas
 *   (y las puntas eran números distintos; configurable).
 * - TRANQUE en 2v2: el que trancó se compara con el jugador de su derecha
 *   (el que juega después de él). Gana el que tenga menos puntos; si empatan,
 *   gana el que trancó. La pareja ganadora se lleva la suma de las 4 manos.
 * - TRANQUE en 1v1 y pintintín: gana quien tenga menos puntos y se lleva los
 *   puntos de los demás. Si hay empate y el que trancó está empatado, gana él.
 * - PASE: si juegas una ficha y nadie más va (todos los demás pasan), +30.
 *
 * Ganar la mano también decide quién sale en la siguiente.
 */
import type { EstadoMano, Evento } from './estado-mano.js';
import { puntosMano } from './mano.js';
import { REGLAS_MODO, type ModoJuego } from './modos.js';

/** En 2v2 hay 2 equipos (asientos 0+2 y 1+3). En los demás, cada jugador es su propio equipo. */
export function equipoDe(modo: ModoJuego, jugador: number): number {
  return REGLAS_MODO[modo].parejas ? jugador % 2 : jugador;
}

export function numeroDeEquipos(modo: ModoJuego): number {
  const r = REGLAS_MODO[modo];
  return r.parejas ? 2 : r.jugadores;
}

export interface BonoPase {
  readonly jugador: number;
  readonly puntos: number;
}

export interface PuntosDeMano {
  readonly tipo: 'dominada' | 'tranque';
  /** Jugador que gana la mano. Es quien sale en la siguiente. */
  readonly ganador: number;
  readonly equipoGanador: number;
  /** Puntos de las fichas que se lleva el ganador. */
  readonly puntosFichas: number;
  /** 0 si no hubo capicúa. */
  readonly bonoCapicua: number;
  /** Bonos por pase ganados durante la mano (pueden ser de cualquier equipo). */
  readonly bonosPase: readonly BonoPase[];
  /** Total que suma cada equipo en esta mano (índice = equipo). */
  readonly puntosPorEquipo: readonly number[];
}

export function puntuarMano(estado: EstadoMano): PuntosDeMano {
  const resultado = estado.resultado;
  if (!resultado) throw new Error('La mano todavía no ha terminado.');

  const { modo, reglasPuntos } = estado.config;
  const puntosDeCada = estado.manos.map(puntosMano);
  const sumaTodas = puntosDeCada.reduce((a, b) => a + b, 0);

  let ganador: number;
  let puntosFichas: number;
  let bonoCapicua = 0;

  if (resultado.tipo === 'dominada') {
    ganador = resultado.ganador;
    // El ganador tiene 0 en la mano, así que "todas" = "las de los demás".
    puntosFichas = sumaTodas;

    const { ladosQuePegaban, puntasAntes } = resultado;
    const pegabaEnLasDos = ladosQuePegaban.length === 2;
    const puntasDistintas = puntasAntes !== null && puntasAntes.izquierda !== puntasAntes.derecha;
    if (pegabaEnLasDos && (puntasDistintas || reglasPuntos.capicuaConPuntasIguales)) {
      bonoCapicua = reglasPuntos.bonoCapicua;
    }
  } else if (REGLAS_MODO[modo].parejas) {
    ganador = ganadorTranqueParejas(resultado.trancador, puntosDeCada);
    puntosFichas = sumaTodas;
  } else {
    ganador = ganadorTranqueIndividual(resultado.trancador, puntosDeCada);
    puntosFichas = sumaTodas - (puntosDeCada[ganador] ?? 0);
  }

  const bonosPase = calcularBonosPase(estado.historial, estado.manos.length, reglasPuntos.bonoPase);

  const puntosPorEquipo: number[] = Array.from({ length: numeroDeEquipos(modo) }, () => 0);
  const equipoGanador = equipoDe(modo, ganador);
  puntosPorEquipo[equipoGanador]! += puntosFichas + bonoCapicua;
  for (const b of bonosPase) puntosPorEquipo[equipoDe(modo, b.jugador)]! += b.puntos;

  return {
    tipo: resultado.tipo,
    ganador,
    equipoGanador,
    puntosFichas,
    bonoCapicua,
    bonosPase,
    puntosPorEquipo,
  };
}

/** 2v2: el que trancó contra el de su derecha (el siguiente en turno). Empate → el que trancó. */
function ganadorTranqueParejas(trancador: number, puntos: readonly number[]): number {
  const derecha = (trancador + 1) % puntos.length;
  return (puntos[derecha] ?? 0) < (puntos[trancador] ?? 0) ? derecha : trancador;
}

/**
 * 1v1 y pintintín: gana el de menos puntos.
 * Empate: si el que trancó está empatado, gana él. Si no (pintintín, dos rivales
 * empatados), gana el primero que juega después del que trancó.
 */
function ganadorTranqueIndividual(trancador: number, puntos: readonly number[]): number {
  const minimo = Math.min(...puntos);
  if (puntos[trancador] === minimo) return trancador;
  for (let i = 1; i < puntos.length; i++) {
    const j = (trancador + i) % puntos.length;
    if (puntos[j] === minimo) return j;
  }
  throw new Error('Imposible: alguien tiene el mínimo.');
}

/**
 * Recorre el historial: cada vez que alguien juega y TODOS los demás pasan
 * seguido (sin que nadie ponga ficha), quien jugó gana el bono.
 * Los robos no cuentan: el que roba y luego pasa, pasó igual.
 */
function calcularBonosPase(historial: readonly Evento[], jugadores: number, bono: number): BonoPase[] {
  const bonos: BonoPase[] = [];
  let ultimoQueJugo: number | null = null;
  let pasesSeguidos = 0;

  for (const e of historial) {
    if (e.tipo === 'jugo') {
      ultimoQueJugo = e.jugador;
      pasesSeguidos = 0;
    } else if (e.tipo === 'paso' && ultimoQueJugo !== null) {
      pasesSeguidos++;
      if (pasesSeguidos === jugadores - 1) {
        bonos.push({ jugador: ultimoQueJugo, puntos: bono });
      }
    }
  }
  return bonos;
}
