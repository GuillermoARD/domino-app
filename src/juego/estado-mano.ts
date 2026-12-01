/**
 * El estado de UNA mano (desde que se reparte hasta que alguien domina o se tranca)
 * y las acciones que la hacen avanzar: jugar, robar y pasar.
 *
 * Patrón "reducer" (el mismo de Redux y del useReducer de React):
 *
 *     nuevoEstado = aplicarAccion(estado, jugador, accion)
 *
 * - Es una función pura: no cambia `estado`, devuelve uno nuevo.
 * - Si la acción es ilegal, lanza `JugadaInvalida` y el estado no cambia.
 *
 * El servidor guardará este estado y llamará a `aplicarAccion` con lo que mande
 * cada jugador. Como TODA la validación está aquí, un cliente tramposo no puede
 * jugar fuera de turno, jugar fichas que no tiene ni pasar cuando lleva.
 */
import { type Ficha, type Valor } from './fichas.js';
import { mismaFicha, quitarFicha, tieneFicha } from './mano.js';
import {
  colocar,
  esJugadaValida,
  jugadasPosibles,
  ladosValidos,
  mesaVacia,
  puntas,
  type Jugada,
  type Lado,
  type Mesa,
} from './mesa.js';
import { REGLAS_MODO, type ConfigPartida } from './modos.js';
import type { Reparto } from './repartir.js';
import { salidaPrimeraMano } from './salida.js';

/** Lo que un jugador puede hacer en su turno. */
export type Accion =
  | { readonly tipo: 'jugar'; readonly jugada: Jugada }
  | { readonly tipo: 'robar' }
  | { readonly tipo: 'pasar' };

/** Lo que pasó, en orden. Sirve para repeticiones, para contar pases y para auditar trampas. */
export type Evento =
  | { readonly tipo: 'jugo'; readonly jugador: number; readonly jugada: Jugada }
  | { readonly tipo: 'robo'; readonly jugador: number; readonly ficha: Ficha }
  | { readonly tipo: 'paso'; readonly jugador: number };

export type Resultado =
  | {
      readonly tipo: 'dominada';
      readonly ganador: number;
      readonly ultimaJugada: Jugada;
      /** Dónde pegaba la última ficha antes de ponerla. Si son los dos lados → posible capicúa. */
      readonly ladosQuePegaban: readonly Lado[];
      /** Las puntas justo antes de la última ficha (para saber si eran iguales). */
      readonly puntasAntes: { readonly izquierda: Valor; readonly derecha: Valor } | null;
    }
  | {
      readonly tipo: 'tranque';
      /** Quién puso la última ficha, la que trancó el juego. */
      readonly trancador: number;
    };

export interface EstadoMano {
  readonly config: ConfigPartida;
  /** manos[i] = fichas del jugador del asiento i. */
  readonly manos: readonly (readonly Ficha[])[];
  readonly pozo: readonly Ficha[];
  readonly mesa: Mesa;
  /** Asiento del jugador al que le toca. */
  readonly turno: number;
  /** En la primera mano, el que sale está obligado a poner esta ficha (el doble más alto). */
  readonly fichaObligada: Ficha | null;
  readonly historial: readonly Evento[];
  /** `null` mientras la mano se está jugando. */
  readonly resultado: Resultado | null;
}

/** Error para acciones ilegales. Tener una clase propia permite al servidor distinguirlo de un bug. */
export class JugadaInvalida extends Error {
  override name = 'JugadaInvalida';
}

/**
 * Cómo empieza la mano:
 * - 'primera-mano': sale quien tenga el doble más alto, obligado a jugarlo.
 * - 'libre': sale el jugador indicado (ej. el ganador de la mano anterior) con la ficha que quiera.
 */
export type TipoSalida = { readonly tipo: 'primera-mano' } | { readonly tipo: 'libre'; readonly jugador: number };

export function iniciarMano(config: ConfigPartida, reparto: Reparto, salida: TipoSalida): EstadoMano {
  const jugadores = REGLAS_MODO[config.modo].jugadores;
  if (reparto.manos.length !== jugadores) {
    throw new Error(`El modo ${config.modo} necesita ${jugadores} manos, llegaron ${reparto.manos.length}.`);
  }

  let turno: number;
  let fichaObligada: Ficha | null;
  if (salida.tipo === 'primera-mano') {
    const s = salidaPrimeraMano(reparto.manos);
    turno = s.jugador;
    fichaObligada = s.ficha;
  } else {
    if (!Number.isInteger(salida.jugador) || salida.jugador < 0 || salida.jugador >= jugadores) {
      throw new Error(`Jugador de salida inválido: ${salida.jugador}.`);
    }
    turno = salida.jugador;
    fichaObligada = null;
  }

  return {
    config,
    manos: reparto.manos,
    pozo: reparto.pozo,
    mesa: mesaVacia(),
    turno,
    fichaObligada,
    historial: [],
    resultado: null,
  };
}

// ---------------------------------------------------------------------------
// Preguntas sobre el estado (no cambian nada)
// ---------------------------------------------------------------------------

function manoDe(estado: EstadoMano, jugador: number): readonly Ficha[] {
  const mano = estado.manos[jugador];
  if (!mano) throw new Error(`No existe el jugador ${jugador}.`);
  return mano;
}

/** Las jugadas que puede hacer el jugador de turno ahora mismo. */
export function jugadasDelTurno(estado: EstadoMano): Jugada[] {
  if (estado.resultado) return [];
  if (estado.fichaObligada) return [{ ficha: estado.fichaObligada, lado: 'derecha' }];
  return jugadasPosibles(estado.mesa, manoDe(estado, estado.turno));
}

/** Solo se roba si la partida es con robo, no llevas y queda algo en el pozo. */
export function puedeRobar(estado: EstadoMano): boolean {
  return (
    !estado.resultado &&
    estado.config.conRobo &&
    estado.pozo.length > 0 &&
    jugadasDelTurno(estado).length === 0
  );
}

/** Solo se pasa si no llevas y no puedes robar. */
export function puedePasar(estado: EstadoMano): boolean {
  return !estado.resultado && jugadasDelTurno(estado).length === 0 && !puedeRobar(estado);
}

/**
 * ¿Está trancada? Nadie puede jugar y no queda forma de robar.
 * El servidor ve todas las manos, así que lo detectamos en cuanto pasa,
 * sin obligar a todos a pasar uno por uno.
 */
function estaTrancada(manos: EstadoMano['manos'], mesa: Mesa, pozo: EstadoMano['pozo'], conRobo: boolean): boolean {
  if (mesa.fichas.length === 0) return false;
  if (conRobo && pozo.length > 0) return false;
  return manos.every((mano) => jugadasPosibles(mesa, mano).length === 0);
}

// ---------------------------------------------------------------------------
// El reducer
// ---------------------------------------------------------------------------

export function aplicarAccion(estado: EstadoMano, jugador: number, accion: Accion): EstadoMano {
  if (estado.resultado) throw new JugadaInvalida('La mano ya terminó.');
  if (jugador !== estado.turno) throw new JugadaInvalida('No es tu turno.');

  switch (accion.tipo) {
    case 'jugar':
      return jugar(estado, jugador, accion.jugada);
    case 'robar':
      return robar(estado, jugador);
    case 'pasar':
      return pasar(estado, jugador);
  }
}

function siguienteTurno(estado: EstadoMano): number {
  return (estado.turno + 1) % estado.manos.length;
}

/** Cambia la mano de un jugador sin tocar las demás (copia el arreglo). */
function reemplazarMano(manos: EstadoMano['manos'], jugador: number, nueva: readonly Ficha[]) {
  return manos.map((m, i) => (i === jugador ? nueva : m));
}

function jugar(estado: EstadoMano, jugador: number, jugada: Jugada): EstadoMano {
  const mano = manoDe(estado, jugador);

  if (!tieneFicha(mano, jugada.ficha)) {
    throw new JugadaInvalida(`No tienes la ficha ${jugada.ficha.a}-${jugada.ficha.b}.`);
  }
  if (estado.fichaObligada && !mismaFicha(estado.fichaObligada, jugada.ficha)) {
    const f = estado.fichaObligada;
    throw new JugadaInvalida(`Tienes que salir con el ${f.a}-${f.b}.`);
  }
  if (!esJugadaValida(estado.mesa, jugada)) {
    throw new JugadaInvalida(`La ficha ${jugada.ficha.a}-${jugada.ficha.b} no pega en la ${jugada.lado}.`);
  }

  const ladosQuePegaban = ladosValidos(estado.mesa, jugada.ficha);
  const mesa = colocar(estado.mesa, jugada);
  const manoNueva = quitarFicha(mano, jugada.ficha);
  const manos = reemplazarMano(estado.manos, jugador, manoNueva);
  const historial = [...estado.historial, { tipo: 'jugo', jugador, jugada } as const];

  let resultado: Resultado | null = null;
  if (manoNueva.length === 0) {
    resultado = {
      tipo: 'dominada',
      ganador: jugador,
      ultimaJugada: jugada,
      ladosQuePegaban,
      puntasAntes: puntas(estado.mesa),
    };
  } else if (estaTrancada(manos, mesa, estado.pozo, estado.config.conRobo)) {
    resultado = { tipo: 'tranque', trancador: jugador };
  }

  return {
    ...estado,
    manos,
    mesa,
    historial,
    fichaObligada: null,
    resultado,
    // Si la mano terminó, el turno se queda donde está.
    turno: resultado ? estado.turno : siguienteTurno(estado),
  };
}

function robar(estado: EstadoMano, jugador: number): EstadoMano {
  if (!estado.config.conRobo) throw new JugadaInvalida('Esta partida es sin robo.');
  if (jugadasDelTurno(estado).length > 0) throw new JugadaInvalida('Llevas: no puedes robar.');

  const [robada, ...restoPozo] = estado.pozo;
  if (!robada) throw new JugadaInvalida('El pozo está vacío.');

  const manos = reemplazarMano(estado.manos, jugador, [...manoDe(estado, jugador), robada]);
  const trancada = estaTrancada(manos, estado.mesa, restoPozo, true);

  return {
    ...estado,
    manos,
    pozo: restoPozo,
    historial: [...estado.historial, { tipo: 'robo', jugador, ficha: robada }],
    // Si al robar la última ficha nadie puede jugar, trancó el último que puso ficha.
    resultado: trancada ? { tipo: 'tranque', trancador: ultimoQueJugo(estado) } : null,
    // El turno NO cambia: sigue robando hasta que pueda jugar o se acabe el pozo.
  };
}

function ultimoQueJugo(estado: EstadoMano): number {
  const ultimo = estado.historial.findLast((e) => e.tipo === 'jugo');
  if (!ultimo) throw new Error('No hay tranque sin fichas en la mesa.');
  return ultimo.jugador;
}

function pasar(estado: EstadoMano, jugador: number): EstadoMano {
  if (jugadasDelTurno(estado).length > 0) throw new JugadaInvalida('Llevas: no puedes pasar.');
  if (puedeRobar(estado)) throw new JugadaInvalida('Tienes que robar del pozo antes de pasar.');

  return {
    ...estado,
    historial: [...estado.historial, { tipo: 'paso', jugador }],
    turno: siguienteTurno(estado),
  };
}
