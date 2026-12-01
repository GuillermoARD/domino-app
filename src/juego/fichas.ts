/**
 * Las fichas del dominó doble-seis.
 *
 * Cada ficha tiene dos lados con un valor del 0 (blanco) al 6.
 * Hay exactamente una ficha por cada combinación de dos valores,
 * por eso son 28: 7 dobles + 21 combinaciones distintas.
 */

/** Valor de un lado de la ficha. Un tipo literal evita que se cuele un 7 o un -1. */
export type Valor = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const VALORES: readonly Valor[] = [0, 1, 2, 3, 4, 5, 6];

/**
 * Una ficha. Siempre guardamos `a <= b` (normalizada) para que
 * el 3-5 y el 5-3 sean la misma ficha y comparar sea fácil.
 * `readonly` evita que alguien cambie una ficha por accidente.
 */
export interface Ficha {
  readonly a: Valor;
  readonly b: Valor;
}

/** Crea una ficha normalizada (el valor menor siempre en `a`). */
export function ficha(x: Valor, y: Valor): Ficha {
  return x <= y ? { a: x, b: y } : { a: y, b: x };
}

/** Crea el juego completo de 28 fichas, en orden: 0-0, 0-1, ..., 6-6. */
export function crearFichas(): Ficha[] {
  const fichas: Ficha[] = [];
  for (const a of VALORES) {
    for (const b of VALORES) {
      // Solo b >= a, así no repetimos (el 5-3 ya está como 3-5).
      if (b >= a) fichas.push({ a, b });
    }
  }
  return fichas;
}

export function esDoble(f: Ficha): boolean {
  return f.a === f.b;
}

/** Puntos de una ficha (suma de sus dos lados). Se usa al contar la mano al final. */
export function puntos(f: Ficha): number {
  return f.a + f.b;
}

/** Identificador corto y único, útil para logs, tests y para enviar por socket: "3-5". */
export function idFicha(f: Ficha): string {
  return `${f.a}-${f.b}`;
}
