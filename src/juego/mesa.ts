/**
 * La mesa: la fila de fichas jugadas y sus dos puntas.
 *
 * La mesa es INMUTABLE: `colocar` no cambia la mesa que le pasas,
 * devuelve una mesa nueva. Así es fácil guardar el historial,
 * deshacer en tests y evitar errores de "¿quién cambió esto?".
 */
import { esDoble, type Ficha, type Valor } from './fichas.js';

export type Lado = 'izquierda' | 'derecha';

/**
 * Una ficha ya puesta en la mesa, con su orientación tal como se ve
 * de izquierda a derecha. Ej.: si la mesa termina en 3 por la derecha
 * y juegas el 5-3, queda como { izq: 3, der: 5 }.
 */
export interface FichaEnMesa {
  readonly ficha: Ficha;
  readonly izq: Valor;
  readonly der: Valor;
}

export interface Mesa {
  /** Fichas de izquierda a derecha. */
  readonly fichas: readonly FichaEnMesa[];
}

export interface Jugada {
  readonly ficha: Ficha;
  readonly lado: Lado;
}

export function mesaVacia(): Mesa {
  return { fichas: [] };
}

export function estaVacia(mesa: Mesa): boolean {
  return mesa.fichas.length === 0;
}

/** Los valores de las dos puntas, o `null` si la mesa está vacía. */
export function puntas(mesa: Mesa): { izquierda: Valor; derecha: Valor } | null {
  const primera = mesa.fichas[0];
  const ultima = mesa.fichas.at(-1);
  if (!primera || !ultima) return null;
  return { izquierda: primera.izq, derecha: ultima.der };
}

/** ¿La ficha tiene ese valor en alguno de sus lados? */
function pega(f: Ficha, valor: Valor): boolean {
  return f.a === valor || f.b === valor;
}

/**
 * En qué lados se puede poner esta ficha.
 * - Mesa vacía: se puede (devolvemos 'derecha' por convención).
 * - Si pega en las dos puntas, devuelve las dos. Esto importará para la capicúa.
 */
export function ladosValidos(mesa: Mesa, f: Ficha): Lado[] {
  const p = puntas(mesa);
  if (!p) return ['derecha'];
  const lados: Lado[] = [];
  if (pega(f, p.izquierda)) lados.push('izquierda');
  if (pega(f, p.derecha)) lados.push('derecha');
  return lados;
}

export function esJugadaValida(mesa: Mesa, jugada: Jugada): boolean {
  if (estaVacia(mesa)) return true;
  return ladosValidos(mesa, jugada.ficha).includes(jugada.lado);
}

/** Todas las jugadas posibles con una mano. Si está vacío, el jugador "pasa" (o roba). */
export function jugadasPosibles(mesa: Mesa, mano: readonly Ficha[]): Jugada[] {
  return mano.flatMap((ficha) => ladosValidos(mesa, ficha).map((lado) => ({ ficha, lado })));
}

/**
 * Pone una ficha y devuelve la mesa NUEVA.
 * Gira la ficha para que el valor que pega quede tocando la punta.
 * Lanza un error si la jugada no es válida: el servidor nunca debe aceptarla.
 */
export function colocar(mesa: Mesa, jugada: Jugada): Mesa {
  const { ficha, lado } = jugada;
  const p = puntas(mesa);

  if (!p) {
    return { fichas: [{ ficha, izq: ficha.a, der: ficha.b }] };
  }

  if (lado === 'izquierda') {
    const punta = p.izquierda;
    if (!pega(ficha, punta)) throw errorJugada(ficha, punta, lado);
    // El valor que pega va a la DERECHA de la ficha nueva (tocando la mesa).
    const otro = ficha.a === punta ? ficha.b : ficha.a;
    return { fichas: [{ ficha, izq: otro, der: punta }, ...mesa.fichas] };
  }

  const punta = p.derecha;
  if (!pega(ficha, punta)) throw errorJugada(ficha, punta, lado);
  // El valor que pega va a la IZQUIERDA de la ficha nueva.
  const otro = ficha.a === punta ? ficha.b : ficha.a;
  return { fichas: [...mesa.fichas, { ficha, izq: punta, der: otro }] };
}

function errorJugada(f: Ficha, punta: Valor, lado: Lado): Error {
  return new Error(`La ficha ${f.a}-${f.b} no pega en la ${lado} (punta ${punta}).`);
}

/** Útil para dibujar la mesa: los dobles se ponen atravesados. */
export function vaAtravesada(f: FichaEnMesa): boolean {
  return esDoble(f.ficha);
}
