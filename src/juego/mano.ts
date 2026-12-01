/**
 * Funciones de ayuda para la mano de un jugador (sus fichas).
 * Ninguna modifica la mano: siempre devuelven valores nuevos.
 */
import { puntos, type Ficha } from './fichas.js';

/** Dos fichas son la misma si tienen los mismos valores (están normalizadas). */
export function mismaFicha(x: Ficha, y: Ficha): boolean {
  return x.a === y.a && x.b === y.b;
}

export function tieneFicha(mano: readonly Ficha[], f: Ficha): boolean {
  return mano.some((m) => mismaFicha(m, f));
}

/** Devuelve una mano NUEVA sin esa ficha. Lanza un error si no la tiene. */
export function quitarFicha(mano: readonly Ficha[], f: Ficha): Ficha[] {
  const i = mano.findIndex((m) => mismaFicha(m, f));
  if (i === -1) throw new Error(`La mano no tiene la ficha ${f.a}-${f.b}.`);
  return [...mano.slice(0, i), ...mano.slice(i + 1)];
}

/** Puntos que quedan en la mano (se usa al contar al final de la mano). */
export function puntosMano(mano: readonly Ficha[]): number {
  return mano.reduce((suma, f) => suma + puntos(f), 0);
}
