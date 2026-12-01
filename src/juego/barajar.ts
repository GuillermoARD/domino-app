import { randomInt } from 'node:crypto';

/**
 * Una función que devuelve un entero aleatorio en [0, max).
 *
 * La recibimos como parámetro (inyección de dependencias) por dos razones:
 * - En producción usamos `crypto.randomInt`, que es imposible de predecir.
 *   Math.random() NO sirve en un juego con monedas: se puede llegar a adivinar.
 * - En los tests pasamos un generador con semilla, así el resultado es siempre
 *   el mismo y podemos comprobarlo.
 */
export type Aleatorio = (max: number) => number;

export const aleatorioSeguro: Aleatorio = (max) => randomInt(max);

/**
 * Baraja con el algoritmo Fisher–Yates: recorre el arreglo de atrás hacia
 * adelante e intercambia cada elemento con uno al azar de los anteriores.
 * Así cada orden posible tiene la misma probabilidad.
 *
 * (El truco de `arr.sort(() => Math.random() - 0.5)` parece funcionar
 * pero da órdenes con probabilidades desiguales. No lo uses.)
 *
 * Devuelve un arreglo NUEVO y no modifica el original.
 */
export function barajar<T>(items: readonly T[], aleatorio: Aleatorio = aleatorioSeguro): T[] {
  const copia = [...items];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = aleatorio(i + 1); // 0 <= j <= i
    // Intercambio con desestructuración. El `as T` es seguro: i y j siempre son índices válidos.
    [copia[i], copia[j]] = [copia[j] as T, copia[i] as T];
  }
  return copia;
}
