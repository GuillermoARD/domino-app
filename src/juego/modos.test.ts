import { describe, it, expect } from 'vitest';
import { crearConfig } from './modos.js';

describe('crearConfig', () => {
  it('usa 200 puntos y sin robo por defecto', () => {
    const c = crearConfig('1v1');
    expect(c.puntosParaGanar).toBe(200);
    expect(c.conRobo).toBe(false);
  });

  it('permite cambiar los puntos para ganar', () => {
    expect(crearConfig('2v2', { puntosParaGanar: 100 }).puntosParaGanar).toBe(100);
  });

  it('permite "con robo" en 1v1 y pintintín', () => {
    expect(crearConfig('1v1', { conRobo: true }).conRobo).toBe(true);
    expect(crearConfig('pintintin', { conRobo: true }).conRobo).toBe(true);
  });

  it('no permite "con robo" en 2v2 (no hay pozo)', () => {
    expect(() => crearConfig('2v2', { conRobo: true })).toThrow();
  });

  it('rechaza puntos inválidos', () => {
    expect(() => crearConfig('1v1', { puntosParaGanar: 0 })).toThrow();
    expect(() => crearConfig('1v1', { puntosParaGanar: 150.5 })).toThrow();
  });
});
