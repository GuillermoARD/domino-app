import { describe, it, expect } from 'vitest';
import { crearFichas, esDoble, ficha, idFicha, puntos } from './fichas.js';

describe('crearFichas', () => {
  const fichas = crearFichas();

  it('crea 28 fichas', () => {
    expect(fichas).toHaveLength(28);
  });

  it('no repite ninguna ficha', () => {
    const ids = new Set(fichas.map(idFicha));
    expect(ids.size).toBe(28);
  });

  it('tiene 7 dobles, del 0-0 al 6-6', () => {
    const dobles = fichas.filter(esDoble).map(idFicha);
    expect(dobles).toEqual(['0-0', '1-1', '2-2', '3-3', '4-4', '5-5', '6-6']);
  });

  it('todas están normalizadas (a <= b)', () => {
    expect(fichas.every((f) => f.a <= f.b)).toBe(true);
  });

  it('el juego completo suma 168 puntos', () => {
    // Cada valor aparece 8 veces: (0+1+...+6) × 8 = 21 × 8 = 168
    const total = fichas.reduce((suma, f) => suma + puntos(f), 0);
    expect(total).toBe(168);
  });
});

describe('ficha', () => {
  it('normaliza el orden: 5-3 es lo mismo que 3-5', () => {
    expect(ficha(5, 3)).toEqual(ficha(3, 5));
    expect(idFicha(ficha(5, 3))).toBe('3-5');
  });
});
