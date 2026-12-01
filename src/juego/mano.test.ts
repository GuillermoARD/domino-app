import { describe, it, expect } from 'vitest';
import { ficha } from './fichas.js';
import { puntosMano, quitarFicha, tieneFicha } from './mano.js';

describe('mano', () => {
  const mano = [ficha(6, 6), ficha(3, 5), ficha(0, 1)];

  it('sabe si tiene una ficha, sin importar el orden de los lados', () => {
    expect(tieneFicha(mano, ficha(5, 3))).toBe(true);
    expect(tieneFicha(mano, ficha(2, 2))).toBe(false);
  });

  it('quitarFicha devuelve una mano nueva y no toca la original', () => {
    const nueva = quitarFicha(mano, ficha(3, 5));
    expect(nueva).toEqual([ficha(6, 6), ficha(0, 1)]);
    expect(mano).toHaveLength(3);
  });

  it('quitarFicha lanza error si no la tiene', () => {
    expect(() => quitarFicha(mano, ficha(2, 2))).toThrow();
  });

  it('cuenta los puntos de la mano', () => {
    expect(puntosMano(mano)).toBe(12 + 8 + 1);
    expect(puntosMano([])).toBe(0);
  });
});
