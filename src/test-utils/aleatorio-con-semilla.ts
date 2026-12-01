import type { Aleatorio } from '../juego/barajar.js';

/**
 * Generador pseudoaleatorio con semilla (algoritmo mulberry32).
 * SOLO PARA TESTS: con la misma semilla da siempre los mismos números,
 * así los tests no fallan "a veces".
 */
export function aleatorioConSemilla(semilla: number): Aleatorio {
  let estado = semilla >>> 0;
  return (max) => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296; // número en [0, 1)
    return Math.floor(r * max);
  };
}
